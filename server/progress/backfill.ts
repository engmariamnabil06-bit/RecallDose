/**
 * Rebuilding the progress rows that were never written.
 *
 * Answers to questions with no subject used to be dropped before they reached
 * Progress, so a student could carry a pile of mistakes and a zero answer
 * count. Every answer is still in the Answer table, so the missing rows can be
 * worked out from what already exists.
 *
 * The planning is kept separate from the database so it can be exercised on a
 * fixture: this module holds no client, no connection and no writes.
 */

/** The bucket an answer lands in when its question carries no subject. */
export const GENERAL_SUBJECT = "General";

export type AnswerInput = {
  id: string;
  questionId: string;
  recallSessionId: string | null;
  attemptId: string | null;
  isCorrect: boolean | null;
  answeredAt: Date;
};

export type QuestionInput = {
  id: string;
  subject: string | null;
  topic: string | null;
};

export type ProgressInput = {
  id: string;
  userId: string;
  subject: string;
  topic: string | null;
  questionsSeen: number;
  questionsSolved: number;
  correctAnswers: number;
  wrongAnswers: number;
};

export type BackfillInput = {
  answers: AnswerInput[];
  questions: QuestionInput[];
  /** RecallSession id to the student who owns it. */
  recallSessionUser: Map<string, string>;
  /** ExamAttempt id to the student who owns it. */
  attemptUser: Map<string, string>;
  progress: ProgressInput[];
};

export type PlannedRow = {
  userId: string;
  subject: string;
  topic: string | null;
  questionsSeen: number;
  questionsSolved: number;
  correctAnswers: number;
  wrongAnswers: number;
  accuracy: number;
  lastActivityAt: Date;
  answerCount: number;
};

export type Mismatch = {
  userId: string;
  subject: string;
  topic: string | null;
  stored: { questionsSolved: number; correctAnswers: number; wrongAnswers: number };
  derived: { questionsSolved: number; correctAnswers: number; wrongAnswers: number };
};

export type BackfillPlan = {
  create: PlannedRow[];
  mismatched: Mismatch[];
  skipped: { ungraded: number; noQuestion: number; noOwner: number };
  attributedAnswers: number;
};

const keyOf = (userId: string, subject: string, topic: string | null) =>
  `${userId}\u0000${subject}\u0000${topic === null ? "\u0001" : topic}`;

/** A subject that is missing or blank is filed under the General bucket. */
export const bucketSubject = (subject: string | null): string =>
  subject && subject.trim() ? subject : GENERAL_SUBJECT;

export function planBackfill(input: BackfillInput): BackfillPlan {
  const questions = new Map(input.questions.map((question) => [question.id, question]));
  const existing = new Map(input.progress.map((row) => [keyOf(row.userId, row.subject, row.topic), row]));

  const grouped = new Map<string, PlannedRow>();
  const skipped = { ungraded: 0, noQuestion: 0, noOwner: 0 };
  let attributedAnswers = 0;

  for (const answer of input.answers) {
    if (answer.isCorrect === null || answer.isCorrect === undefined) {
      skipped.ungraded += 1;
      continue;
    }
    const question = questions.get(answer.questionId);
    if (!question) {
      skipped.noQuestion += 1;
      continue;
    }
    const userId =
      (answer.recallSessionId ? input.recallSessionUser.get(answer.recallSessionId) : undefined) ??
      (answer.attemptId ? input.attemptUser.get(answer.attemptId) : undefined);
    if (!userId) {
      skipped.noOwner += 1;
      continue;
    }

    const subject = bucketSubject(question.subject);
    const topic = question.topic ?? null;
    const key = keyOf(userId, subject, topic);

    const row =
      grouped.get(key) ??
      {
        userId,
        subject,
        topic,
        questionsSeen: 0,
        questionsSolved: 0,
        correctAnswers: 0,
        wrongAnswers: 0,
        accuracy: 0,
        lastActivityAt: answer.answeredAt,
        answerCount: 0,
      };

    row.questionsSeen += 1;
    row.questionsSolved += 1;
    row.answerCount += 1;
    if (answer.isCorrect) row.correctAnswers += 1;
    else row.wrongAnswers += 1;
    if (answer.answeredAt > row.lastActivityAt) row.lastActivityAt = answer.answeredAt;

    grouped.set(key, row);
    attributedAnswers += 1;
  }

  const create: PlannedRow[] = [];
  const mismatched: Mismatch[] = [];

  for (const [key, row] of grouped) {
    row.accuracy =
      row.questionsSolved > 0 ? Math.round((row.correctAnswers / row.questionsSolved) * 100) : 0;

    const stored = existing.get(key);
    if (!stored) {
      create.push(row);
      continue;
    }
    // A row that is already there is never overwritten: the live app owns it
    // from the moment it exists. A disagreement is reported, not repaired.
    if (
      stored.questionsSolved !== row.questionsSolved ||
      stored.correctAnswers !== row.correctAnswers ||
      stored.wrongAnswers !== row.wrongAnswers
    ) {
      mismatched.push({
        userId: row.userId,
        subject: row.subject,
        topic: row.topic,
        stored: {
          questionsSolved: stored.questionsSolved,
          correctAnswers: stored.correctAnswers,
          wrongAnswers: stored.wrongAnswers,
        },
        derived: {
          questionsSolved: row.questionsSolved,
          correctAnswers: row.correctAnswers,
          wrongAnswers: row.wrongAnswers,
        },
      });
    }
  }

  create.sort((a, b) =>
    a.userId === b.userId
      ? a.subject.localeCompare(b.subject) || String(a.topic).localeCompare(String(b.topic))
      : a.userId.localeCompare(b.userId)
  );
  mismatched.sort((a, b) => a.userId.localeCompare(b.userId) || a.subject.localeCompare(b.subject));

  return { create, mismatched, skipped, attributedAnswers };
}

export type UserTotals = {
  before: { rows: number; solved: number };
  after: { rows: number; solved: number };
};

/** What a student's totals read before and after the planned rows land. */
export function totalsByUser(progress: ProgressInput[], create: PlannedRow[]): Map<string, UserTotals> {
  const totals = new Map<string, UserTotals>();
  const ensure = (userId: string): UserTotals => {
    const entry = totals.get(userId) ?? { before: { rows: 0, solved: 0 }, after: { rows: 0, solved: 0 } };
    totals.set(userId, entry);
    return entry;
  };

  for (const row of progress) {
    const entry = ensure(row.userId);
    entry.before.rows += 1;
    entry.before.solved += row.questionsSolved;
    entry.after.rows += 1;
    entry.after.solved += row.questionsSolved;
  }

  for (const row of create) {
    const entry = ensure(row.userId);
    entry.after.rows += 1;
    entry.after.solved += row.questionsSolved;
  }

  return totals;
}
