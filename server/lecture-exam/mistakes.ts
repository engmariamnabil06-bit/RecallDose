/**
 * Wrong answers from a student's own lecture exams, read in the shape the
 * mistake pages use.
 *
 * A lecture question is not a bank question, and a Mistake row points at a bank
 * question, so these wrong answers could never become Mistake rows. Until this
 * module existed they reached nothing: a student could sit a lecture exam, get
 * half of it wrong, and see a mistake bank that counted none of it. They are
 * read from the sittings themselves instead of copied into another table, so
 * there is one record of each answer and nothing to keep in step.
 */
import { db } from "../db.js";

/** The subject every uploaded lecture is filed under. */
export const LECTURE_SUBJECT = "Uploaded material";

export type LectureMistake = {
  answerId: string;
  questionId: string;
  attemptId: string;
  lectureName: string;
  text: string;
  why: string | null;
  quote: string | null;
  selectedAnswer: string;
  correctAnswer: string;
  at: Date | null;
};

export type LectureSitting = {
  mistakes: LectureMistake[];
  /** Every question answered in a finished sitting, right or wrong. */
  answered: number;
  correct: number;
  /** Submitted papers, which are sittings like any other. */
  papers: number;
  /** Papers opened, submitted or not, so a count of completed sittings can never exceed it. */
  papersStarted: number;
};

const asDate = (value: unknown): Date | null => {
  if (!value) return null;
  if (value instanceof Date) return value;
  if (value && typeof value === "object" && "epochMilliseconds" in value) {
    const millis = Number((value as { epochMilliseconds: number }).epochMilliseconds);
    return Number.isNaN(millis) ? null : new Date(millis);
  }
  const parsed = new Date(String(value));
  return Number.isNaN(parsed.getTime()) ? null : parsed;
};

const optionsOf = (question: any): string[] => (Array.isArray(question?.options) ? (question.options as string[]) : []);

/**
 * One student's finished lecture sittings. Only finished sittings count: a
 * paper still open has no mark, and its answers can still change.
 */
export async function lectureExamSittings(userId: string): Promise<LectureSitting> {
  const attempts = (await db.orm.public.LectureExamAttempt.where({ userId }).all()) as any[];
  const finished = attempts.filter((attempt) => String(attempt?.status ?? "") === "FINISHED");
  const empty: LectureSitting = { mistakes: [], answered: 0, correct: 0, papers: 0, papersStarted: attempts.length };
  if (!finished.length) return empty;

  const lectureNames = new Map<string, string>();
  for (const attempt of finished) {
    const setId = String(attempt.setId ?? "");
    if (!setId || lectureNames.has(setId)) continue;
    const set = (await db.orm.public.LectureExamSet.where({ id: setId }).first()) as any;
    lectureNames.set(setId, String(set?.lectureName ?? ""));
  }

  const result: LectureSitting = { mistakes: [], answered: 0, correct: 0, papers: finished.length, papersStarted: attempts.length };
  for (const attempt of finished) {
    const rows = (await db.orm.public.LectureExamAnswer.where({ attemptId: attempt.id }).all()) as any[];
    for (const row of rows) {
      // A row exists for every question from the moment the sitting starts, so
      // a null choice is an unanswered question, not a wrong one.
      if (row.selectedIndex === null || row.selectedIndex === undefined) continue;
      const isCorrect = row.isCorrect === true;
      result.answered += 1;
      if (isCorrect) result.correct += 1;
      if (row.isCorrect !== false) continue;
      const question = (await db.orm.public.LectureExamQuestion.where({ id: row.questionId }).first()) as any;
      if (!question) continue;
      const options = optionsOf(question);
      result.mistakes.push({
        answerId: String(row.id),
        questionId: String(question.id),
        attemptId: String(attempt.id),
        lectureName: lectureNames.get(String(attempt.setId ?? "")) ?? "",
        text: String(question.stem ?? ""),
        why: question.why ? String(question.why) : null,
        quote: question.quote ? String(question.quote) : null,
        selectedAnswer: options[Number(row.selectedIndex)] ?? "",
        correctAnswer: options[Number(question.correctIndex)] ?? "",
        at: asDate(row.answeredAt) ?? asDate(attempt.finishedAt),
      });
    }
  }
  return result;
}
