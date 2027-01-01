/**
 * What a student actually gets wrong, read from what the database already
 * holds: one Progress row per subject/topic with its correct and wrong counts,
 * and one Mistake row per wrong answer with the date it was recorded.
 *
 * Two honesty rules shape this file:
 *
 * 1. Nothing here is invented. A topic with two recorded answers is reported as
 *    too early to judge, not as a weakness.
 * 2. What is not recorded is said out loud in `gaps`, so a student knows why a
 *    number is missing instead of reading a zero as "nothing wrong".
 *
 * The trend compares mistakes recorded in the last seven days with the seven
 * before, because Mistake keeps its createdAt. Per-answer history does not
 * exist beyond that (Progress keeps only each topic's latest activity), so
 * there is no week-by-week accuracy curve to draw yet.
 */
import { db } from "../db.js";
import { MISTAKE_COLUMNS, QUESTION_COLUMNS } from "../db-columns.js";

export type TopicRead = {
  subject: string;
  topic: string;
  answered: number;
  wrong: number;
  accuracy: number | null;
  openMistakes: number;
  mistakesLast7: number;
  mistakesPrior7: number;
  trend: "improving" | "slipping" | "steady" | "too early";
  oldestOpenMistakeDays: number | null;
};

export type NextUp = { subject: string; topic: string; why: string; score: number };

export type WeaknessReport = {
  generatedAt: string;
  totals: { answered: number; wrong: number; accuracy: number | null; openMistakes: number; topicsSeen: number };
  subjects: Array<{ subject: string; answered: number; wrong: number; accuracy: number | null; openMistakes: number }>;
  topics: TopicRead[];
  nextUp: NextUp[];
  summary: string[];
  gaps: string[];
};

const DAY = 24 * 60 * 60 * 1000;
const MIN_ANSWERS_TO_JUDGE = 5;
const key = (subject: string, topic: string) => subject + "||" + topic;

const asDate = (value: unknown): Date | null => {
  if (value instanceof Date) return value;
  // The ORM hands timestamptz columns back as Temporal.Instant, not Date.
  if (value && typeof value === "object" && "epochMilliseconds" in value) {
    const millis = Number((value as { epochMilliseconds: number }).epochMilliseconds);
    return Number.isNaN(millis) ? null : new Date(millis);
  }
  if (typeof value === "string" || typeof value === "number") {
    const parsed = new Date(value);
    return Number.isNaN(parsed.getTime()) ? null : parsed;
  }
  return null;
};

const pct = (correct: number, total: number): number | null =>
  total === 0 ? null : Math.round((correct / total) * 100);

export async function weaknessReport(userId: string, now = new Date()): Promise<WeaknessReport> {
  const [progressRows, mistakeRows] = await Promise.all([
    db.orm.public.Progress.where({ userId }).all(),
    db.orm.public.Mistake.select(...MISTAKE_COLUMNS).where({ userId }).all(),
  ]);

  const questionIds = [...new Set(mistakeRows.map((row) => row.questionId))];
  const questions = new Map<string, { subject: string | null; topic: string | null }>();
  for (const questionId of questionIds) {
    const question = await db.orm.public.Question.select(...QUESTION_COLUMNS).where({ id: questionId }).first();
    if (question) questions.set(questionId, { subject: question.subject ?? null, topic: question.topic ?? null });
  }

  const topics = new Map<string, TopicRead>();
  const ensure = (subject: string, topic: string): TopicRead => {
    const id = key(subject, topic);
    const existing = topics.get(id);
    if (existing) return existing;
    const fresh: TopicRead = {
      subject, topic, answered: 0, wrong: 0, accuracy: null,
      openMistakes: 0, mistakesLast7: 0, mistakesPrior7: 0,
      trend: "too early", oldestOpenMistakeDays: null,
    };
    topics.set(id, fresh);
    return fresh;
  };

  for (const row of progressRows) {
    const subject = (row.subject ?? "").trim();
    const topic = (row.topic ?? "").trim();
    if (!subject && !topic) continue;
    const read = ensure(subject || "General", topic || "General");
    read.answered += (row.correctAnswers ?? 0) + (row.wrongAnswers ?? 0);
    read.wrong += row.wrongAnswers ?? 0;
    read.accuracy = pct(read.answered - read.wrong, read.answered);
  }

  for (const mistake of mistakeRows) {
    const question = questions.get(mistake.questionId);
    const subject = (question?.subject ?? "").trim() || "General";
    const topic = (question?.topic ?? "").trim() || "General";
    const read = ensure(subject, topic);
    const created = asDate(mistake.createdAt);
    const ageDays = created ? Math.floor((now.getTime() - created.getTime()) / DAY) : null;
    if (!mistake.resolved) {
      read.openMistakes += 1;
      if (ageDays !== null && (read.oldestOpenMistakeDays === null || ageDays > read.oldestOpenMistakeDays)) {
        read.oldestOpenMistakeDays = ageDays;
      }
    }
    if (ageDays !== null && ageDays < 7) read.mistakesLast7 += 1;
    else if (ageDays !== null && ageDays < 14) read.mistakesPrior7 += 1;
  }

  for (const read of topics.values()) {
    if (read.answered < MIN_ANSWERS_TO_JUDGE) {
      read.trend = "too early";
      continue;
    }
    // One fresh mistake in an otherwise strong topic is noise, not a trend.
    if (read.mistakesLast7 < read.mistakesPrior7) read.trend = "improving";
    else if (read.mistakesLast7 > read.mistakesPrior7 && read.mistakesLast7 >= 2) read.trend = "slipping";
    else read.trend = "steady";
  }

  const list = [...topics.values()].sort((a, b) => (a.accuracy ?? 101) - (b.accuracy ?? 101));
  const answered = list.reduce((sum, read) => sum + read.answered, 0);
  const wrong = list.reduce((sum, read) => sum + read.wrong, 0);
  const openMistakes = list.reduce((sum, read) => sum + read.openMistakes, 0);

  const subjects = new Map<string, { subject: string; answered: number; wrong: number; accuracy: number | null; openMistakes: number }>();
  for (const read of list) {
    const row = subjects.get(read.subject) ?? { subject: read.subject, answered: 0, wrong: 0, accuracy: null, openMistakes: 0 };
    row.answered += read.answered;
    row.wrong += read.wrong;
    row.openMistakes += read.openMistakes;
    row.accuracy = pct(row.answered - row.wrong, row.answered);
    subjects.set(read.subject, row);
  }

  const score = (read: TopicRead): number => {
    const accuracyWeight = read.accuracy === null ? 0 : (100 - read.accuracy) / 10;
    const recencyWeight = read.mistakesLast7 * 1.5;
    const openWeight = read.openMistakes * 2;
    const ageWeight = read.oldestOpenMistakeDays === null ? 0 : Math.min(read.oldestOpenMistakeDays, 30) / 30;
    return accuracyWeight + recencyWeight + openWeight + ageWeight;
  };

  const nextUp: NextUp[] = list
    .filter((read) => read.openMistakes > 0 || (read.answered >= MIN_ANSWERS_TO_JUDGE && (read.accuracy ?? 100) < 70))
    .map((read) => {
      const parts: string[] = [];
      if (read.accuracy !== null) parts.push(read.accuracy + "% right across " + read.answered + " questions");
      if (read.openMistakes > 0) parts.push(read.openMistakes + " mistake" + (read.openMistakes === 1 ? "" : "s") + " still open");
      if (read.trend === "slipping") parts.push("more wrong this week than last");
      if (read.trend === "improving") parts.push("fewer wrong this week than last");
      if (read.oldestOpenMistakeDays !== null && read.oldestOpenMistakeDays >= 14) {
        parts.push("oldest open one is " + read.oldestOpenMistakeDays + " days old");
      }
      return {
        subject: read.subject,
        topic: read.topic,
        why: parts.join(", ") || "not enough recorded yet to say why",
        score: Number(score(read).toFixed(2)),
      };
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, 3);

  const summary: string[] = [];
  if (answered === 0 && openMistakes === 0) {
    summary.push("Nothing has been answered yet, so there is no weakness to report. Answer a practice set or an exam and this fills in.");
  } else {
    summary.push("Across " + list.length + " topic" + (list.length === 1 ? "" : "s") + " you have answered " + answered + " question" + (answered === 1 ? "" : "s") + " and got " + wrong + " wrong.");
    const worst = list.find((read) => read.answered >= MIN_ANSWERS_TO_JUDGE);
    if (worst) summary.push("Your weakest area so far is " + worst.topic + " in " + worst.subject + ", at " + worst.accuracy + "% right.");
    if (openMistakes > 0) summary.push("You have " + openMistakes + " mistake" + (openMistakes === 1 ? "" : "s") + " waiting to be reviewed.");
    const slipping = list.filter((read) => read.trend === "slipping").slice(0, 2);
    if (slipping.length > 0) summary.push("Slipping this week: " + slipping.map((read) => read.topic).join(" and ") + ".");
    const improving = list.filter((read) => read.trend === "improving").slice(0, 2);
    if (improving.length > 0) summary.push("Improving: " + improving.map((read) => read.topic).join(" and ") + ".");
  }

  const gaps: string[] = [];
  if (answered === 0) gaps.push("No answers are recorded for this account yet.");
  const early = list.filter((read) => read.answered > 0 && read.answered < MIN_ANSWERS_TO_JUDGE);
  if (early.length > 0) {
    gaps.push(early.length + " topic" + (early.length === 1 ? " has" : "s have") + " fewer than " + MIN_ANSWERS_TO_JUDGE + " answers, so they are marked too early to judge.");
  }
  gaps.push("Each topic keeps only its latest activity date, not every answer, so the trend uses the dates mistakes were recorded rather than a full week-by-week accuracy curve.");

  return {
    generatedAt: now.toISOString(),
    totals: { answered, wrong, accuracy: pct(answered - wrong, answered), openMistakes, topicsSeen: list.length },
    subjects: [...subjects.values()].sort((a, b) => (a.accuracy ?? 101) - (b.accuracy ?? 101)),
    topics: list,
    nextUp,
    summary,
    gaps,
  };
}
