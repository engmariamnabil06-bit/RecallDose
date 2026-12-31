import { db } from "../db.js";

/**
 * The weakness breakdown for one finished exam. Everything is read from the
 * student's own attempt: the answer rows and the question tags (subject and
 * topic). The kinds of mistake are derived from those rows, so no mistake
 * history has to be backfilled:
 * - WRONG_ANSWER: a multiple-choice answer that was not the correct option.
 * - SKIPPED: a question left with no answer at all.
 * - MISSED_POINTS: a written answer that was marked and lost marking points.
 * A written answer that is not marked yet is counted as unmarked, not as wrong.
 */

/** Below this many judged answers the breakdown says it is too early to judge. */
export const MIN_JUDGED_FOR_READING = 5;
/** A topic is shown as weak under this percentage, judged within this one exam. */
export const WEAK_TOPIC_ACCURACY = 60;

export type MistakeKind = "WRONG_ANSWER" | "SKIPPED" | "MISSED_POINTS";

export type AnswerRow = {
  questionId: string;
  selectedOptionId?: string | null;
  textAnswer?: string | null;
  isCorrect?: boolean | null;
  score?: number | null;
  maxScore?: number | null;
  missedPoints?: string[] | null;
  gradingState?: string | null;
};

export type QuestionTags = { id: string; subject?: string | null; topic?: string | null };

export type Judgement =
  | { outcome: "correct"; subject: string | null; topic: string | null; questionId: string }
  | { outcome: "mistake"; kind: MistakeKind; missed: number; subject: string | null; topic: string | null; questionId: string }
  | { outcome: "unmarked"; subject: string | null; topic: string | null; questionId: string };

function clean(value: string | null | undefined): string | null {
  const text = (value ?? "").trim();
  return text ? text : null;
}

export function judgeAnswer(answer: AnswerRow, question: QuestionTags | undefined): Judgement {
  const subject = clean(question?.subject);
  const topic = clean(question?.topic);
  const base = { subject, topic, questionId: answer.questionId };
  const chose = Boolean(answer.selectedOptionId);
  const wrote = typeof answer.textAnswer === "string" && answer.textAnswer.trim() !== "";

  if (!chose && !wrote) return { outcome: "mistake", kind: "SKIPPED", missed: 0, ...base };

  if (chose) {
    if (answer.isCorrect === true) return { outcome: "correct", ...base };
    if (answer.isCorrect === false) return { outcome: "mistake", kind: "WRONG_ANSWER", missed: 0, ...base };
    return { outcome: "unmarked", ...base };
  }

  // A written answer counts only once it has a final mark.
  const marked = answer.gradingState === "GRADED" && typeof answer.score === "number"
    && typeof answer.maxScore === "number" && answer.maxScore > 0;
  if (!marked) return { outcome: "unmarked", ...base };
  if ((answer.score as number) >= (answer.maxScore as number)) return { outcome: "correct", ...base };
  const listed = Array.isArray(answer.missedPoints) ? answer.missedPoints.length : 0;
  const missed = listed > 0 ? listed : (answer.maxScore as number) - (answer.score as number);
  return { outcome: "mistake", kind: "MISSED_POINTS", missed: Math.max(1, missed), ...base };
}

export type TopicReading = {
  subject: string;
  topic: string;
  judged: number;
  correct: number;
  wrongAnswer: number;
  skipped: number;
  missedPartial: number;
  missedPoints: number;
  accuracy: number;
  weak: boolean;
};

export type AttemptAnalysis = {
  totals: {
    questions: number;
    judged: number;
    correct: number;
    wrongAnswer: number;
    skipped: number;
    missedPartial: number;
    missedPoints: number;
    unmarked: number;
  };
  kinds: Record<MistakeKind, number>;
  topics: TopicReading[];
  weakTopics: TopicReading[];
  tooEarly: boolean;
};

const UNSORTED = "Not tagged";

/** Builds the breakdown from judged answers. Pure, so it can be tested without a database. */
export function analyseJudgements(judgements: Judgement[]): AttemptAnalysis {
  const totals = { questions: judgements.length, judged: 0, correct: 0, wrongAnswer: 0, skipped: 0, missedPartial: 0, missedPoints: 0, unmarked: 0 };
  const kinds: Record<MistakeKind, number> = { WRONG_ANSWER: 0, SKIPPED: 0, MISSED_POINTS: 0 };
  const byTopic = new Map<string, TopicReading>();

  for (const item of judgements) {
    if (item.outcome === "unmarked") { totals.unmarked += 1; continue; }
    const subject = item.subject ?? UNSORTED;
    const topic = item.topic ?? UNSORTED;
    const key = `${subject}\u0000${topic}`;
    const reading = byTopic.get(key) ?? {
      subject, topic, judged: 0, correct: 0, wrongAnswer: 0, skipped: 0, missedPartial: 0, missedPoints: 0, accuracy: 0, weak: false,
    };
    reading.judged += 1;
    totals.judged += 1;
    if (item.outcome === "correct") {
      reading.correct += 1;
      totals.correct += 1;
    } else {
      kinds[item.kind] += 1;
      if (item.kind === "WRONG_ANSWER") { reading.wrongAnswer += 1; totals.wrongAnswer += 1; }
      if (item.kind === "SKIPPED") { reading.skipped += 1; totals.skipped += 1; }
      if (item.kind === "MISSED_POINTS") {
        reading.missedPartial += 1; totals.missedPartial += 1;
        reading.missedPoints += item.missed; totals.missedPoints += item.missed;
      }
    }
    byTopic.set(key, reading);
  }

  const topics = Array.from(byTopic.values()).map((reading) => {
    const accuracy = reading.judged ? Math.round((reading.correct / reading.judged) * 100) : 0;
    return { ...reading, accuracy, weak: accuracy < WEAK_TOPIC_ACCURACY };
  });
  topics.sort((a, b) => a.accuracy - b.accuracy || b.judged - a.judged || a.topic.localeCompare(b.topic));
  return {
    totals,
    kinds,
    topics,
    weakTopics: topics.filter((topic) => topic.weak),
    tooEarly: totals.judged < MIN_JUDGED_FOR_READING,
  };
}


/** The breakdown for one attempt of this student, or null when it is not theirs. */
export async function attemptAnalysis(userId: string, attemptId: string): Promise<AttemptAnalysis | null> {
  const attempt = await db.orm.public.ExamAttempt.where({ id: attemptId, userId }).first();
  if (!attempt) return null;
  const { rows, questions } = await attemptRows(attemptId);
  const judgements = rows.map((row) => judgeAnswer(row, questions.get(row.questionId)));
  return analyseJudgements(judgements);
}

/** Answer rows and their questions for one attempt, read in batches. */
export async function attemptRows(attemptId: string) {
  const rows = (await db.orm.public.Answer.where({ attemptId }).all()) as AnswerRow[];
  const ids = Array.from(new Set(rows.map((row) => row.questionId)));
  const questions = new Map<string, QuestionTags>();
  for (let index = 0; index < ids.length; index += 500) {
    const batch = ids.slice(index, index + 500);
    const found = (await db.orm.public.Question
      .where((question) => question.id.in(batch))
      .all()) as QuestionTags[];
    for (const question of found) questions.set(question.id, question);
  }
  return { rows, questions };
}
