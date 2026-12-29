/**
 * Throttling that a serverless deployment cannot forget.
 *
 * Every limiter the app had before this file was a Map inside one process. On
 * Vercel each instance keeps its own count and a cold start begins again at
 * zero, so the real limit was "the limit, multiplied by however many instances
 * answered". The half that matters is kept in Postgres here, where every
 * instance reads the same number.
 *
 * The durable half is the login lockout, and it is keyed by the account rather
 * than by the address: an attacker can change their address, but the account
 * being guessed at cannot. The counter uses the existing AiUsage table, whose
 * (userId, period) pair is already unique, under periods beginning with "LOCK:"
 * so they can never collide with the monthly "YYYY-MM" AI rows. No migration and
 * no new table are needed, and the row disappears with the account because the
 * foreign key cascades.
 *
 * The per-address windows stay in memory on purpose. Storing them needs a table
 * keyed by an address that has no account yet, and this deployment's database
 * contract cannot add one without regenerating the Prisma contract. They are a
 * speed bump, and PATCH-NOTES.md says plainly what the real protection is.
 */
import { Temporal } from "@js-temporal/polyfill";
import type { Request } from "express";
import { db } from "../db.js";

export const LOGIN_LOCKED_MESSAGE =
  "Too many sign-in attempts for this account. Wait 15 minutes, then try again, or use Forgot password to set a new one.";

/** How many failures in a window lock the account. */
export const LOGIN_FAILURE_LIMIT = (() => {
  const raw = Number(process.env.LOGIN_FAILURE_LIMIT);
  return Number.isFinite(raw) && raw > 0 ? Math.floor(raw) : 5;
})();

/** The window the failures are counted in, and how long a lock lasts. */
const LOCK_WINDOW_MINUTES = (() => {
  const raw = Number(process.env.LOGIN_LOCK_MINUTES);
  return Number.isFinite(raw) && raw > 0 ? Math.floor(raw) : 15;
})();

const LOCK_PERIOD_PREFIX = "LOCK:";
const LOCK_ROW_KEEP_MS = 24 * 60 * 60 * 1000;

/**
 * The client address as Vercel reports it.
 *
 * Vercel sets x-forwarded-for to the caller's address and does not pass a
 * client-supplied value through, so the first entry is the address. req.ip is
 * the fallback for a plain Node host, where it is the socket address.
 */
export function clientAddress(req: Request): string {
  const header = req.headers["x-forwarded-for"];
  const first = Array.isArray(header) ? header[0] : header;
  const fromHeader = String(first ?? "").split(",")[0].trim();
  const address = fromHeader || req.ip || req.socket.remoteAddress || "unknown";
  return address.slice(0, 64);
}

/* ------------------------------------------------------------------ *
 * The in-memory window, shared by every caller that needs a speed bump
 * ------------------------------------------------------------------ */

const windows = new Map<string, number[]>();

function allowInProcess(key: string, limit: number, windowMs: number): boolean {
  const now = Date.now();
  const active = (windows.get(key) ?? []).filter((stamp) => now - stamp < windowMs);
  if (active.length >= limit) {
    windows.set(key, active);
    return false;
  }
  active.push(now);
  windows.set(key, active);
  if (windows.size > 5000) {
    for (const [entry, stamps] of windows) {
      if (!stamps.some((stamp) => now - stamp < windowMs)) windows.delete(entry);
    }
  }
  return true;
}

/**
 * Sign-in attempts from one address, before the account is even known.
 *
 * Deliberately loose: a whole lecture hall can share one address, and the
 * account lock below is the bound that actually protects an account.
 */
export function loginAddressAllowed(address: string): boolean {
  const limit = (() => {
    const raw = Number(process.env.LOGIN_ADDRESS_ATTEMPTS_PER_15M);
    return Number.isFinite(raw) && raw > 0 ? Math.floor(raw) : 30;
  })();
  return allowInProcess("login:" + address, limit, LOCK_WINDOW_MINUTES * 60_000);
}

/**
 * Account creation from one address: five an hour, then a polite pause.
 *
 * Signing up now signs the student in without confirming an address, so this is
 * the bound that stops one connection farming accounts. Five is more than a
 * household, a study group or a lecture hall behind one address will ever need,
 * and the pause is an hour rather than a ban: the message tells the person to
 * try again later or to sign in to the account they already have.
 */
export const REGISTER_ATTEMPTS_PER_HOUR = (() => {
  const raw = Number(process.env.REGISTER_ATTEMPTS_PER_HOUR);
  return Number.isFinite(raw) && raw > 0 ? Math.floor(raw) : 5;
})();

export function registerAddressAllowed(address: string): boolean {
  return allowInProcess("register:" + address, REGISTER_ATTEMPTS_PER_HOUR, 60 * 60_000);
}

/** Confirmation and resend attempts from one address. */
export function verificationAddressAllowed(address: string): boolean {
  return allowInProcess("verify:" + address, 30, 15 * 60_000);
}

/** A single "you already have an account" notice per address per hour. */
export function alreadyRegisteredNoticeAllowed(email: string): boolean {
  return allowInProcess("notice:" + email, 1, 60 * 60_000);
}

/* ------------------------------------------------------------------ *
 * The durable account lock, in Postgres
 * ------------------------------------------------------------------ */

function bucketFor(instant: Temporal.Instant): string {
  const bucket = Math.floor(instant.epochMilliseconds / (LOCK_WINDOW_MINUTES * 60_000));
  return LOCK_PERIOD_PREFIX + String(bucket);
}

function bucketAtOffset(instant: Temporal.Instant, windowsBack: number): string {
  const shifted = Temporal.Instant.fromEpochMilliseconds(
    instant.epochMilliseconds - windowsBack * LOCK_WINDOW_MINUTES * 60_000,
  );
  return bucketFor(shifted);
}

type UsageRow = { id: string; period: string; requests: number };

async function lockRows(userId: string): Promise<UsageRow[]> {
  // The query builder's .all() is an async iterable, not a promise, so it has no
  // .catch of its own; a database that cannot answer returns no rows here and the
  // caller treats that as "not locked".
  try {
    const rows = await db.orm.public.AiUsage.where({ userId }).all();
    return (rows as UsageRow[]).filter((row) => String(row.period ?? "").startsWith(LOCK_PERIOD_PREFIX));
  } catch {
    return [];
  }
}

/** Whether this account is locked out, and for how much longer. */
export async function loginLock(userId: string): Promise<{ locked: boolean; retryAfterSeconds: number }> {
  try {
    const now = Temporal.Now.instant();
    const current = bucketFor(now);
    const previous = bucketAtOffset(now, 1);
    const rows = await lockRows(userId);
    const failures = rows
      .filter((row) => row.period === current || row.period === previous)
      .reduce((sum, row) => sum + Number(row.requests ?? 0), 0);

    if (failures < LOGIN_FAILURE_LIMIT) return { locked: false, retryAfterSeconds: 0 };

    const windowMs = LOCK_WINDOW_MINUTES * 60_000;
    const endsAt = (Math.floor(now.epochMilliseconds / windowMs) + 1) * windowMs;
    const retryAfterSeconds = Math.max(1, Math.ceil((endsAt - now.epochMilliseconds) / 1000));
    return { locked: true, retryAfterSeconds };
  } catch (error) {
    // A database that cannot answer must not lock a student out of her account.
    console.warn("login lock check failed", error instanceof Error ? error.message : "unknown");
    return { locked: false, retryAfterSeconds: 0 };
  }
}

/** Counts one failed password for this account. */
export async function recordLoginFailure(userId: string): Promise<void> {
  try {
    const now = Temporal.Now.instant();
    const period = bucketFor(now);
    const row = await db.orm.public.AiUsage.where({ userId, period }).first().catch(() => null);
    if (row) {
      await db.orm.public.AiUsage
        .where({ id: (row as UsageRow).id })
        .update({ requests: Number((row as UsageRow).requests ?? 0) + 1, updatedAt: now })
        .catch(() => undefined);
    } else {
      // A second instance may win this insert; the unique key refuses the loser,
      // and the next attempt reads the winner's count.
      await db.orm.public.AiUsage.create({ userId, period, requests: 1, updatedAt: now }).catch(() => undefined);
    }
    await pruneLockRows(userId, now);
  } catch (error) {
    console.warn("could not record a failed sign-in", error instanceof Error ? error.message : "unknown");
  }
}

/** Clears the failures after a correct password. */
export async function clearLoginFailures(userId: string): Promise<void> {
  try {
    const rows = await lockRows(userId);
    for (const row of rows) {
      await db.orm.public.AiUsage.where({ id: row.id }).delete().catch(() => undefined);
    }
  } catch (error) {
    console.warn("could not clear sign-in failures", error instanceof Error ? error.message : "unknown");
  }
}

/** Keeps the lock rows bounded: a day of buckets per account is plenty. */
async function pruneLockRows(userId: string, now: Temporal.Instant): Promise<void> {
  const rows = await lockRows(userId);
  for (const row of rows) {
    const bucket = Number(String(row.period).slice(LOCK_PERIOD_PREFIX.length));
    if (!Number.isFinite(bucket)) continue;
    const rowTime = bucket * LOCK_WINDOW_MINUTES * 60_000;
    if (now.epochMilliseconds - rowTime > LOCK_ROW_KEEP_MS) {
      await db.orm.public.AiUsage.where({ id: row.id }).delete().catch(() => undefined);
    }
  }
}

/** Asking for another confirmation link, per account. */
export function verificationResendAllowed(userId: string): boolean {
  return allowInProcess("resend:" + userId, 3, 60 * 60_000);
}
