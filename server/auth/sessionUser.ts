import { Temporal } from "@js-temporal/polyfill";
import crypto from "crypto";
import { db } from "../db.js";

function hashSessionToken(token: string) {
  return crypto
    .createHash("sha256")
    .update(token)
    .digest("hex");
}

export async function getSessionUser(token: string) {
  if (!token) {
    return null;
  }

  const tokenHash = hashSessionToken(token);

  const session = await db.orm.public.Session
    .where({ tokenHash })
    .first();

  if (!session) {
    return null;
  }

  if (session.revokedAt) {
    return null;
  }

  if (Temporal.Instant.compare(
    session.expiresAt,
    Temporal.Now.instant()
  ) <= 0) {
    return null;
  }

  const user = await db.orm.public.User
    .where({ id: session.userId })
    .first();

  if (!user || !user.isActive) {
    return null;
  }

  // "Last active" is a real field, refreshed on any authenticated request but at
  // most every ten minutes so a busy session does not write on every call.
  try {
    const last = (user as any).lastActiveAt ? Temporal.Instant.from(String((user as any).lastActiveAt)) : null;
    const now = Temporal.Now.instant();
    if (!last || now.epochMilliseconds - last.epochMilliseconds > 10 * 60 * 1000) {
      await db.orm.public.User.where({ id: user.id }).update({ lastActiveAt: now });
    }
  } catch (error) {
    console.warn("could not record last active", error instanceof Error ? error.message.slice(0, 120) : "unknown");
  }

  return {
    id: user.id,
    email: user.email,
    firstName: user.firstName,
    lastName: user.lastName,
    role: user.role,
    emailVerified: user.emailVerified,
    sessionId: session.id,
  };
}