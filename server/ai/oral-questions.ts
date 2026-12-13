/**
 * Generated oral exam questions.
 *
 * The examiner can write its own questions for a subject and topic instead of
 * drawing them from the question bank. Each generated item arrives with what
 * it takes to mark an answer: the four options, which one is correct, why it is
 * correct, and what a wrong answer would look like. Grading then runs on that
 * key, so the deterministic rubric works unchanged and nothing has to be
 * hand-written.
 *
 * The question text stays English (her decision: there is no Arabic medical
 * material to ground Arabic questions on). That rule is enforced here, not
 * trusted to the prompt: an item whose stem, options or answer key contains
 * Arabic characters is thrown away and the model is asked again. The refusal
 * reason and all feedback still come back in the student's language.
 *
 * Nothing is stored on the server. The whole question, its answer key and its
 * source quote are sealed into an encrypted token, and the client sends that
 * token back with the answer. A deployment that runs several instances of the
 * same function therefore has no shared memory to lose: whichever instance
 * marks the answer can open the token and mark it correctly.
 *
 * The token is encrypted, not merely signed. A signed token would still be
 * readable in the browser: base64 decodes to the answer key, and a student
 * could read the answer before answering. AES-256-GCM keeps the payload
 * unreadable and still rejects anything tampered with. The token is also bound
 * to the student it was written for, so one student cannot replay another
 * student's question. It carries its own expiry, which replaces the old
 * in-memory TTL.
 */
import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";
import { callGemini, studyAiEnabled } from "./study-ai.js";

export type Language = "ar" | "en";

export type GeneratedQuestion = {
  id: string;
  text: string;
  subject: string;
  topic: string;
  difficulty: "EASY" | "MEDIUM" | "HARD";
  options: { id: string; text: string; isCorrect: boolean; optionOrder: number }[];
  correct: string;
  explanation: string;
  wrongLooksLike: string;
  sourceQuote: string;
  createdAt: number;
};

const TTL_MS = 90 * 60 * 1000;
const TOKEN_VERSION = "oq2";

/**
 * The sealing key. Set ORAL_EXAM_TOKEN_SECRET in a real deployment so every
 * instance seals with the same key and a token survives a restart. The
 * fallbacks keep local development working without configuration.
 */
function signingSecret(): string {
  const configured = process.env.ORAL_EXAM_TOKEN_SECRET?.trim()
    || process.env.SESSION_SECRET?.trim()
    || process.env.GEMINI_API_KEY?.trim();
  if (configured) return configured;
  if (!warnedNoSecret) {
    warnedNoSecret = true;
    console.warn("ORAL_EXAM_TOKEN_SECRET is not set; oral exam question tokens use the built-in development key.");
  }
  return "recalldose-oral-exam-development-key";
}
let warnedNoSecret = false;

function sealingKey(): Buffer {
  return createHash("sha256").update(`${signingSecret()}:oral-exam-question-token`).digest();
}

type TokenPayload = {
  v: number;
  exp: number;
  u: string;  // the student the question was written for
  t: string;  // question text
  s: string;  // subject
  k: string;  // topic
  d: string;  // difficulty
  o: string[];// options
  c: number;  // correct index
  e: string;  // explanation
  w: string;  // what a wrong answer looks like
  q: string;  // source quote
};

/** Seal a generated question into the opaque id the client sends back. */
export function sealQuestion(question: Omit<GeneratedQuestion, "id">, userId: string): string {
  const payload: TokenPayload = {
    v: 1,
    exp: Date.now() + TTL_MS,
    u: String(userId),
    t: question.text,
    s: question.subject,
    k: question.topic,
    d: question.difficulty,
    o: question.options.map((option) => option.text),
    c: question.options.findIndex((option) => option.isCorrect),
    e: question.explanation,
    w: question.wrongLooksLike,
    q: question.sourceQuote,
  };
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", sealingKey(), iv);
  const ciphertext = Buffer.concat([
    cipher.update(JSON.stringify(payload), "utf8"),
    cipher.final(),
  ]);
  const tag = cipher.getAuthTag();
  return `${TOKEN_VERSION}.${iv.toString("base64url")}.${Buffer.concat([ciphertext, tag]).toString("base64url")}`;
}

/**
 * Open a question token for one student. Returns undefined for anything this
 * server did not seal, that has been tampered with, that has expired, or that
 * was sealed for a different student.
 */
export function readGeneratedQuestion(token: string, userId: string): GeneratedQuestion | undefined {
  const parts = String(token ?? "").split(".");
  if (parts.length !== 3 || parts[0] !== TOKEN_VERSION) return undefined;
  let payload: TokenPayload;
  try {
    const iv = Buffer.from(parts[1], "base64url");
    const body = Buffer.from(parts[2], "base64url");
    if (iv.length !== 12 || body.length < 17) return undefined;
    const decipher = createDecipheriv("aes-256-gcm", sealingKey(), iv);
    decipher.setAuthTag(body.subarray(body.length - 16));
    const plaintext = Buffer.concat([decipher.update(body.subarray(0, body.length - 16)), decipher.final()]).toString("utf8");
    payload = JSON.parse(plaintext) as TokenPayload;
  } catch {
    return undefined;
  }
  if (!payload || payload.v !== 1 || typeof payload.exp !== "number" || payload.exp < Date.now()) return undefined;
  // Bound to the student it was written for.
  if (typeof payload.u !== "string" || !userId || payload.u !== String(userId)) return undefined;
  if (typeof payload.t !== "string" || !Array.isArray(payload.o) || payload.o.length !== 4) return undefined;
  const correctIndex = Number(payload.c);
  if (!Number.isInteger(correctIndex) || correctIndex < 0 || correctIndex > 3) return undefined;

  const options = payload.o.map((text, index) => ({
    id: `opt-${index}`,
    text: String(text),
    isCorrect: index === correctIndex,
    optionOrder: index,
  }));
  return {
    id: token,
    text: payload.t,
    subject: String(payload.s ?? ""),
    topic: String(payload.k ?? ""),
    difficulty: (payload.d === "EASY" || payload.d === "HARD" ? payload.d : "MEDIUM"),
    options,
    correct: options[correctIndex].text,
    explanation: String(payload.e ?? ""),
    wrongLooksLike: String(payload.w ?? ""),
    sourceQuote: String(payload.q ?? ""),
    createdAt: payload.exp - TTL_MS,
  };
}

export type GenerateResult =
  | { ok: true; questions: GeneratedQuestion[] }
  | { ok: false; refused: true; reason: string }
  | { ok: false; refused: false; reason: string };

type RawQuestion = {
  stem?: unknown;
  options?: unknown;
  correctIndex?: unknown;
  why?: unknown;
  wrongLooksLike?: unknown;
  sourceQuote?: unknown;
  difficulty?: unknown;
};

const ARABIC_CHARS = /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF]/;

/** The exam is written in English, so no Arabic may reach a stem, option or key. */
export function englishOnly(raw: RawQuestion): boolean {
  const fields: unknown[] = [raw.stem, raw.why, raw.wrongLooksLike, raw.sourceQuote];
  if (Array.isArray(raw.options)) fields.push(...raw.options);
  return fields.every((field) => typeof field !== "string" || !ARABIC_CHARS.test(field));
}

function validQuestion(raw: RawQuestion): boolean {
  if (typeof raw.stem !== "string" || raw.stem.trim().length < 12) return false;
  if (!Array.isArray(raw.options) || raw.options.length !== 4) return false;
  if (!raw.options.every((option) => typeof option === "string" && option.trim().length > 0)) return false;
  const index = Number(raw.correctIndex);
  if (!Number.isInteger(index) || index < 0 || index > 3) return false;
  return englishOnly(raw);
}

function toQuestion(raw: RawQuestion, input: { subject: string; topic: string }): GeneratedQuestion {
  const options = (raw.options as string[]).map((text, index) => ({
    id: `opt-${index}`,
    text: text.trim().slice(0, 400),
    isCorrect: index === Number(raw.correctIndex),
    optionOrder: index,
  }));
  const difficulty = raw.difficulty === "EASY" || raw.difficulty === "HARD" ? raw.difficulty : "MEDIUM";
  return {
    id: "",
    text: (raw.stem as string).trim().slice(0, 600),
    subject: input.subject || "",
    topic: input.topic || "",
    difficulty,
    options,
    correct: options.find((option) => option.isCorrect)!.text,
    explanation: typeof raw.why === "string" ? raw.why.trim().slice(0, 900) : "",
    wrongLooksLike: typeof raw.wrongLooksLike === "string" ? raw.wrongLooksLike.trim().slice(0, 400) : "",
    sourceQuote: typeof raw.sourceQuote === "string" ? raw.sourceQuote.trim().slice(0, 500) : "",
    createdAt: Date.now(),
  };
}

export async function generateQuestions(input: {
  subject: string;
  topic: string;
  count: number;
  language: Language;
  material: string;
  userId: string;
}): Promise<GenerateResult> {
  if (!studyAiEnabled()) return { ok: false, refused: false, reason: "no-model" };

  const languageName = input.language === "ar" ? "Egyptian Arabic" : "English";
  const material = input.material.trim();
  const instruction = `You are a medical school examiner writing an oral exam for one student, from that student's own lecture material.

Rules, all mandatory:
- Write ${input.count} questions at university exam standard: the kind a professor asks to test whether the student understands the topic, not trivia or one-line recall of a definition. Favour mechanism, why-this-not-that, and short applied reasoning.
- The question text, the four options, the correct answer and the explanation are written in English. English only: not one Arabic word, not one Arabic letter, in a stem, an option or the answer key.
- Every question must be answerable from the MATERIAL below and from nothing else. Do not add facts from general knowledge.
- Each question carries "sourceQuote": the exact sentence or phrase copied from the MATERIAL that the question and its answer rest on. Copy it word for word; never paraphrase it, and never invent one.
- Exactly four options with exactly one correct answer. The wrong options must be plausible to a student who half-knows the topic.
- "why" explains why the correct option is right, in 1-2 sentences, using only the material.
- "wrongLooksLike" describes, in one sentence, the answer a student holding the common misconception would give.
- If the MATERIAL does not cover enough to build ${input.count} fair questions - it is too short, it is a list of headings, or it does not state the facts needed - do not invent: return a refusal instead, and say what is missing.
- The "reason" field of a refusal is written in ${languageName}.

MATERIAL
"""
${material.slice(0, 12000)}
"""

Return JSON only, with no other text:
{"questions":[{"stem":"","options":["","","",""],"correctIndex":0,"why":"","wrongLooksLike":"","sourceQuote":"","difficulty":"EASY|MEDIUM|HARD"}]}
or
{"refuse":true,"reason":""}`;

  const accepted: GeneratedQuestion[] = [];
  let lastReason = "unusable-response";

  // Two attempts at most. A question in the wrong script is dropped rather
  // than shown, and one retry asks for the rest.
  for (let attempt = 0; attempt < 2 && accepted.length < input.count; attempt += 1) {
    let parsed: { questions?: RawQuestion[]; refuse?: boolean; reason?: string };
    try {
      const result = await callGemini({
        surface: "oral-exam-questions",
        json: true,
        maxOutputTokens: 2400,
        instruction,
        material,
      });
      parsed = JSON.parse(result.text.replace(/^```json\s*|```$/g, "").trim()) as typeof parsed;
    } catch (error) {
      console.warn("Oral exam question generation failed; falling back to the question bank.", error instanceof Error ? error.message : "unknown error");
      lastReason = "generation-failed";
      continue;
    }

    if (parsed.refuse) {
      return {
        ok: false,
        refused: true,
        reason: typeof parsed.reason === "string" && parsed.reason.trim()
          ? parsed.reason.trim().slice(0, 300)
          : (input.language === "ar"
            ? "الموضوع مش واضح كفاية أكتب عليه أسئلة. اكتبي موضوع محدد زي: حاصرات بيتا، أو مدرات العروة."
            : "That topic is too vague to write grounded questions about. Name something specific, such as beta blockers or loop diuretics."),
      };
    }

    const raw = Array.isArray(parsed.questions) ? parsed.questions : [];
    const usable = raw.filter(validQuestion);
    if (usable.length < raw.length) {
      console.warn(`Oral exam: dropped ${raw.length - usable.length} question(s) that were malformed or not in English.`);
    }
    for (const item of usable.slice(0, input.count - accepted.length)) {
      accepted.push(toQuestion(item, input));
    }
    if (usable.length === 0) lastReason = raw.length > 0 ? "wrong-language" : "unusable-response";
  }

  if (accepted.length === 0) {
    if (lastReason === "wrong-language") {
      return {
        ok: false,
        refused: true,
        reason: input.language === "ar"
          ? "الممتحن كتب الأسئلة بلغة غلط، فمش هعرضها. جرّبي تاني."
          : "The examiner wrote the questions in the wrong language, so none are shown. Try again.",
      };
    }
    return { ok: false, refused: false, reason: lastReason };
  }

  return {
    ok: true,
    questions: accepted.map((question) => ({ ...question, id: sealQuestion(question, input.userId) })),
  };
}
