import crypto from "node:crypto";

/** Reset links are valid for 30 minutes. */
export const RESET_TOKEN_LIFETIME_SECONDS = 30 * 60;

const MIN_SECRET_LENGTH = 32;

export type ResetPayload = {
  sub: string;
  exp: number;
  nonce: string;
};

/**
 * The secret that signs password-reset tokens.
 *
 * It must come from the environment in every environment, development included.
 * A fallback string in source would let anyone who reads the code forge a reset
 * link for any account.
 */
export function passwordResetSecret(env: NodeJS.ProcessEnv = process.env): string {
  const configured = env.PASSWORD_RESET_SECRET?.trim();
  if (!configured) {
    throw new Error(
      "PASSWORD_RESET_SECRET is not set. Add a random secret of at least 32 characters to the server environment.",
    );
  }
  if (configured.length < MIN_SECRET_LENGTH) {
    throw new Error(`PASSWORD_RESET_SECRET must be at least ${MIN_SECRET_LENGTH} characters long.`);
  }
  return configured;
}

function signature(secret: string, encoded: string, userId: string, passwordHash: string): string {
  return crypto
    .createHmac("sha256", secret)
    .update(userId)
    .update(":")
    .update(passwordHash)
    .update(":")
    .update(encoded)
    .digest("base64url");
}

/**
 * A stateless reset token. The signature covers the user's current password hash,
 * so changing the password invalidates every link issued before it.
 */
export function createResetToken(
  secret: string,
  userId: string,
  passwordHash: string,
  nowMs: number = Date.now(),
): string {
  const payload: ResetPayload = {
    sub: userId,
    exp: Math.floor(nowMs / 1000) + RESET_TOKEN_LIFETIME_SECONDS,
    nonce: crypto.randomBytes(32).toString("base64url"),
  };
  const encoded = Buffer.from(JSON.stringify(payload)).toString("base64url");
  return encoded + "." + signature(secret, encoded, userId, passwordHash);
}

export function verifyResetToken(
  secret: string,
  token: string,
  userId: string,
  passwordHash: string,
  nowMs: number = Date.now(),
): boolean {
  if (token.length > 2048) return false;
  const [encoded, suppliedSignature, extra] = token.split(".");
  if (!encoded || !suppliedSignature || extra !== undefined) return false;

  try {
    const payload = JSON.parse(Buffer.from(encoded, "base64url").toString("utf8")) as ResetPayload;
    if (
      payload.sub !== userId ||
      !Number.isInteger(payload.exp) ||
      payload.exp <= Math.floor(nowMs / 1000) ||
      typeof payload.nonce !== "string" ||
      payload.nonce.length < 32
    ) {
      return false;
    }

    const expected = signature(secret, encoded, userId, passwordHash);
    const suppliedBuffer = Buffer.from(suppliedSignature);
    const expectedBuffer = Buffer.from(expected);
    return suppliedBuffer.length === expectedBuffer.length &&
      crypto.timingSafeEqual(suppliedBuffer, expectedBuffer);
  } catch {
    return false;
  }
}

export function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (character) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  })[character] ?? character);
}
