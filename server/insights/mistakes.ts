/**
 * What this student actually gets wrong.
 *
 * Not a score: a picture built from their own recorded attempts. Which topics
 * they miss, which questions they miss again and again, how often, and what to
 * revise next. Every number here comes from Answer and Mistake rows written by
 * real recall sessions and exams - nothing is generated or estimated.
 */
import { Router } from "express";
import M from "../messages.js";
import { db } from "../db.js";
import { getSessionUser } from "../auth/sessionUser.js";
import { callGemini } from "../ai/study-ai.js";
import { lectureExamSittings, LECTURE_SUBJECT } from "../lecture-exam/mistakes.js";
import { MISTAKE_COLUMNS, QUESTION_COLUMNS } from "../db-columns.js";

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

/**
 * What this student should study next, taken from their own wrong answers.
 *
 * The rule from her: the suggestion is never generic and never guessed. It names
 * the topic, how many questions were missed in it, and the material those
 * questions came from, so a student can see why the app is pointing there. With
 * nothing wrong yet, it says so and offers the ordinary starting point instead of
 * inventing a weak spot. The wording is factual - what was missed, not what the
 * student is bad at.
 */
router.get("/next-study", async (req, res) => {
  const token = tokenFrom(req);
  const user = token ? await getSessionUser(token) : null;
  if (!user) return res.status(401).json({ ...M.insight_please_sign_in_to_see });

  const mistakes = (await db.orm.public.Mistake.select(...MISTAKE_COLUMNS).where({ userId: user.id }).all()) as Array<{
    questionId: string;
    resolved?: boolean | null;
  }>;
  const open = mistakes.filter((mistake) => !mistake.resolved);

  if (!open.length) {
    return res.json({
      hasEvidence: false,
      ...M.insight_you_have_no_wrong_answers,
      action: { label: "Start a recall session", route: "/recall" },
    });
  }

  const counts = new Map<string, number>();
  for (const mistake of open) counts.set(mistake.questionId, (counts.get(mistake.questionId) ?? 0) + 1);

  const topics = new Map<string, { topic: string; subject: string; missed: number; questions: number; sources: Set<string> }>();
  for (const [questionId, times] of counts) {
    const question = (await db.orm.public.Question.select(...QUESTION_COLUMNS).where({ id: questionId }).first()) as
      | { topic?: string | null; subject?: string | null; sourceTitle?: string | null }
      | null;
    if (!question) continue;
    const topic = (question.topic || question.subject || "").trim();
    if (!topic) continue;
    const entry = topics.get(topic) ?? { topic, subject: (question.subject || "").trim(), missed: 0, questions: 0, sources: new Set<string>() };
    entry.missed += times;
    entry.questions += 1;
    if (question.sourceTitle) entry.sources.add(question.sourceTitle.trim());
    topics.set(topic, entry);
  }

  const ranked = [...topics.values()].sort((a, b) => b.missed - a.missed || b.questions - a.questions);
  const top = ranked[0];
  if (!top) {
    return res.json({
      hasEvidence: false,
      ...M.insight_your_saved_wrong_answers_do,
      action: { label: "Start a recall session", route: "/recall" },
    });
  }

  const source = [...top.sources][0] ?? "";
  const questionWord = top.questions === 1 ? "question" : "questions";
  return res.json({
    hasEvidence: true,
    topic: top.topic,
    subject: top.subject,
    questionsMissed: top.questions,
    attempts: top.missed,
    source,
    message: source
      ? `${top.questions} ${questionWord} in ${top.topic} were missed in ${top.missed} attempt${top.missed === 1 ? "" : "s"}, from ${source}. Start there.`
      : `${top.questions} ${questionWord} in ${top.topic} were missed in ${top.missed} attempt${top.missed === 1 ? "" : "s"}. Start there.`,
    others: ranked.slice(1, 4).map((entry) => ({ topic: entry.topic, questionsMissed: entry.questions, attempts: entry.missed })),
    action: { label: `Revise ${top.topic}`, route: "/recall" },
  });
});

router.get("/mistakes", async (req, res) => {
  const token = tokenFrom(req);
  const user = token ? await getSessionUser(token) : null;
  if (!user) return res.status(401).json({ ...M.insight_please_sign_in_to_see_2 });

  const mistakes = (await db.orm.public.Mistake.select(...MISTAKE_COLUMNS).where({ userId: user.id }).all()) as MistakeRow[];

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

  // Lecture exams are a sitting too, and their wrong answers reached nothing
  // here: a Mistake row points at a bank question, and a lecture question is not
  // one, so a student could miss half a paper from their own lecture and see a
  // bank that counted none of it. They are read from the sittings themselves.
  const lecture = await lectureExamSittings(user.id).catch(() => ({ mistakes: [], answered: 0, correct: 0, papers: 0, papersStarted: 0 }));

  const questionIds = Array.from(new Set([
    ...mistakes.map((mistake) => mistake.questionId),
    ...ownAnswers.map((answer) => answer.questionId),
  ]));
  const questions = new Map<string, QuestionRow>();
  for (const id of questionIds.slice(0, 300)) {
    const question = (await db.orm.public.Question.select(...QUESTION_COLUMNS).where({ id }).first()) as QuestionRow | null;
    if (question) questions.set(id, question);
  }
  // A lecture question is not in the bank, so it is named from its own lecture:
  // the subject is the one uploads are filed under and the topic is the lecture,
  // which is what a student recognises on the page.
  for (const row of lecture.mistakes) {
    if (questions.has(row.questionId)) continue;
    questions.set(row.questionId, {
      id: row.questionId,
      text: row.text,
      subject: LECTURE_SUBJECT,
      topic: row.lectureName || LECTURE_SUBJECT,
      explanation: row.why,
    });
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

  // The same rule for lecture answers: a question missed in two sittings counts
  // twice, which is exactly what "missed more than once" is asking about.
  for (const row of lecture.mistakes) {
    const entry = wrongByQuestion.get(row.questionId) ?? { times: 0, last: null, selected: null, correct: null };
    entry.times += 1;
    if (row.at && (!entry.last || row.at > entry.last)) {
      entry.last = row.at;
      entry.selected = row.selectedAnswer;
      entry.correct = row.correctAnswer;
    }
    wrongByQuestion.set(row.questionId, entry);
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

  const explanationByMistake = new Map<string, any>();
  for (const mistake of mistakes) {
    const row = await db.orm.public.MistakeExplanation.where({ mistakeId: mistake.id }).first().catch(() => null);
    if (row) explanationByMistake.set(mistake.id, row);
  }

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
        reviewDays: (mistake as any).reviewDays ?? 0,
        explanation: explanationByMistake.get(mistake.id)?.text ?? null,
        explanationSource: explanationByMistake.get(mistake.id)?.source ?? null,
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
    daysSince: topic.daysSince,
    why: topic.daysSince === null
      ? `Wrong answers on ${topic.questions} question${topic.questions === 1 ? "" : "s"}.`
      : `Wrong answers on ${topic.questions} question${topic.questions === 1 ? "" : "s"}, last one ${topic.daysSince === 0 ? "today" : `${topic.daysSince} day${topic.daysSince === 1 ? "" : "s"} ago`}.`,
  }));

  const answeredCount = ownAnswers.length + lecture.answered;
  const correctCount = ownAnswers.filter((answer) => answer.isCorrect === true).length + lecture.correct;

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

/**
 * Explanations for saved mistakes, five at a time in one model request.
 *
 * The bank should explain itself the moment a mistake exists, not wait for the
 * student to press a button. Batching keeps it inside the free allowance: a bank
 * of twenty mistakes costs four requests once and nothing after that, because a
 * stored explanation is never generated twice.
 */
/**
 * Two file names are the same lecture when they match once case, extension and
 * punctuation are set aside: "CVS Lecture.pdf" and "cvs-lecture" are one file.
 */
export function sameLecture(a: string, b: string): boolean {
  const clean = (value: string) => value.toLowerCase().replace(/\.[a-z0-9]{1,5}$/i, "").replace(/[^\p{L}\p{N}]+/gu, "");
  const left = clean(a), right = clean(b);
  return Boolean(left) && left === right;
}

router.post("/mistakes/explanations", async (req, res) => {
  const token = tokenFrom(req);
  const user = token ? await getSessionUser(token) : null;
  if (!user) return res.status(401).json({ ...M.api_please_sign_in });
  const limit = Math.min(5, Math.max(1, Number(req.body?.limit ?? 5)));
  try {
    const mistakes = (await db.orm.public.Mistake.select(...MISTAKE_COLUMNS).where({ userId: user.id, resolved: false }).all()) as any[];
    const done = new Set<string>();
    for (const mistake of mistakes) {
      const row = await db.orm.public.MistakeExplanation.where({ mistakeId: mistake.id }).first().catch(() => null);
      if (row) done.add(mistake.id);
    }
    const pending = mistakes.filter((m) => !done.has(m.id)).slice(0, limit);
    if (!pending.length) return res.json({ created: 0, remaining: 0 });

    // The student's own lectures, by file name, so a question can be tied to one
    // of them without guessing.
    const ownFiles = new Map<string, string>();
    const access = (await db.orm.public.FileAccess.where({ userId: user.id }).all()) as Array<{ fileId: string }>;
    for (const entry of access) {
      const file = (await db.orm.public.File.where({ id: entry.fileId }).first()) as { originalName?: string; storageKey?: string | null } | null;
      if (!file?.originalName) continue;
      const note = file.storageKey
        ? (await db.orm.public.StudyNote.where({ id: file.storageKey, userId: user.id }).first()) as { content?: string } | null
        : null;
      if (note?.content) ownFiles.set(file.originalName, String(note.content));
    }
    const ownLecture = (sourceTitle: string): string => {
      for (const [name, text] of ownFiles) if (sameLecture(name, sourceTitle)) return text;
      return "";
    };
    const rows = [];
    for (const mistake of pending) {
      const question = (await db.orm.public.Question.select(...QUESTION_COLUMNS).where({ id: mistake.questionId }).first()) as any;
      if (!question) continue;
      // A source on a bank question says where the question came from. It says
      // nothing about whether this student has that lecture, so it cannot be used
      // to claim the answer came from their material. The claim is only true when
      // the question's source matches a file this student actually uploaded, and
      // then the lecture's own text is handed to the writer so the explanation can
      // rest on a sentence from it.
      const lecture = question.sourceTitle ? ownLecture(question.sourceTitle) : "";
      rows.push({
        id: mistake.id,
        question: question.text,
        chosen: mistake.selectedAnswer ?? "",
        correct: mistake.correctAnswer ?? "",
        courseExplanation: question.explanation ?? "",
        fromStudentMaterial: Boolean(lecture),
        lectureText: lecture ? lecture.slice(0, 4000) : "",
        subject: question.subject ?? "",
        topic: question.topic ?? "",
      });
    }
    if (!rows.length) return res.json({ created: 0, remaining: 0 });
    const material = rows.map((row) => JSON.stringify(row)).join("\n");
    const result = await callGemini({
      surface: "lecture-summary",
      json: true,
      maxOutputTokens: 2500,
      instruction: `Explain these saved mistakes to a medical student in simple Egyptian Arabic.
Return JSON: {"explanations":[{"id":"","text":"","source":"OWN_MATERIAL"}]}
For each item: "text" is your explanation, in plain Arabic, of what the chosen answer gets wrong and why the correct one is right, in two or three short sentences a student can hold on to. Keep a medical term in English only when that is the term itself. Use "id" exactly as given.
"source" is "OWN_MATERIAL" only when the item says fromStudentMaterial true; otherwise "GENERAL", which means the explanation is general medicine and not taken from the student's own lecture.
When an item carries lectureText, the explanation must rest on it: quote the exact sentence from lectureText that the explanation stands on, word for word, inside the explanation. Never call something the student's material when the item has no lectureText.`,
      material,
    });
    const parsed = JSON.parse(String(result.text).replace(/^```(?:json)?/i, "").replace(/```$/, "").trim().match(/\{[\s\S]*\}/)?.[0] ?? "{}");
    const list = Array.isArray(parsed.explanations) ? parsed.explanations : [];
    let created = 0;
    for (const item of list) {
      const row = rows.find((entry) => entry.id === String(item?.id ?? ""));
      const text = typeof item?.text === "string" ? item.text.trim() : "";
      if (!row || text.length < 20) continue;
      await db.orm.public.MistakeExplanation.create({
        mistakeId: row.id,
        text,
        source: row.fromStudentMaterial ? "OWN_MATERIAL" : "GENERAL",
        model: result.model,
      }).catch(() => null);
      created += 1;
    }
    return res.json({ created, remaining: Math.max(0, pending.length - created) });
  } catch (error) {
    const reason = error instanceof Error ? error.message : "unknown";
    console.error("mistake explanations", reason);
    if (reason === "AI_QUOTA_EXHAUSTED") {
      return res.status(429).json({ ...M.insight_the_free_ai_allowance_for, quotaExhausted: true });
    }
    return res.status(502).json({ ...M.insight_the_explanation_writer_did_not });
  }
});

export default router;
