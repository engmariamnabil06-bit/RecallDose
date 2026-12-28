import crypto from "node:crypto";
import { Temporal } from "@js-temporal/polyfill";
import { db } from "../db.js";
import { generateQuestionsFromNotes, parseGeneratedSet, questionSetProblem } from "./study-ai.js";

/**
 * Tutor quiz, one question at a time.
 *
 * The answers never leave the server until the student picks. The start call
 * returns a quiz id and the stems and options only; the correct option and the
 * explanation are held in a short-lived server-side record keyed by that id and
 * bound to the student who started it. Signing a readable payload would have
 * protected integrity and not confidentiality, which is the wrong guarantee
 * here: anyone opening the network tab would have read the answer key.
 */

const TTL_MS = 30 * 60 * 1000;

type StoredAnswer = {
  correct: number;
  explanation: string;
  source?: string;
};

/** Drop quizzes that are past their expiry; cheap and only runs on start. */
async function prune() {
  const now = Temporal.Now.instant();
  const rows: any[] = await db.orm.public.QuizAttempt.all();
  for (const row of rows) {
    const expires = row?.expiresAt as any;
    if (!expires) continue;
    if (Temporal.Instant.compare(expires, now) < 0) {
      await db.orm.public.QuizAttempt.where({ id: String(row.id) }).delete();
    }
  }
}

export type QuizItem = {
  index: number;
  stem: string;
  options: string[];
};

export async function startQuiz(
  userId: string,
  material: string,
  count: number
): Promise<{ quizId: string; items: QuizItem[] }> {
  const result = await generateQuestionsFromNotes(material, count);
  const set = parseGeneratedSet(result.text);
  if (!set || questionSetProblem(set)) {
    throw new Error("The questions came back unusable. Try again, or add a little more of the lecture.");
  }

  const questions = (set.questions ?? []).slice(0, count);

  const answers: StoredAnswer[] = questions.map((question) => ({
    correct: Number(question.correctIndex ?? 0),
    explanation: String(question.explanation ?? ""),
    source: question.source ? String(question.source) : undefined,
  }));

  await prune();

  const quizId = crypto.randomUUID();

  await db.orm.public.QuizAttempt.create({
    id: quizId,
    userId,
    answers: JSON.stringify(answers),
    expiresAt: Temporal.Instant.fromEpochMilliseconds(Date.now() + TTL_MS),
  });

  return {
    quizId,
    items: questions.map((question, index) => ({
      index,
      stem: String(question.stem ?? ""),
      options: (question.options ?? []).map((option) => String(option)),
    })),
  };
}

export type GradeResult =
  | { ok: true; correct: boolean; correctIndex: number; explanation: string; source: string | null }
  | { ok: false; reason: "expired" | "forbidden" };

/** Release one answer, only to the student who started that quiz. */
export async function gradeAnswer(
  userId: string,
  quizId: string,
  index: number,
  chosen: number
): Promise<GradeResult> {
  const row: any = await db.orm.public.QuizAttempt
    .where({ id: String(quizId ?? "") })
    .first();

  if (!row) return { ok: false, reason: "expired" };
  if (String(row.userId) !== userId) return { ok: false, reason: "forbidden" };

  const expires = row.expiresAt as any;
  if (!expires || Temporal.Instant.compare(expires, Temporal.Now.instant()) < 0) {
    await db.orm.public.QuizAttempt.where({ id: String(row.id) }).delete();
    return { ok: false, reason: "expired" };
  }

  let answers: StoredAnswer[] = [];
  try {
    answers = JSON.parse(String(row.answers ?? "[]")) as StoredAnswer[];
  } catch {
    return { ok: false, reason: "expired" };
  }

  const answer = answers[Number(index)];
  if (!answer) return { ok: false, reason: "expired" };

  return {
    ok: true,
    correct: Number(chosen) === answer.correct,
    correctIndex: answer.correct,
    explanation: answer.explanation,
    source: answer.source ?? null,
  };
}

/** Test hook: write a quiz row without calling a model. */
export async function seedQuizForTests(userId: string, answers: StoredAnswer[]): Promise<string> {
  const quizId = crypto.randomUUID();
  await db.orm.public.QuizAttempt.create({
    id: quizId,
    userId,
    answers: JSON.stringify(answers),
    expiresAt: Temporal.Instant.fromEpochMilliseconds(Date.now() + TTL_MS),
  });
  return quizId;
}

export async function resetQuizzesForTests() {
  const rows: any[] = await db.orm.public.QuizAttempt.all();
  for (const row of rows) {
    await db.orm.public.QuizAttempt.where({ id: String(row.id) }).delete();
  }
}
