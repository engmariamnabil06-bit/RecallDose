/**
 * A station, sealed into the id the browser sends back.
 *
 * Nothing is stored on the server: a station, its answer key, its checklist and
 * the passage from the student's own lecture travel to the browser encrypted and
 * come back with the answer. A deployment that runs several instances of the
 * same function therefore has no shared memory to lose.
 *
 * Encrypted, not merely signed: a signed token would still decode to the answer
 * key in the browser, and a student could read the model answer before writing
 * theirs. AES-256-GCM keeps it unreadable and rejects anything tampered with.
 * The token is bound to the student it was written for and carries its own
 * expiry.
 */
import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";

export type StationChecklistItem = { step: string; weight: number };

export type SealedStation = {
  kind: string;
  title: string;
  prompt: string;
  answer: string;
  mustInclude: string[];
  checklist: StationChecklistItem[];
  quote: string;
  passage: string;
  figureId: string | null;
  figurePage: number | null;
  faculty: string;
  subject: string;
  language: "ar" | "en";
};

const TTL_MS = 3 * 60 * 60 * 1000;
const TOKEN_VERSION = "os1";

let warnedNoSecret = false;

function signingSecret(): string {
  const configured = process.env.OSCE_TOKEN_SECRET?.trim()
    || process.env.ORAL_EXAM_TOKEN_SECRET?.trim()
    || process.env.SESSION_SECRET?.trim()
    || process.env.GEMINI_API_KEY?.trim();
  if (configured) return configured;
  if (!warnedNoSecret) {
    warnedNoSecret = true;
    console.warn("OSCE_TOKEN_SECRET is not set; station tokens use the built-in development key.");
  }
  return "recalldose-practical-station-development-key";
}

function sealingKey(): Buffer {
  return createHash("sha256").update(`${signingSecret()}:osce-station-token`).digest();
}

type Payload = {
  v: number;
  exp: number;
  u: string;
  k: string;
  ti: string;
  p: string;
  a: string;
  m: string[];
  c: { s: string; w: number }[];
  q: string;
  pg: string;
  f: string | null;
  fp: number | null;
  fa: string;
  su: string;
  lg: string;
};

export function sealStation(station: SealedStation, userId: string): string {
  const payload: Payload = {
    v: 1,
    exp: Date.now() + TTL_MS,
    u: String(userId),
    k: station.kind,
    ti: station.title,
    p: station.prompt,
    a: station.answer,
    m: station.mustInclude,
    c: station.checklist.map((item) => ({ s: item.step, w: item.weight })),
    q: station.quote,
    pg: station.passage,
    f: station.figureId,
    fp: station.figurePage,
    fa: station.faculty,
    su: station.subject,
    lg: station.language,
  };
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", sealingKey(), iv);
  const ciphertext = Buffer.concat([cipher.update(JSON.stringify(payload), "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${TOKEN_VERSION}.${iv.toString("base64url")}.${Buffer.concat([ciphertext, tag]).toString("base64url")}`;
}

/** Open a station token for one student. Undefined for anything this server did not seal. */
export function readStation(token: string, userId: string): SealedStation | undefined {
  const parts = String(token ?? "").split(".");
  if (parts.length !== 3 || parts[0] !== TOKEN_VERSION) return undefined;
  let payload: Payload;
  try {
    const iv = Buffer.from(parts[1], "base64url");
    const body = Buffer.from(parts[2], "base64url");
    if (iv.length !== 12 || body.length < 17) return undefined;
    const decipher = createDecipheriv("aes-256-gcm", sealingKey(), iv);
    decipher.setAuthTag(body.subarray(body.length - 16));
    const plaintext = Buffer.concat([decipher.update(body.subarray(0, body.length - 16)), decipher.final()]).toString("utf8");
    payload = JSON.parse(plaintext) as Payload;
  } catch {
    return undefined;
  }
  if (!payload || payload.v !== 1 || typeof payload.exp !== "number" || payload.exp < Date.now()) return undefined;
  if (typeof payload.u !== "string" || !userId || payload.u !== String(userId)) return undefined;
  if (typeof payload.p !== "string" || typeof payload.a !== "string" || !Array.isArray(payload.c)) return undefined;
  return {
    kind: String(payload.k ?? ""),
    title: String(payload.ti ?? ""),
    prompt: payload.p,
    answer: payload.a,
    mustInclude: Array.isArray(payload.m) ? payload.m.filter((item) => typeof item === "string") : [],
    checklist: payload.c
      .filter((item) => item && typeof item.s === "string")
      .map((item) => ({ step: item.s, weight: Number.isFinite(Number(item.w)) ? Number(item.w) : 1 })),
    quote: String(payload.q ?? ""),
    passage: String(payload.pg ?? ""),
    figureId: typeof payload.f === "string" && payload.f ? payload.f : null,
    figurePage: Number.isFinite(Number(payload.fp)) ? Number(payload.fp) : null,
    faculty: String(payload.fa ?? "generic"),
    subject: String(payload.su ?? ""),
    language: payload.lg === "ar" ? "ar" : "en",
  };
}
