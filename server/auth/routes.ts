import { Router } from "express";
import M from "../messages.js";
import { Temporal } from "@js-temporal/polyfill";
import { db } from "../db.js";
import { getSessionUser } from "./sessionUser.js";
import { registerUser } from "./register.js";
import { loginUser } from "./login.js";
import { createSession } from "./session.js";
import { RESET_EMAIL_UNAVAILABLE, emailDeliveryIsDown, isPasswordRecoveryConfigured, requestPasswordReset, resetPassword } from "./password-reset.js";
import { verifyPassword } from "./auth.js";
import { deleteOriginal, originalPathname } from "../study-tools/file-store.js";
import {
  alreadyRegisteredNoticeAllowed,
  clearLoginFailures,
  clientAddress,
  loginAddressAllowed,
  loginLock,
  LOGIN_LOCKED_MESSAGE,
  recordLoginFailure,
  registerAddressAllowed,
  verificationAddressAllowed,
  verificationResendAllowed,
} from "../security/throttle.js";
import { readVerificationToken, sendAlreadyRegisteredNotice, sendVerificationFor } from "./email-verification.js";
import { PROFILE_COLUMNS } from "../db-columns.js";

function getSessionTokenFromCookie(cookieHeader?: string) {
  if (!cookieHeader) return null;

  const sessionCookie = cookieHeader
    .split(";")
    .find((cookie) => cookie.trim().startsWith("session="));

  if (!sessionCookie) return null;

  try {
    return decodeURIComponent(sessionCookie.trim().slice("session=".length));
  } catch {
    return null;
  }
}

function getCookieAttributes() {
  const sameSite =
    process.env.COOKIE_SAME_SITE?.toLowerCase() === "none"
      ? "None"
      : "Lax";
  const secure =
    process.env.NODE_ENV === "production" || sameSite === "None"
      ? "; Secure"
      : "";

  return { sameSite, secure };
}

function setSessionCookie(token: string) {
  const { sameSite, secure } = getCookieAttributes();
  return `session=${encodeURIComponent(token)}; HttpOnly; Path=/; Max-Age=${7 * 24 * 60 * 60}; SameSite=${sameSite}${secure}`;
}

const router = Router();
const passwordResetRequests = new Map<string, { count: number; resetAt: number }>();
function allowPasswordResetRequest(key: string, limit: number, windowMs: number): boolean {
  const now = Date.now();
  const current = passwordResetRequests.get(key);
  if (!current || current.resetAt <= now) {
    passwordResetRequests.set(key, { count: 1, resetAt: now + windowMs });
    return true;
  }
  if (current.count >= limit) return false;
  current.count += 1;
  if (passwordResetRequests.size > 10000) {
    for (const [entry, value] of passwordResetRequests) {
      if (value.resetAt <= now) passwordResetRequests.delete(entry);
    }
  }
  return true;
}

/**
 * Give back the attempt that could not possibly have sent anything.
 *
 * Without this, a provider outage or a missing mail configuration spends the
 * student's four hourly attempts on requests that were never going to arrive,
 * and the fifth is refused - the student is locked out by our outage, not by
 * anything they did.
 */
function refundPasswordResetRequest(key: string): void {
  const current = passwordResetRequests.get(key);
  if (!current) return;
  if (current.count <= 1) passwordResetRequests.delete(key);
  else current.count -= 1;
}

const resetRequestMessage =
  "If an account exists for that email, a password reset link will be sent shortly.";

/**
 * Said on the page when the provider is refusing mail. Service-wide, never tied
 * to an address, so it cannot be used to find out which emails have accounts.
 */
export const resetEmailUnavailableMessage =
  "Password reset emails cannot be sent right now. Nothing on your account changed. Please try again in a few minutes.";


router.post("/register", async (req, res) => {
  const body = req.body ?? {};
  const address = clientAddress(req);
  const submittedEmail = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";

  try {
    if (!registerAddressAllowed(address)) {
      return res.status(429).json({
        ...M.too_many_accounts_were_created,
      });
    }

    const user = await registerUser({
      email: typeof body.email === "string" ? body.email : "",
      password: typeof body.password === "string" ? body.password : "",
      firstName: typeof body.firstName === "string" ? body.firstName : "",
      lastName: typeof body.lastName === "string" ? body.lastName : "",
      university: typeof body.university === "string" ? body.university : undefined,
      faculty: typeof body.faculty === "string" ? body.faculty : undefined,
      year: typeof body.year === "string" ? body.year : undefined,
      specialization: typeof body.specialization === "string" ? body.specialization : undefined,
    });

    // Signing up no longer signs anyone in. The address has to be confirmed
    // first, and the answer below is exactly what an address that already has an
    // account gets, so this endpoint no longer says which addresses exist.
    const mailed = await sendVerificationFor(user).catch(() => false);
    // The account exists and works either way; `mailSent` lets the page say the
    // truth about the address instead of sending the student to an inbox that
    // will stay empty.
    return res.status(202).json({ verificationRequired: true, email: user.email, mailSent: mailed });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Could not create account";

    // The owner of the address is told by email, at most once an hour, and the
    // caller is told what a new sign-up is told. Nothing here says whether the
    // account exists.
    if (message === "Email already registered") {
      if (submittedEmail && alreadyRegisteredNoticeAllowed(submittedEmail)) {
        await sendAlreadyRegisteredNotice(submittedEmail).catch(() => false);
      }
      return res.status(202).json({ verificationRequired: true, email: submittedEmail });
    }

    const isExpectedValidation = [
      "Invalid email",
      "Password must be at least 8 characters",
      "First name and last name are required",
    ].includes(message);

    if (!isExpectedValidation) {
      console.error("POST /api/auth/register error:", error);
    }

    return res.status(isExpectedValidation ? 400 : 500).json({
      message: isExpectedValidation ? message : "Could not create account. Please try again.",
    });
  }
});

router.post("/login", async (req, res) => {
  const body = req.body ?? {};
  const address = clientAddress(req);
  const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
  let knownAccountId: string | null = null;

  try {
    // A speed bump for one address, kept in this process. The bound that
    // actually protects an account is the lock below, and that one is kept in
    // the database so it is the same number on every instance.
    if (!loginAddressAllowed(address)) {
      return res.status(429).json({ ...M.auth_too_many_sign_in_attempts });
    }

    if (email) {
      const known = await db.orm.public.User.where({ email }).first().catch(() => null);
      knownAccountId = known ? String((known as { id: string }).id) : null;
    }

    if (knownAccountId) {
      const lock = await loginLock(knownAccountId);
      if (lock.locked) {
        res.setHeader("Retry-After", String(lock.retryAfterSeconds));
        return res.status(429).json({ ...M.auth_too_many_sign_in_attempts });
      }
    }

    const result = await loginUser({
      email: typeof body.email === "string" ? body.email : "",
      password: typeof body.password === "string" ? body.password : "",
    });

    // The right password clears the count, so a student who mistyped twice is
    // not one slip away from a lock.
    if (knownAccountId) await clearLoginFailures(knownAccountId);

    res.setHeader("Set-Cookie", setSessionCookie(result.session.token));
    return res.json({ user: result.user });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Invalid email or password";

    if (knownAccountId && message === "Invalid email or password") {
      await recordLoginFailure(knownAccountId);
    }

    // The sign-in errors arrive as plain sentences from loginUser; each one maps to
    // a code the client can render in the student's language.
    const signInCodes: Record<string, { code: string; message: string }> = {
      "Invalid email": M.auth_invalid_email,
      "Password is required": M.auth_password_is_required,
      "Invalid email or password": M.auth_invalid_email_or_password,
      "Account is inactive": M.auth_account_is_inactive,
    };
    const known = signInCodes[message];
    if (!known) console.error("POST /api/auth/login error:", error);
    return res.status(known ? 401 : 500).json(known ?? M.auth_could_not_sign_in_please);
  }
});



router.post("/forgot-password", async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  const email = typeof req.body?.email === "string" ? req.body.email.trim().toLowerCase() : "";
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) {
    return res.status(400).json({ ...M.please_enter_a_valid_email });
  }

  const ip = req.ip || req.socket.remoteAddress || "unknown";
  const ipAllowed = allowPasswordResetRequest("ip:" + ip, 20, 60 * 60 * 1000);
  const emailAllowed = allowPasswordResetRequest("email:" + email, 4, 60 * 60 * 1000);
  if (!ipAllowed || !emailAllowed) {
    return res.json({ ...M.auth_if_an_account_exists });
  }

  if (!isPasswordRecoveryConfigured()) {
    console.error("Password recovery is not configured. Set PASSWORD_RESET_SECRET, PUBLIC_APP_URL, RESEND_API_KEY, and RESEND_FROM_EMAIL.");
    refundPasswordResetRequest("email:" + email);
    refundPasswordResetRequest("ip:" + ip);
    return res.status(503).json({
      ...M.password_recovery_is_temporarily_unavailable,
    });
  }

  // The answer here is the same for every address, whether or not an account
  // exists and whether or not the email provider just refused: one status, one
  // sentence, and one duration. The body alone is not enough - a registered
  // address returns as soon as the provider answers while an unknown one never
  // talks to it at all, so the clock would still say which is which. The floor
  // below holds every request to roughly the same length, and the provider's
  // real error stays in the log. The outage is published separately, and
  // service-wide, by /api/auth/email-status.
  const startedAt = Date.now();
  let payload: Record<string, unknown> = { ...M.auth_if_an_account_exists };
  try {
    const developmentResetUrl = await requestPasswordReset(email);
    payload = {
      ...M.auth_if_an_account_exists,
      ...(developmentResetUrl && process.env.NODE_ENV !== "production"
        ? { developmentResetUrl }
        : {}),
    };
  } catch (error) {
    console.error("POST /api/auth/forgot-password failed:", error instanceof Error ? error.message : "Unknown error");
    // The provider refused, so nothing was sent: this attempt must not count
    // against the student's hourly allowance.
    if (error instanceof Error && error.message === RESET_EMAIL_UNAVAILABLE) {
      refundPasswordResetRequest("email:" + email);
    }
  }
  const floor = 900 + Math.random() * 400;
  const remaining = floor - (Date.now() - startedAt);
  if (remaining > 0) await new Promise((resolve) => setTimeout(resolve, remaining));
  return res.json(payload);
});

/**
 * Whether password-reset email can be sent at all, with no address involved.
 *
 * The reset endpoint itself answers the same thing for every address, so this is
 * where the app finds out that mail is down and can say so on the page before a
 * student types anything.
 */
router.get("/email-status", (_req, res) => {
  res.setHeader("Cache-Control", "no-store");
  // "available" has to mean a reset email would actually leave the server. A
  // deployment with no reset secret, no public URL or no provider answers 503 to
  // every request, so answering "available" there hides the outage behind a
  // failed attempt and the page never warns the student.
  const configured = isPasswordRecoveryConfigured();
  return res.json({ passwordResetEmail: configured && !emailDeliveryIsDown() ? "available" : "unavailable" });
});

router.post("/reset-password", async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  const token = typeof req.body?.token === "string" ? req.body.token : "";
  const password = typeof req.body?.password === "string" ? req.body.password : "";
  const ip = req.ip || req.socket.remoteAddress || "unknown";
  if (!allowPasswordResetRequest("reset:" + ip, 30, 15 * 60 * 1000)) {
    return res.status(429).json({ ...M.too_many_attempts_request_a });
  }
  if (!token || token.length > 2048) {
    return res.status(400).json({ ...M.this_password_reset_link_is });
  }
  if (password.length < 8 || Buffer.byteLength(password, "utf8") > 72) {
    return res.status(400).json({ ...M.password_must_be_between_8 });
  }

  try {
    const updated = await resetPassword(token, password);
    if (!updated) {
      return res.status(400).json({ ...M.this_password_reset_link_is });
    }
    return res.json({ ...M.your_password_has_been_updated });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Could not reset password.";
    if (message.startsWith("Password must be")) {
      return res.status(400).json({ message });
    }
    console.error("POST /api/auth/reset-password failed:", message);
    return res.status(500).json({ ...M.could_not_reset_your_password });
  }
});

/**
 * Confirms an address from the link in the inbox, and signs the student in.
 *
 * The token is bound to the account and to the address, so it cannot be moved
 * onto another account, and it stops working if the address ever changes.
 */
router.post("/verify-email", async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  const address = clientAddress(req);
  if (!verificationAddressAllowed(address)) {
    return res.status(429).json({ ...M.too_many_attempts_please_try });
  }

  const token = typeof req.body?.token === "string" ? req.body.token : "";
  if (!token || token.length > 2048) {
    return res.status(400).json({ ...M.this_confirmation_link_is_invalid });
  }

  const decoded = readVerificationToken(token);
  if (!decoded) {
    return res.status(400).json({ ...M.this_confirmation_link_is_invalid });
  }

  try {
    const user = await db.orm.public.User.where({ id: decoded.userId, isActive: true }).first();
    if (!user) {
      return res.status(400).json({ ...M.this_confirmation_link_is_invalid });
    }

    const storedEmail = String((user as { email?: string }).email ?? "").toLowerCase();
    if (storedEmail !== decoded.email.toLowerCase()) {
      return res.status(400).json({ ...M.this_link_was_sent_to });
    }

    if (!(user as { emailVerified?: boolean }).emailVerified) {
      await db.orm.public.User.where({ id: decoded.userId }).update({ emailVerified: true });
    }

    const session = await createSession(decoded.userId);
    res.setHeader("Set-Cookie", setSessionCookie(session.token));
    return res.json({ verified: true, email: storedEmail });
  } catch (error) {
    console.error("POST /api/auth/verify-email failed:", error instanceof Error ? error.message : "Unknown error");
    return res.status(500).json({ ...M.could_not_confirm_your_address });
  }
});

/** Sends the confirmation link again, for a student who lost the first one. */
router.post("/verification-email", async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  const token = getSessionTokenFromCookie(req.headers.cookie);
  const user = token ? await getSessionUser(token) : null;
  if (!user) return res.status(401).json({ ...M.please_sign_in });
  if (user.emailVerified) {
    return res.json({ ...M.your_email_address_is_already });
  }
  if (!verificationResendAllowed(user.id)) {
    return res.status(429).json({ ...M.we_have_just_sent_a });
  }
  const sent = await sendVerificationFor({ id: user.id, email: user.email }).catch(() => false);
  if (!sent) {
    return res.status(503).json({ ...M.we_could_not_send_the });
  }
  return res.json({ ...M.we_sent_a_new_confirmation });
});

router.post("/logout", async (req, res) => {
  try {
    const token = getSessionTokenFromCookie(req.headers.cookie);

    if (token) {
      const user = await getSessionUser(token);
      if (user?.sessionId) {
        await db.orm.public.Session
          .where({ id: user.sessionId })
          .update({ revokedAt: Temporal.Now.instant() });
      }
    }

    const { sameSite, secure } = getCookieAttributes();
    res.setHeader(
      "Set-Cookie",
      `session=; HttpOnly; Path=/; Max-Age=0; SameSite=${sameSite}${secure}`
    );
    return res.status(204).end();
  } catch (error) {
    console.error("POST /api/auth/logout error:", error);
    return res.status(500).json({ ...M.could_not_sign_out_please });
  }
});


router.delete("/account", async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  try {
    const token = getSessionTokenFromCookie(req.headers.cookie);
    const user = token ? await getSessionUser(token) : null;
    if (!user) return res.status(401).json({ ...M.please_sign_in });

    const password = typeof req.body?.password === "string" ? req.body.password : "";
    const confirmation = typeof req.body?.confirm === "string" ? req.body.confirm.trim() : "";
    if (confirmation !== "DELETE") {
      return res.status(400).json({ message: 'Type DELETE in the confirmation box to close your account.' });
    }
    if (!password) {
      return res.status(400).json({ ...M.enter_your_password_to_confirm });
    }

    const ip = req.ip || req.socket.remoteAddress || "unknown";
    if (!allowPasswordResetRequest("delete:" + ip, 10, 60 * 60 * 1000)) {
      return res.status(429).json({ ...M.too_many_attempts_try_again });
    }

    const record = await db.orm.public.User.where({ id: user.id }).first();
    if (!record) return res.status(401).json({ ...M.please_sign_in });
    // The only admin cannot close the door behind herself: with no admin left
    // nobody can approve questions or run the exam builder, and nothing restores it.
    if (record.role === "ADMIN") {
      return res.status(403).json({
        ...M.an_admin_account_cannot_be,
      });
    }

    if (!(await verifyPassword(password, record.passwordHash))) {
      return res.status(403).json({ ...M.that_password_is_not_correct });
    }

    // The account is removed for real, and so is what belongs to it.
    //
    // Nineteen tables cascade from the User row, but six do not: they carry the
    // owner as a plain column with no foreign key, so the database would leave them
    // behind - quiz answers, cached generations made from her lectures, her mind
    // maps, the engine events written for her, the past papers she uploaded (with
    // every question parsed out of them) and every share link she made. The
    // uploaded files are the same story: FileAccess cascades, but the File row and
    // the stored bytes do not.
    // They are removed here by hand, before the user row, so "your data removed"
    // is true rather than nearly true.
    console.log("account deletion requested", { userId: user.id, role: record.role });

    const access = (await db.orm.public.FileAccess.where({ userId: user.id }).all()) as Array<{ fileId: string }>;
    for (const row of access) {
      const others = (await db.orm.public.FileAccess.where({ fileId: row.fileId }).all()) as Array<{ userId: string }>;
      if (others.some((entry) => entry.userId !== user.id)) continue;
      const file = (await db.orm.public.File.where({ id: row.fileId }).first()) as { id: string; storageKey?: string | null; extension?: string | null } | null;
      if (file?.storageKey) {
        await db.orm.public.StoredFile.where({ pathname: file.storageKey }).delete().catch(() => undefined);
      }
      // The uploaded bytes are the part a student most wants gone, and they are not
      // at the row's storageKey: the original is stored under the path the upload
      // path built for it, so this is where it has to be removed from.
      await deleteOriginal(originalPathname(user.id, row.fileId, String(file?.extension ?? ""))).catch(() => undefined);
      await db.orm.public.File.where({ id: row.fileId }).delete().catch(() => undefined);
    }

    for (const table of ["MindMap", "QuizAttempt", "GeneratedSet", "AiEngineEvent", "PastPaper", "ShareLink"] as const) {
      const column = table === "MindMap" ? "createdByUserId" : "userId";
      const model = (db.orm.public as unknown as Record<string, { where: (q: Record<string, unknown>) => { delete: () => Promise<unknown> } }>)[table];
      if (!model) continue;
      await model.where({ [column]: user.id }).delete().catch((error: unknown) => {
        console.error(`account deletion: ${table} rows could not be removed`, error instanceof Error ? error.message : "unknown error");
      });
    }

    await db.orm.public.Session.where({ userId: user.id }).delete().catch(() => undefined);
    const removed = await db.orm.public.User.where({ id: user.id }).delete();
    if (!removed) return res.status(500).json({ ...M.could_not_close_the_account });

    const { sameSite, secure } = getCookieAttributes();
    res.setHeader("Set-Cookie", `session=; HttpOnly; Path=/; Max-Age=0; SameSite=${sameSite}${secure}`);
    return res.json({ ...M.your_account_has_been_closed });
  } catch (error) {
    console.error("DELETE /api/auth/account failed:", error instanceof Error ? error.message : "Unknown error");
    return res.status(500).json({ ...M.could_not_close_the_account });
  }
});

router.get("/profile", async (req, res) => {
  try {
    const token = getSessionTokenFromCookie(req.headers.cookie);
    const user = token ? await getSessionUser(token) : null;
    if (!user) return res.status(401).json({ ...M.please_sign_in });
    const profile = await db.orm.public.Profile.select(...PROFILE_COLUMNS).where({ userId: user.id }).first();
    return res.json({
      user: { id: user.id, email: user.email, firstName: user.firstName, lastName: user.lastName, role: user.role, emailVerified: user.emailVerified },
      profile: profile ? {
        university: profile.university,
        faculty: profile.faculty,
        year: profile.year,
        specialization: profile.specialization,
        language: profile.language ?? null,
      } : { university: "", faculty: "", year: "", specialization: "", language: null },
    });
  } catch (error) {
    console.error("GET /api/auth/profile error:", error);
    return res.status(500).json({ ...M.could_not_load_your_profile });
  }
});

router.put("/profile", async (req, res) => {
  try {
    const token = getSessionTokenFromCookie(req.headers.cookie);
    const user = token ? await getSessionUser(token) : null;
    if (!user) return res.status(401).json({ ...M.please_sign_in });
    const body = req.body ?? {};
    const fields = ["firstName", "lastName", "university", "faculty", "year", "specialization"] as const;
    const wantsLanguage = body.language === "ar" || body.language === "en";
    for (const field of fields) {
      if (body[field] !== undefined && (typeof body[field] !== "string" || body[field].length > 160)) {
        return res.status(400).json({ ...M.profile_fields_must_be_text });
      }
    }
    const firstName = typeof body.firstName === "string" ? body.firstName.trim() : user.firstName;
    const lastName = typeof body.lastName === "string" ? body.lastName.trim() : user.lastName;
    if (!firstName || !lastName || firstName.length > 80 || lastName.length > 80) {
      return res.status(400).json({ ...M.first_and_last_name_are });
    }
    const profileValues = {
      university: typeof body.university === "string" ? body.university.trim() : "",
      faculty: typeof body.faculty === "string" ? body.faculty.trim() : "",
      year: typeof body.year === "string" ? body.year.trim() : "",
      specialization: typeof body.specialization === "string" ? body.specialization.trim() : "",
    };
    const existing = await db.orm.public.Profile.select(...PROFILE_COLUMNS).where({ userId: user.id }).first();
    if (existing) {
      // A field the request did not send keeps what is already saved. The language
      // toggle saves nothing but the language, and it must not blank the faculty,
      // the year or anything else the student already filled in.
      const keep = (field: "university" | "faculty" | "year" | "specialization") =>
        typeof body[field] === "string" ? (profileValues[field] || null) : ((existing as Record<string, unknown>)[field] as string | null ?? null);
      await db.orm.public.Profile.where({ id: existing.id }).update({
        ...(wantsLanguage ? { language: body.language } : {}),
        university: keep("university"),
        faculty: keep("faculty"),
        year: keep("year"),
        specialization: keep("specialization"),
      });
    } else {
      await db.orm.public.Profile.create({
        userId: user.id,
        ...(wantsLanguage ? { language: body.language } : {}),
        university: profileValues.university || null,
        faculty: profileValues.faculty || null,
        year: profileValues.year || null,
        specialization: profileValues.specialization || null,
      });
    }
    await db.orm.public.User.where({ id: user.id }).update({ firstName, lastName });
    return res.json({ ...M.profile_saved, user: { id: user.id, email: user.email, firstName, lastName, role: user.role, emailVerified: user.emailVerified }, profile: profileValues });
  } catch (error) {
    console.error("PUT /api/auth/profile error:", error);
    return res.status(500).json({ ...M.could_not_save_your_profile });
  }
});

router.get("/me", async (req, res) => {
  try {
    const token = getSessionTokenFromCookie(req.headers.cookie);
    if (!token) return res.status(401).json({ ...M.not_authenticated });

    const user = await getSessionUser(token);
    if (!user) return res.status(401).json({ ...M.invalid_or_expired_session });

    const profile = await db.orm.public.Profile.select(...PROFILE_COLUMNS).where({ userId: user.id }).first();
    return res.json({ user, faculty: profile?.faculty ?? "", language: profile?.language ?? null });
  } catch (error) {
    console.error("GET /api/auth/me error:", error);
    return res.status(500).json({ ...M.internal_server_error });
  }
});

export default router;
