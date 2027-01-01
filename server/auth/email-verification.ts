/**
 * Confirming that the address on an account belongs to the person using it.
 *
 * Two holes make this worth having. Registration is open and unlimited, so one
 * person can create as many accounts as they like, and every new account gets
 * the full trial including uncapped AI. And the register endpoint used to answer
 * "Email already registered", which told anyone which addresses have accounts
 * here. With a confirmed address the first hole costs an inbox per account, and
 * with a single answer for every sign-up the second one closes.
 *
 * The link is signed the same way the password-reset link is, and it is bound to
 * the address it was sent to, so a token cannot be replayed onto another account
 * and stops working the moment the address changes.
 *
 * Accounts that already exist keep working: the gate only applies to accounts
 * created after EMAIL_VERIFICATION_CUTOFF, so shipping this cannot lock out a
 * student who signed up before it.
 */
import crypto from "node:crypto";
import { Temporal } from "@js-temporal/polyfill";
import { db } from "../db.js";

const VERIFICATION_LIFETIME_SECONDS = 7 * 24 * 60 * 60;
const DEVELOPMENT_SECRET = "recalldose-local-email-verification-only-change-before-deploy";

/**
 * Accounts created before this instant are treated as confirmed.
 *
 * Set EMAIL_VERIFICATION_CUTOFF to an ISO instant to move it. Setting
 * EMAIL_VERIFICATION_ENFORCED=off turns the gate off completely, which is the
 * escape hatch if the email provider is ever down for longer than a student is
 * willing to wait.
 */
const DEFAULT_CUTOFF = "2026-12-28T00:00:00Z";

export const EMAIL_NOT_CONFIRMED_MESSAGE =
  "Please confirm your email address first. We sent you a link when you signed up, and you can ask for it again from your profile.";

export type VerificationGate = { allowed: true } | { allowed: false; status: number; message: string };

type VerificationPayload = { sub: string; email: string; exp: number; nonce: string };

function verificationSecret(): string {
  const dedicated = process.env.EMAIL_VERIFICATION_SECRET?.trim();
  if (dedicated) return dedicated;
  const shared = process.env.PASSWORD_RESET_SECRET?.trim();
  if (shared) {
    // Derived, not reused: a reset link can never be replayed as a confirmation.
    return crypto.createHmac("sha256", shared).update("recalldose-email-verification").digest("hex");
  }
  if (process.env.NODE_ENV !== "production") return DEVELOPMENT_SECRET;
  throw new Error("Email verification is not configured.");
}

export function isEmailVerificationEnforced(): boolean {
  return process.env.EMAIL_VERIFICATION_ENFORCED?.trim().toLowerCase() !== "off";
}

export function emailVerificationCutoff(): Temporal.Instant {
  const configured = process.env.EMAIL_VERIFICATION_CUTOFF?.trim();
  const value = configured || DEFAULT_CUTOFF;
  try {
    return Temporal.Instant.from(value);
  } catch {
    return Temporal.Instant.from(DEFAULT_CUTOFF);
  }
}

function toInstant(value: unknown): Temporal.Instant | null {
  if (value === null || value === undefined) return null;
  try {
    if (value instanceof Date) return Temporal.Instant.fromEpochMilliseconds(value.getTime());
    return Temporal.Instant.from(String(value));
  } catch {
    return null;
  }
}

type VerifiableUser = { id: string; email: string; emailVerified?: boolean | null; createdAt?: unknown };

/**
 * Whether the last attempt to send an email actually went out.
 *
 * "Configured" is not the same as "working": the provider key can be present and
 * the domain unverified, which is exactly the state that locked new students out
 * - every account created after the cutoff was refused the AI and uploads, and
 * nothing they could do would change it. The gate below is only worth enforcing
 * while a confirmation link can reach an inbox, so it asks this instead of the
 * environment. Unknown counts as not working: a fresh instance must not block a
 * student on a guess.
 */
let mailDelivery: "ok" | "failed" | "unknown" = "unknown";

export function recordMailOutcome(sent: boolean): void {
  mailDelivery = sent ? "ok" : "failed";
}

export function mailIsWorking(): boolean {
  return mailDelivery === "ok";
}

/**
 * Whether this account has done what it needs to.
 *
 * An account created before the cutoff counts as confirmed, which is every
 * account that existed when this shipped.
 */
export function emailVerifiedEnough(user: VerifiableUser): boolean {
  if (!isEmailVerificationEnforced()) return true;
  // No working way to confirm means no reason to refuse: the address stays on
  // file and the confirm-later path is unchanged for when mail comes back.
  if (!mailIsWorking()) return true;
  if (user.emailVerified) return true;
  const created = toInstant(user.createdAt);
  if (!created) return true;
  return Temporal.Instant.compare(created, emailVerificationCutoff()) < 0;
}

/** The refusal an unconfirmed account sees on the AI surfaces and on uploads. */
export function verificationGate(user: VerifiableUser): VerificationGate {
  if (emailVerifiedEnough(user)) return { allowed: true };
  return { allowed: false, status: 403, message: EMAIL_NOT_CONFIRMED_MESSAGE };
}

/**
 * The same gate, for a caller that only has the user id.
 *
 * Returns "allowed" when the account cannot be read at all: a database blip must
 * not take the product away from a student mid-revision.
 */
export async function verificationGateForUser(userId: string): Promise<VerificationGate> {
  if (!isEmailVerificationEnforced()) return { allowed: true };
  // A gate nobody can pass is a lockout, not a control. When no confirmation
  // email can be sent - no secret, no public URL, no provider - every account
  // created after the cutoff is blocked from uploads and the AI for good, and
  // nothing the student does unblocks it. The gate comes back by itself the
  // moment mail is configured, which is the state it was designed for.
  if (!isEmailVerificationConfigured() || !mailIsWorking()) {
    console.warn("email confirmation is enforced but cannot be sent; letting unconfirmed accounts through until mail is configured");
    return { allowed: true };
  }
  try {
    const user = await db.orm.public.User.where({ id: userId }).first();
    if (!user) return { allowed: true };
    return verificationGate(user as unknown as VerifiableUser);
  } catch (error) {
    console.warn("could not read the account for the confirmation gate", error instanceof Error ? error.message : "unknown");
    return { allowed: true };
  }
}

function signatureFor(payload: string, userId: string, email: string): string {
  return crypto
    .createHmac("sha256", verificationSecret())
    .update(userId)
    .update(":")
    .update(email)
    .update(":")
    .update(payload)
    .digest("base64url");
}

export function createVerificationToken(userId: string, email: string): string {
  const payload: VerificationPayload = {
    sub: userId,
    email,
    exp: Math.floor(Date.now() / 1000) + VERIFICATION_LIFETIME_SECONDS,
    nonce: crypto.randomBytes(32).toString("base64url"),
  };
  const encoded = Buffer.from(JSON.stringify(payload)).toString("base64url");
  return encoded + "." + signatureFor(encoded, userId, email);
}

export function readVerificationToken(token: string): { userId: string; email: string } | null {
  if (!token || token.length > 2048) return null;
  const [encoded, suppliedSignature, extra] = token.split(".");
  if (!encoded || !suppliedSignature || extra !== undefined) return null;

  try {
    const payload = JSON.parse(Buffer.from(encoded, "base64url").toString("utf8")) as VerificationPayload;
    if (
      typeof payload.sub !== "string" || !payload.sub ||
      typeof payload.email !== "string" || !payload.email ||
      !Number.isInteger(payload.exp) ||
      payload.exp <= Math.floor(Date.now() / 1000) ||
      typeof payload.nonce !== "string" ||
      payload.nonce.length < 32
    ) {
      return null;
    }

    const expected = signatureFor(encoded, payload.sub, payload.email);
    const supplied = Buffer.from(suppliedSignature);
    const wanted = Buffer.from(expected);
    if (supplied.length !== wanted.length || !crypto.timingSafeEqual(supplied, wanted)) return null;

    return { userId: payload.sub, email: payload.email };
  } catch {
    return null;
  }
}

function publicAppUrl(): URL | null {
  const configured = process.env.PUBLIC_APP_URL?.trim();
  const value = configured || (process.env.NODE_ENV === "production" ? "" : "http://localhost:5173");
  if (!value) return null;
  try {
    const url = new URL(value);
    if (url.username || url.password || url.search || url.hash) return null;
    return url;
  } catch {
    return null;
  }
}

export function isEmailVerificationConfigured(): boolean {
  try {
    verificationSecret();
  } catch {
    return false;
  }
  if (!publicAppUrl()) return false;
  if (process.env.NODE_ENV !== "production") return true;
  return Boolean(process.env.RESEND_API_KEY?.trim() && process.env.RESEND_FROM_EMAIL?.trim());
}

export function verificationLink(userId: string, email: string): string | null {
  const base = publicAppUrl();
  if (!base) return null;
  const link = new URL("/verify-email", base);
  link.searchParams.set("token", createVerificationToken(userId, email));
  return link.toString();
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (character) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  })[character] ?? character);
}

/** One place for the provider call, so every message looks the same. */
async function sendEmail(to: string, subject: string, html: string, text: string): Promise<boolean> {
  const apiKey = process.env.RESEND_API_KEY?.trim();
  const from = process.env.RESEND_FROM_EMAIL?.trim();
  if (!apiKey || !from) {
    console.warn("email is not configured, so no message was sent");
    return false;
  }
  try {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: "Bearer " + apiKey,
        "Content-Type": "application/json",
        "User-Agent": "RecallDose/1.0",
      },
      body: JSON.stringify({ from, to: [to], subject, html, text }),
      signal: AbortSignal.timeout(12_000),
    });
    if (!response.ok) {
      console.error("email provider returned status", response.status);
      recordMailOutcome(false);
      return false;
    }
    recordMailOutcome(true);
    return true;
  } catch (error) {
    console.error("email delivery failed:", error instanceof Error ? error.message : "unknown error");
    recordMailOutcome(false);
    return false;
  }
}

/** Sends the confirmation link. Never throws: signing up must not depend on it. */
export async function sendVerificationFor(user: { id: string; email: string }): Promise<boolean> {
  const link = verificationLink(user.id, user.email);
  if (!link) {
    console.error("cannot build a confirmation link: PUBLIC_APP_URL is not usable");
    return false;
  }
  const safeLink = escapeHtml(link);
  const html = [
    '<div style="font-family:Arial,sans-serif;max-width:560px;margin:auto;color:#18233b">',
    '<h1 style="color:#898AC4">Confirm your email</h1>',
    "<p>Welcome to Recalldose. Confirm this address to finish setting up your account.</p>",
    '<p><a href="' + safeLink + '" style="display:inline-block;padding:12px 20px;background:#898AC4;color:#fff;border-radius:8px;text-decoration:none">Confirm my email</a></p>',
    "<p>This link works for seven days. If you did not create an account, ignore this message and nothing happens.</p>",
    "</div>",
  ].join("");
  const text =
    "Confirm your Recalldose email address: " + link +
    "\n\nThis link works for seven days. If you did not create an account, ignore this message.";
  return sendEmail(user.email, "Confirm your Recalldose email", html, text);
}

/**
 * Tells the owner of an address that someone tried to sign up with it.
 *
 * Sent instead of answering "already registered", so the person who owns the
 * address still learns what happened while a stranger learns nothing.
 */
export async function sendAlreadyRegisteredNotice(email: string): Promise<boolean> {
  const base = publicAppUrl();
  const signIn = base ? new URL("/login", base).toString() : "";
  const html = [
    '<div style="font-family:Arial,sans-serif;max-width:560px;margin:auto;color:#18233b">',
    '<h1 style="color:#898AC4">Someone tried to sign up with your email</h1>',
    "<p>This address already has a Recalldose account, so nothing was created.</p>",
    "<p>If that was you, sign in as usual, or use Forgot password if you cannot remember it.</p>",
    signIn ? '<p><a href="' + escapeHtml(signIn) + '" style="display:inline-block;padding:12px 20px;background:#898AC4;color:#fff;border-radius:8px;text-decoration:none">Sign in</a></p>' : "",
    "<p>If it was not you, no action is needed.</p>",
    "</div>",
  ].join("");
  const text =
    "This address already has a Recalldose account, so no new one was created. If that was you, sign in as usual, or use Forgot password." +
    (signIn ? "\n\n" + signIn : "");
  return sendEmail(email, "Your Recalldose account", html, text);
}
