/**
 * What this student actually gets wrong.
 *
 * Not a score: a picture built from their own recorded attempts. Which topics
 * they miss, which questions they miss again and again, how often, and what to
 * revise next. Every number here comes from Answer and Mistake rows written by
 * real recall sessions and exams - nothing is generated or estimated.
 */
import { Router } from "express";
import { db } from "../db.js";
import { getSessionUser } from "../auth/sessionUser.js";

const router = Router();

function tokenFrom(req: { headers: { cookie?: string } }): string | null {
  const cookie = req.headers.cookie?.split(";").find((part) => part.trim().startsWith("session="));
  if (!cookie) return null;
  try { return decodeURIComponent(cookie.trim().slice("session=".length)); } catch { return null; }
}

type MistakeRow = {
  id: string; questionId: string; selectedAnswer?: string | null; correctAnswer?: string | null;
  resolved: boolean; reviewCount: number; createdAt: unknown; recallSessionId?: string | null;
};
type QuestionRow = {
  id: string; text: string; subject?: string | null; topic?: string | null; explanation?: string | null;
};

function asDate(value: unknown): Date | null {
  if (!value) return null;
  if (value instanceof Date) return value;
  const parsed = new Date(String(value));
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

function daysAgo(value: Date | null): number | null {
  if (!value) return null;
  return Math.floor((Date.now() - value.getTime()) / 86_400_000);
}

router.get("/mistakes", async (req, res) => {
  const token = tokenFrom(req);
  const user = token ? await getSessionUser(token) : null;
  if (!user) return res.status(401).json({ message: "Please sign in to see your mistakes." });

  const mistakes = (await db.orm.public.Mistake.where({ userId: user.id }).all()) as MistakeRow[];

  // Answers are read only through this user's own sessions, and the filter is
  // in the query: reading every Answer row in the table and filtering in memory
  // gets slower every week as other students join.
  const sessions = (await db.orm.public.RecallSession
    .select("id")
    .where({ userId: user.id })
    .all()) as { id: string }[];
  const sessionIds = sessions.map((session) => session.id);

  type AnswerRow = { questionId: string; isCorrect?: boolean | null; recallSessionId?: string | null };
  const ownAnswers: AnswerRow[] = [];
  // Postgres takes a bounded number of bind parameters, so ask in batches.
  for (let index = 0; index < sessionIds.length; index += 2000) {
    const batch = sessionIds.slice(index, index + 2000);
    const rows = (await db.orm.public.Answer
      .select("questionId", "isCorrect", "recallSessionId")
      .where((answer) => answer.recallSessionId.in(batch))
      .all()) as AnswerRow[];
    ownAnswers.push(...rows);
  }

  // Exam answers are the same kind of evidence and were being left out: a student
  // who had just sat a full exam saw "nothing to draw yet" above the mistakes it
  // had written. Read them through this user's own attempts.
  let attempts: Array<{ id: string }> = [];
  try {
    attempts = (await db.orm.public.ExamAttempt.select("id").where({ userId: user.id }).all()) as Array<{ id: string }>;
  } catch { attempts = []; }
  const attemptIds = attempts.map((attempt) => attempt.id);
  for (let index = 0; index < attemptIds.length; index += 2000) {
    const batch = attemptIds.slice(index, index + 2000);
    let rows: AnswerRow[] = [];
    try {
      rows = (await db.orm.public.Answer
        .select("questionId", "isCorrect")
        .where((answer) => answer.attemptId.in(batch))
        .all()) as AnswerRow[];
    } catch { rows = []; }
    ownAnswers.push(...rows.filter((row) => row.isCorrect !== null && row.isCorrect !== undefined));
  }

  const questionIds = Array.from(new Set([
    ...mistakes.map((mistake) => mistake.questionId),
    ...ownAnswers.map((answer) => answer.questionId),
  ]));
  const questions = new Map<string, QuestionRow>();
  for (const id of questionIds.slice(0, 300)) {
    const question = (await db.orm.public.Question.where({ id }).first()) as QuestionRow | null;
    if (question) questions.set(id, question);
  }

  const wrongByQuestion = new Map<string, { times: number; last: Date | null; selected?: string | null; correct?: string | null }>();
  for (const mistake of mistakes) {
    const entry = wrongByQuestion.get(mistake.questionId) ?? { times: 0, last: null, selected: null, correct: null };
    entry.times += 1;
    const created = asDate(mistake.createdAt);
    if (created && (!entry.last || created > entry.last)) {
      entry.last = created;
      entry.selected = mistake.selectedAnswer ?? null;
      entry.correct = mistake.correctAnswer ?? null;
    }
    wrongByQuestion.set(mistake.questionId, entry);
  }

  const topicMap = new Map<string, {
    subject: string; topic: string; wrong: number; questions: Set<string>; last: Date | null;
  }>();
  for (const [questionId, entry] of wrongByQuestion) {
    const question = questions.get(questionId);
    if (!question) continue;
    const key = `${question.subject ?? ""}|${question.topic ?? ""}`;
    const bucket = topicMap.get(key) ?? {
      subject: question.subject ?? "", topic: question.topic ?? "", wrong: 0, questions: new Set<string>(), last: null,
    };
    bucket.wrong += entry.times;
    bucket.questions.add(questionId);
    if (entry.last && (!bucket.last || entry.last > bucket.last)) bucket.last = entry.last;
    topicMap.set(key, bucket);
  }

  const totalWrong = Array.from(wrongByQuestion.values()).reduce((sum, entry) => sum + entry.times, 0);
  const byTopic = Array.from(topicMap.values())
    .map((bucket) => ({
      subject: bucket.subject,
      topic: bucket.topic,
      wrong: bucket.wrong,
      questions: bucket.questions.size,
      lastWrongAt: bucket.last ? bucket.last.toISOString() : null,
      daysSince: daysAgo(bucket.last),
      share: totalWrong ? Math.round((bucket.wrong / totalWrong) * 100) : 0,
    }))
    .sort((a, b) => b.wrong - a.wrong || a.topic.localeCompare(b.topic));

  const repeated = Array.from(wrongByQuestion.entries())
    .filter(([, entry]) => entry.times > 1)
    .map(([questionId, entry]) => ({
      questionId,
      text: questions.get(questionId)?.text ?? "",
      topic: questions.get(questionId)?.topic ?? "",
      subject: questions.get(questionId)?.subject ?? "",
      times: entry.times,
      lastWrongAt: entry.last ? entry.last.toISOString() : null,
      selectedAnswer: entry.selected ?? "",
      correctAnswer: entry.correct ?? "",
    }))
    .sort((a, b) => b.times - a.times)
    .slice(0, 10);

  const recent = mistakes
    .map((mistake) => ({ mistake, at: asDate(mistake.createdAt) }))
    .filter((item) => item.at)
    .sort((a, b) => (b.at as Date).getTime() - (a.at as Date).getTime())
    .slice(0, 8)
    .map(({ mistake, at }) => {
      const question = questions.get(mistake.questionId);
      return {
        questionId: mistake.questionId,
        text: question?.text ?? "",
        subject: question?.subject ?? "",
        topic: question?.topic ?? "",
        at: (at as Date).toISOString(),
        selectedAnswer: mistake.selectedAnswer ?? "",
        correctAnswer: mistake.correctAnswer ?? "",
        resolved: mistake.resolved,
      };
    });

  // What to revise next: the heaviest topics, oldest first among equals, with
  // the reason stated rather than a bare number.
  const next = byTopic.slice(0, 3).map((topic) => ({
    subject: topic.subject,
    topic: topic.topic,
    wrong: topic.wrong,
    questions: topic.questions,
    // The count is already the big number above this line, so the sentence
    // does not repeat it.
    why: topic.daysSince === null
      ? `Wrong answers on ${topic.questions} question${topic.questions === 1 ? "" : "s"}.`
      : `Wrong answers on ${topic.questions} question${topic.questions === 1 ? "" : "s"}, last one ${topic.daysSince === 0 ? "today" : `${topic.daysSince} day${topic.daysSince === 1 ? "" : "s"} ago`}.`,
  }));

  const answeredCount = ownAnswers.length;
  const correctCount = ownAnswers.filter((answer) => answer.isCorrect === true).length;

  return res.json({
    totals: {
      answered: answeredCount,
      correct: correctCount,
      wrong: totalWrong,
      distinctQuestionsWrong: wrongByQuestion.size,
      topicsWrong: byTopic.length,
      repeatedQuestions: repeated.length,
      unresolved: mistakes.filter((mistake) => !mistake.resolved).length,
    },
    byTopic,
    repeated,
    recent,
    next,
  });
});

export default router;
