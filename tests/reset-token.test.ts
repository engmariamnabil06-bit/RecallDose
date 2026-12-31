import { describe, expect, it } from "vitest";
import {
  RESET_TOKEN_LIFETIME_SECONDS,
  createResetToken,
  escapeHtml,
  passwordResetSecret,
  verifyResetToken,
} from "../server/auth/reset-token";

const SECRET = "test-secret-with-at-least-thirty-two-characters";
const USER = "user-123";
const HASH = "$2b$12$examplehashvalueexamplehashvalueexamplehashvalu";
const NOW = Date.UTC(2030, 0, 1, 12, 0, 0);

describe("passwordResetSecret", () => {
  it("throws when the secret is missing", () => {
    expect(() => passwordResetSecret({})).toThrow(/PASSWORD_RESET_SECRET is not set/);
    expect(() => passwordResetSecret({ PASSWORD_RESET_SECRET: "   " })).toThrow(/not set/);
  });

  it("throws when the secret is too short", () => {
    expect(() => passwordResetSecret({ PASSWORD_RESET_SECRET: "short" })).toThrow(/at least 32 characters/);
  });

  it("returns the trimmed secret when it is long enough", () => {
    expect(passwordResetSecret({ PASSWORD_RESET_SECRET: `  ${SECRET}  ` })).toBe(SECRET);
  });

  it("has no development fallback, even outside production", () => {
    expect(() => passwordResetSecret({ NODE_ENV: "development" })).toThrow(/not set/);
    expect(() => passwordResetSecret({ NODE_ENV: "test" })).toThrow(/not set/);
  });
});

describe("reset tokens", () => {
  it("verifies a token issued for the same user, secret and password hash", () => {
    const token = createResetToken(SECRET, USER, HASH, NOW);
    expect(verifyResetToken(SECRET, token, USER, HASH, NOW)).toBe(true);
  });

  it("stays valid until the 30 minute lifetime ends", () => {
    const token = createResetToken(SECRET, USER, HASH, NOW);
    const justBefore = NOW + (RESET_TOKEN_LIFETIME_SECONDS - 60) * 1000;
    expect(verifyResetToken(SECRET, token, USER, HASH, justBefore)).toBe(true);
  });

  it("rejects an expired token", () => {
    const token = createResetToken(SECRET, USER, HASH, NOW);
    const afterExpiry = NOW + (RESET_TOKEN_LIFETIME_SECONDS + 1) * 1000;
    expect(verifyResetToken(SECRET, token, USER, HASH, afterExpiry)).toBe(false);
  });

  it("rejects a token signed with a different secret", () => {
    const token = createResetToken(SECRET, USER, HASH, NOW);
    expect(verifyResetToken("another-secret-that-is-also-long-enough", token, USER, HASH, NOW)).toBe(false);
  });

  it("rejects a token for a different user", () => {
    const token = createResetToken(SECRET, USER, HASH, NOW);
    expect(verifyResetToken(SECRET, token, "user-456", HASH, NOW)).toBe(false);
  });

  it("rejects a token once the password hash has changed", () => {
    const token = createResetToken(SECRET, USER, HASH, NOW);
    expect(verifyResetToken(SECRET, token, USER, "$2b$12$differenthashvalue", NOW)).toBe(false);
  });

  it("rejects a token whose payload was edited", () => {
    const token = createResetToken(SECRET, USER, HASH, NOW);
    const [, signature] = token.split(".");
    const forged = Buffer.from(JSON.stringify({ sub: USER, exp: 9999999999, nonce: "x".repeat(43) })).toString("base64url");
    expect(verifyResetToken(SECRET, `${forged}.${signature}`, USER, HASH, NOW)).toBe(false);
  });

  it("rejects malformed tokens", () => {
    const token = createResetToken(SECRET, USER, HASH, NOW);
    const [encoded, signature] = token.split(".");
    expect(verifyResetToken(SECRET, "", USER, HASH, NOW)).toBe(false);
    expect(verifyResetToken(SECRET, encoded, USER, HASH, NOW)).toBe(false);
    expect(verifyResetToken(SECRET, `${token}.extra`, USER, HASH, NOW)).toBe(false);
    expect(verifyResetToken(SECRET, `${encoded}.${signature.slice(0, -2)}`, USER, HASH, NOW)).toBe(false);
    expect(verifyResetToken(SECRET, "a".repeat(2049), USER, HASH, NOW)).toBe(false);
  });

  it("gives every token a different nonce", () => {
    expect(createResetToken(SECRET, USER, HASH, NOW)).not.toBe(createResetToken(SECRET, USER, HASH, NOW));
  });
});

describe("escapeHtml", () => {
  it("escapes the characters that can break out of an attribute or tag", () => {
    expect(escapeHtml(`<a href="x&y">'z'</a>`)).toBe("&lt;a href=&quot;x&amp;y&quot;&gt;&#39;z&#39;&lt;/a&gt;");
  });

  it("leaves plain text alone", () => {
    expect(escapeHtml("https://example.test/reset?token=abc")).toBe("https://example.test/reset?token=abc");
  });
});
