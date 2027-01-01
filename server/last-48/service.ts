/**
 * The last 48 hours before an exam.
 *
 * This is not a filter that hides things. It is a ranking over the student's own
 * record - which questions they actually missed, how often, how recently, and
 * which topics keep coming back - and the page that shows it also shows, in
 * numbers, what it left out and why. A student who believes the rest of their
 * material has vanished is worse off than one who never switched the mode on.
 *
 * Everything here is computed from rows written by real sittings: Answer,
 * Mistake, WeakSpot, StudyActivity and the student's own notes. Nothing is
 * generated, estimated or invented, and a student with no history gets an honest
 * "there is nothing of yours to rank yet" instead of a plausible-looking plan.
 */
import { db } from "../db.js";
import { normalizeFaculty } from "../scoping.js";
import { MISTAKE_COLUMNS, QUESTION_COLUMNS, STUDY_CARD_COLUMNS } from "../db-columns.js";

const HOUR = 3_600_000;
const DAY = 24 * HOUR;

export type RankedQuestion = {
  questionId: string;
  stem: string;
  subject: string;
  topic: string;
  difficulty: string;
  wrongCount: number;
  lastWrongAt: string | null;
  reviewCount: number;
  resolved: boolean;
  score: number;
  reason: string;
};

export type RecurringTopic = {
  topic: string;
  wrongQuestions: number;
  totalWrong: number;
  accuracy: number | null;
  reason: string;
};

export type PathStep = {
  title: string;
  detail: string;
  minutes: number;
  action: "practice" | "notes" | "flashcards" | "timed";
  questionIds?: string[];
  noteIds?: string[];
};

export type ExcludedGroup = { label: string; count: number; reason: string };

export type Last48Plan = {
  subject: string;
  generatedAt: string;
  exam: { date: string | null; title: string | null; hoursUntil: number | null } | null;
  history: { answered: number; wrong: number; resolved: number; hasHistory: boolean };
  ranked: RankedQuestion[];
  recurring: RecurringTopic[];
  path: PathStep[];
  totalMinutes: number;
  excluded: ExcludedGroup[];
  method: string[];
};

function asDate(value: unknown): Date | null {
  if (!value) return null;
  if (value instanceof Date) return value;
  const parsed = new Date(String(value));
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

function daysSince(date: Date | null): number | null {
  if (!date) return null;
  return Math.max(0, Math.round((Date.now() - date.getTime()) / DAY));
}

const DIFFICULTY_WEIGHT: Record<string, number> = { HARD: 1, MEDIUM: 0.5, EASY: 0.15 };

/**
 * The score, written out because the page shows it to the student.
 *
 * A miss is worth the most; a miss that happened twice is worth more than two
 * separate misses because the same gap is clearly still open; a recent miss
 * beats an old one; a hard question is worth slightly more than an easy one; and
 * a mistake the student has since cleared counts for less.
 */
export function yieldScore(input: { wrongCount: number; reviewCount: number; resolved: boolean; lastWrongAt: Date | null; difficulty: string }): number {
  const age = daysSince(input.lastWrongAt);
  const recency = age === null ? 0 : Math.max(0, 1 - age / 30);
  const repeat = input.wrongCount >= 2 ? 1.5 : 0;
  const cleared = input.resolved ? 0.5 : 1;
  const base = input.wrongCount * 3 + repeat + recency * 2 + (DIFFICULTY_WEIGHT[input.difficulty] ?? 0.5);
  return Number((base * cleared).toFixed(2));
}

/** The subject the student is about to be examined on, or their weakest one. */
export async function chooseSubject(userId: string, requested: string): Promise<{ subject: string; exam: Last48Plan["exam"] }> {
  const asked = String(requested ?? "").trim();
  if (asked) {
    const dates = (await db.orm.public.ExamDate.where({ userId }).all()) as any[];
    const match = dates.find((row) => normalizeFaculty(row.subject) === normalizeFaculty(asked) || String(row.title ?? "").toLowerCase().includes(asked.toLowerCase()));
    return { subject: asked, exam: examView(match) };
  }

  const dates = (await db.orm.public.ExamDate.where({ userId }).all()) as any[];
  const soon = dates
    .map((row) => ({ row, when: asDate(row.examDate) }))
    .filter((entry) => entry.when && entry.when.getTime() >= Date.now() - DAY)
    .sort((a, b) => (a.when as Date).getTime() - (b.when as Date).getTime())[0];
  if (soon?.row?.subject) return { subject: String(soon.row.subject), exam: examView(soon.row) };

  const mistakes = (await db.orm.public.Mistake.select(...MISTAKE_COLUMNS).where({ userId }).all()) as any[];
  const tally = new Map<string, number>();
  for (const mistake of mistakes) {
    const question = (await db.orm.public.Question.select(...QUESTION_COLUMNS).where({ id: mistake.questionId }).first()) as any;
    const subject = String(question?.subject ?? "").trim();
    if (!subject) continue;
    tally.set(subject, (tally.get(subject) ?? 0) + 1);
  }
  const weakest = [...tally.entries()].sort((a, b) => b[1] - a[1])[0];
  return { subject: weakest?.[0] ?? "", exam: null };
}

function examView(row: any): Last48Plan["exam"] {
  if (!row) return null;
  const when = asDate(row.examDate);
  return {
    date: when ? when.toISOString() : null,
    title: row.title ? String(row.title) : null,
    hoursUntil: when ? Math.round((when.getTime() - Date.now()) / HOUR) : null,
  };
}

/** The plan. `subject` is required by the route; everything else is derived. */
export async function buildPlan(userId: string, requestedSubject: string): Promise<Last48Plan> {
  const chosen = await chooseSubject(userId, requestedSubject);
  const subject = chosen.subject;
  const subjectKey = normalizeFaculty(subject);

  const questions = (await db.orm.public.Question.select(...QUESTION_COLUMNS).where({}).all()) as any[];
  const inSubject = questions.filter((question) => !subjectKey || normalizeFaculty(question.subject) === subjectKey);
  const byId = new Map<string, any>(inSubject.map((question) => [String(question.id), question]));

  const mistakes = ((await db.orm.public.Mistake.select(...MISTAKE_COLUMNS).where({ userId }).all()) as any[]).filter((row) => byId.has(String(row.questionId)));

  // Answer rows hang off an attempt or a recall session, not off the student,
  // so they are collected through the sittings this student owns.
  const answers: any[] = [];
  const attempts = (await db.orm.public.ExamAttempt.where({ userId }).all()) as any[];
  for (const attempt of attempts) {
    const rows = (await db.orm.public.Answer.where({ attemptId: attempt.id }).all()) as any[];
    answers.push(...rows);
  }
  const sessions = (await db.orm.public.RecallSession.where({ userId }).all()) as any[];
  for (const session of sessions) {
    const rows = (await db.orm.public.Answer.where({ recallSessionId: session.id }).all()) as any[];
    answers.push(...rows);
  }

  // Per question: how many times missed, when last, whether it is cleared.
  const perQuestion = new Map<string, { wrongCount: number; reviewCount: number; resolved: boolean; lastWrongAt: Date | null }>();
  for (const mistake of mistakes) {
    const id = String(mistake.questionId);
    const entry = perQuestion.get(id) ?? { wrongCount: 0, reviewCount: 0, resolved: false, lastWrongAt: null };
    entry.wrongCount += 1;
    entry.reviewCount = Math.max(entry.reviewCount, Number(mistake.reviewCount) || 0);
    entry.resolved = entry.resolved || Boolean(mistake.resolved);
    const when = asDate(mistake.createdAt);
    if (when && (!entry.lastWrongAt || when > entry.lastWrongAt)) entry.lastWrongAt = when;
    perQuestion.set(id, entry);
  }

  const ranked: RankedQuestion[] = [];
  for (const [questionId, entry] of perQuestion) {
    const question = byId.get(questionId);
    if (!question) continue;
    const score = yieldScore({ ...entry, difficulty: String(question.difficulty ?? "MEDIUM") });
    const age = daysSince(entry.lastWrongAt);
    const reason = entry.wrongCount >= 2
      ? `Missed ${entry.wrongCount} times${age === null ? "" : age === 0 ? ", the last of them today" : `, most recently ${age} day${age === 1 ? "" : "s"} ago`}${entry.resolved ? ", and marked reviewed since" : ""}`
      : `Missed once${age === null ? "" : age === 0 ? " today" : ` ${age} day${age === 1 ? "" : "s"} ago`}${entry.resolved ? ", and reviewed since" : ""}`;
    ranked.push({
      questionId,
      stem: String(question.text ?? "").slice(0, 400),
      subject: String(question.subject ?? ""),
      topic: String(question.topic ?? "Unfiled"),
      difficulty: String(question.difficulty ?? "MEDIUM"),
      wrongCount: entry.wrongCount,
      lastWrongAt: entry.lastWrongAt ? entry.lastWrongAt.toISOString() : null,
      reviewCount: entry.reviewCount,
      resolved: entry.resolved,
      score,
      reason,
    });
  }
  ranked.sort((a, b) => b.score - a.score);

  // Topics that keep coming back: more than one question missed in the same
  // topic is a gap in the topic, not one bad question.
  const topicStats = new Map<string, { questions: Set<string>; wrong: number }>();
  for (const row of ranked) {
    const entry = topicStats.get(row.topic) ?? { questions: new Set<string>(), wrong: 0 };
    entry.questions.add(row.questionId);
    entry.wrong += row.wrongCount;
    topicStats.set(row.topic, entry);
  }
  const weakSpots = ((await db.orm.public.WeakSpot.where({ userId }).all()) as any[])
    .filter((row) => !subjectKey || normalizeFaculty(row.subject) === subjectKey);
  for (const spot of weakSpots) {
    const topic = String(spot.topic ?? "Unfiled");
    const entry = topicStats.get(topic) ?? { questions: new Set<string>(), wrong: 0 };
    entry.wrong = Math.max(entry.wrong, Number(spot.mistakeCount) || 0);
    topicStats.set(topic, entry);
  }
  const recurring: RecurringTopic[] = [...topicStats.entries()]
    .filter(([, entry]) => entry.questions.size >= 2 || entry.wrong >= 2)
    .map(([topic, entry]) => {
      const spot = weakSpots.find((row) => String(row.topic ?? "Unfiled") === topic);
      return {
        topic,
        wrongQuestions: entry.questions.size,
        totalWrong: entry.wrong,
        accuracy: spot && typeof spot.accuracy === "number" ? Math.round(Number(spot.accuracy)) : null,
        reason: `${entry.questions.size} question${entry.questions.size === 1 ? "" : "s"} missed here, ${entry.wrong} wrong answer${entry.wrong === 1 ? "" : "s"} in total`,
      };
    })
    .sort((a, b) => b.totalWrong - a.totalWrong || b.wrongQuestions - a.wrongQuestions)
    .slice(0, 6);

  // The student's own notes for this subject, and their cards.
  const notes = ((await db.orm.public.StudyNote.where({ userId }).all()) as any[])
    .filter((note) => !subjectKey || normalizeFaculty(note.subject) === subjectKey);
  const cards = ((await db.orm.public.StudyCard.select(...STUDY_CARD_COLUMNS).where({ userId }).all()) as any[])
    .filter((card) => !subjectKey || normalizeFaculty(card.subject) === subjectKey);

  const top = ranked.slice(0, 12);
  const path: PathStep[] = [];
  if (top.length) {
    path.push({
      title: `Redo your ${Math.min(top.length, 10)} highest-yield misses`,
      detail: `Starting with "${top[0].stem.slice(0, 90)}${top[0].stem.length > 90 ? "…" : ""}" - ${top[0].reason.toLowerCase()}.`,
      minutes: Math.min(top.length, 10) * 2,
      action: "practice",
      questionIds: top.slice(0, 10).map((row) => row.questionId),
    });
  }
  if (recurring.length) {
    const topicNames = recurring.slice(0, 3).map((row) => row.topic);
    path.push({
      title: `Read the notes behind ${topicNames.join(", ")}`,
      detail: notes.length
        ? `${notes.length} note${notes.length === 1 ? "" : "s"} of yours in this subject, read at 1.5x with the audio player.`
        : "No notes in this subject yet, so this step is the questions themselves.",
      minutes: Math.min(15, Math.max(5, notes.length * 4)),
      action: "notes",
      noteIds: notes.slice(0, 3).map((note) => String(note.id)),
    });
  }
  if (cards.length) {
    path.push({
      title: "Clear the cards you keep forgetting",
      detail: `${cards.length} card${cards.length === 1 ? "" : "s"} in this subject. Card review is the fastest way through a fact you already half-know.`,
      minutes: Math.min(10, Math.max(4, Math.ceil(cards.length / 6))),
      action: "flashcards",
    });
  }
  if (ranked.length >= 8) {
    path.push({
      title: "One timed set of the hard ones",
      detail: "A short timed run of the questions above, so the last thing you practise is answering under time.",
      minutes: 10,
      action: "timed",
      questionIds: ranked.filter((row) => row.difficulty === "HARD").slice(0, 10).map((row) => row.questionId),
    });
  }

  // What is being left out, counted rather than implied.
  const answeredIds = new Set(answers.map((row) => String(row.questionId)));
  const wrongIds = new Set(ranked.map((row) => row.questionId));
  const neverMissed = inSubject.filter((question) => answeredIds.has(String(question.id)) && !wrongIds.has(String(question.id))).length;
  const untouched = inSubject.filter((question) => !answeredIds.has(String(question.id)) && !wrongIds.has(String(question.id))).length;
  const resolvedWrong = ranked.filter((row) => row.resolved).length;
  const otherTopics = new Set(inSubject.map((question) => String(question.topic ?? "Unfiled")))
    .size - new Set(recurring.map((row) => row.topic)).size;

  const excluded: ExcludedGroup[] = [
    { label: "Questions you have never got wrong", count: neverMissed, reason: "Already solid in your record, so they are not the best use of the next two days." },
    { label: "Questions you have not attempted yet", count: untouched, reason: "Nothing of yours to rank them by. They are still in Practice." },
    { label: "Misses you have already reviewed", count: resolvedWrong, reason: "They stay in the list below the top, but they score lower than open gaps." },
    { label: "Topics with no recorded mistakes", count: Math.max(0, otherTopics), reason: "No evidence either way yet, so the mode does not guess that they are safe." },
  ];

  const history = {
    answered: answers.length,
    wrong: mistakes.length,
    resolved: mistakes.filter((row) => row.resolved).length,
    hasHistory: answers.length > 0 || mistakes.length > 0,
  };

  const method = [
    `Every question you have missed in ${subject || "your subjects"} is scored: three points per miss, one and a half more if you have missed it twice or more, up to two for how recent the miss was, and a little more for a hard question. A miss you have since reviewed counts half.`,
    "Topics are grouped by their own name, and a topic with more than one missed question is treated as a gap in the topic, not one bad question.",
    "Nothing is deleted or hidden: the counts below say exactly what this view is not showing you, and Practice still has all of it.",
  ];

  return {
    subject,
    generatedAt: new Date().toISOString(),
    exam: chosen.exam,
    history,
    ranked: ranked.slice(0, 40),
    recurring,
    path,
    totalMinutes: path.reduce((sum, step) => sum + step.minutes, 0),
    excluded,
    method,
  };
}
