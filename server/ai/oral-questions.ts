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
 * material to ground Arabic questions on). The refusal reason and all feedback
 * come back in the student's language.
 *
 * Generated items live in memory with a short TTL rather than in the question
 * bank: they are for this viva, and they must not turn into unreviewed rows in
 * the bank a student is examined from later.
 */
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
const store = new Map<string, GeneratedQuestion>();

function purge() {
  const now = Date.now();
  for (const [id, item] of store) if (now - item.createdAt > TTL_MS) store.delete(id);
}

export function getGeneratedQuestion(id: string): GeneratedQuestion | undefined {
  purge();
  return store.get(id);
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

function validQuestion(raw: RawQuestion): boolean {
  if (typeof raw.stem !== "string" || raw.stem.trim().length < 12) return false;
  if (!Array.isArray(raw.options) || raw.options.length !== 4) return false;
  if (!raw.options.every((option) => typeof option === "string" && option.trim().length > 0)) return false;
  const index = Number(raw.correctIndex);
  return Number.isInteger(index) && index >= 0 && index <= 3;
}

export async function generateQuestions(input: {
  subject: string;
  topic: string;
  count: number;
  language: Language;
  material: string;
}): Promise<GenerateResult> {
  if (!studyAiEnabled()) return { ok: false, refused: false, reason: "no-model" };

  const languageName = input.language === "ar" ? "Egyptian Arabic" : "English";
  const material = input.material.trim();
  const instruction = `You are a medical school examiner writing an oral exam for one student, from that student's own lecture material.

Rules, all mandatory:
- Write ${input.count} questions at university exam standard: the kind a professor asks to test whether the student understands the topic, not trivia or one-line recall of a definition. Favour mechanism, why-this-not-that, and short applied reasoning.
- The question text, the four options, the correct answer and the explanation are written in English.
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

  try {
    const result = await callGemini({
      surface: "oral-exam-questions",
      json: true,
      maxOutputTokens: 2400,
      instruction,
      material,
    });

    const parsed = JSON.parse(result.text.replace(/^```json\s*|```$/g, "").trim()) as {
      questions?: RawQuestion[];
      refuse?: boolean;
      reason?: string;
    };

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

    const raw = Array.isArray(parsed.questions) ? parsed.questions.filter(validQuestion).slice(0, input.count) : [];
    if (raw.length === 0) return { ok: false, refused: false, reason: "unusable-response" };

    const questions: GeneratedQuestion[] = raw.map((item) => {
      const options = (item.options as string[]).map((text, index) => ({
        id: "",
        text: text.trim().slice(0, 400),
        isCorrect: index === Number(item.correctIndex),
        optionOrder: index,
      }));
      const id = `gen-${Math.random().toString(36).slice(2, 10)}${Date.now().toString(36).slice(-4)}`;
      const difficulty = item.difficulty === "EASY" || item.difficulty === "HARD" ? item.difficulty : "MEDIUM";
      const question: GeneratedQuestion = {
        id,
        text: (item.stem as string).trim().slice(0, 600),
        subject: input.subject || "Oral exam",
        topic: input.topic || "Oral exam",
        difficulty,
        options: options.map((option, index) => ({ ...option, id: `${id}-${index}` })),
        correct: options.find((option) => option.isCorrect)!.text,
        explanation: typeof item.why === "string" ? item.why.trim().slice(0, 900) : "",
        wrongLooksLike: typeof item.wrongLooksLike === "string" ? item.wrongLooksLike.trim().slice(0, 400) : "",
        sourceQuote: typeof item.sourceQuote === "string" ? item.sourceQuote.trim().slice(0, 500) : "",
        createdAt: Date.now(),
      };
      store.set(id, question);
      return question;
    });

    purge();
    return { ok: true, questions };
  } catch (error) {
    console.warn("Oral exam question generation failed; falling back to the question bank.", error instanceof Error ? error.message : "unknown error");
    return { ok: false, refused: false, reason: "generation-failed" };
  }
}
