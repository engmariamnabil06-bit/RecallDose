import crypto from "node:crypto";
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

type StoredQuiz = {
  userId: string;
  createdAt: number;
  answers: StoredAnswer[];
};

const store = new Map<string, StoredQuiz>();

function prune() {
  const now = Date.now();
  for (const [id, quiz] of store) {
    if (now - quiz.createdAt > TTL_MS) store.delete(id);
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

  prune();

  const quizId = crypto.randomUUID();
  store.set(quizId, { userId, createdAt: Date.now(), answers });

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
export function gradeAnswer(
  userId: string,
  quizId: string,
  index: number,
  chosen: number
): GradeResult {
  prune();

  const quiz = store.get(String(quizId ?? ""));
  if (!quiz) return { ok: false, reason: "expired" };
  if (quiz.userId !== userId) return { ok: false, reason: "forbidden" };

  const answer = quiz.answers[Number(index)];
  if (!answer) return { ok: false, reason: "expired" };

  return {
    ok: true,
    correct: Number(chosen) === answer.correct,
    correctIndex: answer.correct,
    explanation: answer.explanation,
    source: answer.source ?? null,
  };
}

/** Test hooks: seed a quiz without calling a model, and clear the store. */
export function seedQuizForTests(userId: string, answers: StoredAnswer[]): string {
  const quizId = crypto.randomUUID();
  store.set(quizId, { userId, createdAt: Date.now(), answers });
  return quizId;
}

export function resetQuizzesForTests() {
  store.clear();
}
