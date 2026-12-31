import { randomUUID } from "node:crypto";
import { db } from "../db.js";
import { generateQuestionsFromNotes, parseGeneratedSet, questionSetProblem } from "../ai/study-ai.js";
import { consumeAiUse, refundAiUse } from "../plans/entitlements.js";
import { attemptRows, type AttemptAnalysis, type TopicReading } from "./attempt.js";

/**
 * Targeted practice from one exam's weak topics. Approved bank questions come
 * first (unseen by this student before), then the AI fills whatever gap is left.
 * Items are stored per student as practice items; AI items never become bank
 * questions, so nothing generated is shown as approved content.
 */

export const PRACTICE_MIN = 3;
export const PRACTICE_MAX = 10;
export const PRACTICE_DEFAULT = 5;

export type Candidate = {
  questionId: string;
  subject: string | null;
  topic: string | null;
  stem: string;
  options: string[];
  correctIndex: number;
  explanation: string | null;
};

export type PracticeItemOut = {
  stem: string;
  options: string[];
  correctIndex: number;
  explanation: string | null;
  subject: string | null;
  topic: string | null;
  origin: "BANK" | "AI";
  questionId: string | null;
};

export function clampCount(value: unknown): number {
  const number = Number(value);
  if (!Number.isFinite(number)) return PRACTICE_DEFAULT;
  return Math.min(PRACTICE_MAX, Math.max(PRACTICE_MIN, Math.round(number)));
}

const keyOf = (subject: string | null, topic: string | null) => `${subject ?? ""}\u0000${topic ?? ""}`;

/**
 * Round-robin across the weak topics (weakest first), taking unseen questions
 * before seen ones inside each topic. Pure, so it can be tested directly.
 */
export function pickBank(
  candidates: Candidate[],
  weakTopics: Pick<TopicReading, "subject" | "topic">[],
  seen: Set<string>,
  count: number,
): Candidate[] {
  const order = weakTopics.map((topic) => keyOf(topic.subject, topic.topic));
  const queues = new Map<string, Candidate[]>();
  for (const key of order) queues.set(key, []);
  for (const candidate of candidates) {
    const queue = queues.get(keyOf(candidate.subject, candidate.topic));
    if (queue) queue.push(candidate);
  }
  for (const queue of queues.values()) {
    queue.sort((a, b) => Number(seen.has(a.questionId)) - Number(seen.has(b.questionId)));
  }
  const picked: Candidate[] = [];
  const used = new Set<string>();
  let progressed = true;
  while (picked.length < count && progressed) {
    progressed = false;
    for (const key of order) {
      const queue = queues.get(key) ?? [];
      while (queue.length && used.has(queue[0].questionId)) queue.shift();
      const next = queue.shift();
      if (!next) continue;
      used.add(next.questionId);
      picked.push(next);
      progressed = true;
      if (picked.length >= count) break;
    }
  }
  return picked;
}

/** Keeps only AI questions that pass the same checks the rest of the app uses. */
export function validAiQuestions(text: string): PracticeItemOut[] {
  const parsed = parseGeneratedSet(text);
  const list = parsed?.questions ?? [];
  const out: PracticeItemOut[] = [];
  for (const raw of list) {
    if (!raw || typeof raw.stem !== "string" || !Array.isArray(raw.options)) continue;
    const single = { questions: [raw] } as Parameters<typeof questionSetProblem>[0];
    if (questionSetProblem(single)) continue;
    out.push({
      stem: raw.stem.trim(),
      options: raw.options.map((option) => String(option).trim()),
      correctIndex: raw.correctIndex as number,
      explanation: typeof raw.explanation === "string" ? raw.explanation.trim() : null,
      subject: null,
      topic: null,
      origin: "AI",
      questionId: null,
    });
  }
  return out;
}

export type PracticeResult =
  | { ok: true; setId: string; items: PracticeItemOut[]; aiShort: boolean }
  | { ok: false; reason: "not_found" | "no_weak_topics" | "unavailable" };

const MAX_PRACTICE_REQUESTS = Number(process.env.PRACTICE_RATE_LIMIT || 5);
const practiceWindows = new Map<string, number[]>();

export function practiceAllowed(userId: string): boolean {
  const now = Date.now();
  const active = (practiceWindows.get(userId) ?? []).filter((stamp) => now - stamp < 60_000);
  if (active.length >= MAX_PRACTICE_REQUESTS) { practiceWindows.set(userId, active); return false; }
  active.push(now);
  practiceWindows.set(userId, active);
  return true;
}

export async function buildPractice(
  userId: string,
  attemptId: string,
  analysis: AttemptAnalysis,
  count: number,
): Promise<PracticeResult> {
  const weakTopics = analysis.weakTopics;
  if (weakTopics.length === 0) return { ok: false, reason: "no_weak_topics" };

  // Bank questions for the weak topics, approved and active only.
  const bank: Candidate[] = [];
  for (const topic of weakTopics) {
    const rows = (await db.orm.public.Question
      .where({ subject: topic.subject, topic: topic.topic, isActive: true, reviewStatus: "APPROVED" })
      .all()) as Array<{ id: string; type: string; text: string; explanation?: string | null; subject?: string | null; topic?: string | null }>;
    const eligible = rows.filter((row) => row.type === "SINGLE_CHOICE" || row.type === "TRUE_FALSE");
    if (eligible.length === 0) continue;
    const ids = eligible.map((row) => row.id);
    const options = (await db.orm.public.QuestionOption
      .where((option) => option.questionId.in(ids))
      .all()) as Array<{ questionId: string; text: string; isCorrect: boolean; optionOrder: number }>;
    for (const row of eligible) {
      const own = options.filter((option) => option.questionId === row.id).sort((a, b) => a.optionOrder - b.optionOrder);
      const correct = own.filter((option) => option.isCorrect);
      if (own.length < 2 || correct.length !== 1) continue;
      bank.push({
        questionId: row.id,
        subject: row.subject ?? topic.subject,
        topic: row.topic ?? topic.topic,
        stem: row.text,
        options: own.map((option) => option.text),
        correctIndex: own.findIndex((option) => option.isCorrect),
        explanation: row.explanation ?? null,
      });
    }
  }

  // Questions this student has already answered, so unseen ones go first.
  const attempts = (await db.orm.public.ExamAttempt.where({ userId }).all()) as Array<{ id: string }>;
  const attemptIds = attempts.map((attempt) => attempt.id);
  const seen = new Set<string>();
  for (let index = 0; index < attemptIds.length; index += 500) {
    const batch = attemptIds.slice(index, index + 500);
    const answers = (await db.orm.public.Answer
      .where((answer) => answer.attemptId.in(batch))
      .all()) as Array<{ questionId: string }>;
    for (const answer of answers) seen.add(answer.questionId);
  }

  const items: PracticeItemOut[] = pickBank(bank, weakTopics, seen, count).map((candidate) => ({
    stem: candidate.stem,
    options: candidate.options,
    correctIndex: candidate.correctIndex,
    explanation: candidate.explanation,
    subject: candidate.subject,
    topic: candidate.topic,
    origin: "BANK",
    questionId: candidate.questionId,
  }));

  let aiShort = false;
  const missing = count - items.length;
  if (missing > 0) {
    const weakKeys = new Set(weakTopics.map((topic) => keyOf(topic.subject, topic.topic)));
    const { questions } = await attemptRows(attemptId);
    const material = Array.from(questions.values())
      .filter((question) => weakKeys.has(keyOf(question.subject ?? null, question.topic ?? null)))
      .map((question) => `${question.subject ?? ""} > ${question.topic ?? ""}`)
      .filter((line, index, all) => all.indexOf(line) === index);
    const bankText = bank.slice(0, 40).map((candidate) =>
      `Topic: ${candidate.subject ?? ""} > ${candidate.topic ?? ""}\nQuestion: ${candidate.stem}\nCorrect: ${candidate.options[candidate.correctIndex]}\nExplanation: ${candidate.explanation ?? ""}`,
    ).join("\n\n");
    const notes = [`Weak topics:\n${material.join("\n")}`, bankText].filter(Boolean).join("\n\n").slice(0, 8000);

    const gate = await consumeAiUse(userId);
    if (!gate.allowed) {
      aiShort = true;
    } else {
      try {
        const result = await generateQuestionsFromNotes(notes, missing);
        const generated = validAiQuestions(result.text).slice(0, missing);
        if (generated.length === 0) {
          await refundAiUse(userId);
          aiShort = true;
        } else {
          items.push(...generated);
          aiShort = items.length < count;
        }
      } catch (error) {
        console.error("Practice AI error:", error instanceof Error ? error.message.slice(0, 200) : "unknown");
        await refundAiUse(userId);
        if (items.length === 0) return { ok: false, reason: "unavailable" };
        aiShort = true;
      }
    }
  }

  if (items.length === 0) return { ok: false, reason: "unavailable" };

  const setId = randomUUID();
  await Promise.all(items.map((item) => db.orm.public.PracticeItem.create({
    userId,
    setId,
    attemptId,
    questionId: item.questionId,
    origin: item.origin,
    subject: item.subject,
    topic: item.topic,
    stem: item.stem,
    optionsJson: JSON.stringify(item.options),
    correctIndex: item.correctIndex,
    explanation: item.explanation,
  })));
  return { ok: true, setId, items, aiShort };
}

