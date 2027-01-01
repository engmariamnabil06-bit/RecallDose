import { db } from "../db.js";
import { calculateCurrentStreak, getActivityDateKey } from "../activity/service.js";
import { lectureExamSittings } from "../lecture-exam/mistakes.js";
import { MISTAKE_COLUMNS, QUESTION_COLUMNS, STUDY_CARD_COLUMNS } from "../db-columns.js";

/** A timestamp for sorting records that arrive as Date, Temporal.Instant or text. */
function timeOf(value: unknown): number {
  if (!value) return 0;
  if (value instanceof Date) return value.getTime();
  if (value && typeof value === "object" && "epochMilliseconds" in value) {
    return Number((value as { epochMilliseconds: number }).epochMilliseconds) || 0;
  }
  const parsed = new Date(String(value));
  return Number.isNaN(parsed.getTime()) ? 0 : parsed.getTime();
}

export async function getDashboardData(userId: string) {
  const progressRecords =
    await db.orm.public.Progress
      .where({ userId })
      .all();

  const mistakes =
    await db.orm.public.Mistake.select(...MISTAKE_COLUMNS)
      .where({ userId })
      .all();

  const sessions =
    await db.orm.public.RecallSession
      .where({ userId })
      .all();

  const activeWeakSpots =
    await db.orm.public.WeakSpot
      .where({ userId, isResolved: false })
      .all();

  const questionRecords =
    await db.orm.public.Question.select(...QUESTION_COLUMNS).all();

  const activities = await db.orm.public.StudyActivity.where({ userId }).all();
  const studyCards = await db.orm.public.StudyCard.select(...STUDY_CARD_COLUMNS).where({ userId }).all();
  const studyNotes = await db.orm.public.StudyNote.where({ userId }).all();
  const todayActivity = activities.find((activity) => activity.activityDate === getActivityDateKey());

  const questionById = new Map(
    questionRecords.map((question) => [question.id, question] as const)
  );

  // =========================
  // BASIC STATS
  // =========================

  const questionsRecalled =
    progressRecords.reduce(
      (total, progress) =>
        total + progress.questionsSolved,
      0
    );

  const correctAnswers =
    progressRecords.reduce(
      (total, progress) =>
        total + progress.correctAnswers,
      0
    );

  const wrongAnswers =
    progressRecords.reduce(
      (total, progress) =>
        total + progress.wrongAnswers,
      0
    );

  const recallStrength =
    questionsRecalled > 0
      ? Math.round(
          (correctAnswers / questionsRecalled) * 100
        )
      : 0;

  // =========================
  // RECENT MISTAKES
  // =========================


  // The bank explains itself: the written explanation stored for each mistake is
  // shown on the page, and the question's own course note is only the fallback.
  const storedExplanation = new Map<string, { text: string; source: string }>();
  for (const mistake of mistakes) {
    if (mistake.resolved) continue;
    const row = await db.orm.public.MistakeExplanation
      .where({ mistakeId: mistake.id })
      .first()
      .catch(() => null);
    if (row && row.text) storedExplanation.set(mistake.id, { text: String(row.text), source: String(row.source || "GENERAL") });
  }

  const allMistakes = mistakes
    .filter((mistake) => !mistake.resolved)
    .sort((a, b) =>
      String(b.createdAt).localeCompare(String(a.createdAt))
    )
    .map((mistake) => {
      const stored = storedExplanation.get(mistake.id);
      return {
        id: mistake.id,
        questionId: mistake.questionId,
        questionText: questionById.get(mistake.questionId)?.text ?? "Question no longer available",
        explanation: stored?.text ?? questionById.get(mistake.questionId)?.explanation ?? null,
        explanationSource: stored ? (stored.source === "OWN_MATERIAL" ? "YOUR_MATERIAL" : "GENERAL") : (questionById.get(mistake.questionId)?.explanation ? "COURSE" : null),
        type: mistake.type,
        selectedAnswer: mistake.selectedAnswer,
        correctAnswer: mistake.correctAnswer,
        reviewCount: mistake.reviewCount,
        resolved: mistake.resolved,
        createdAt: mistake.createdAt,
      };
    });

  // Lecture exams write no Mistake row: a Mistake points at a bank question and a
  // lecture question is not one. Their wrong answers are read from the sittings,
  // so a student who only sat lecture exams no longer sees an empty mistake bank
  // while the page above it counts their misses. `source` marks these cards so
  // the page keeps its bank-only actions off them.
  const lectureSittings = await lectureExamSittings(userId)
    .catch(() => ({ mistakes: [] as Array<Record<string, unknown>>, answered: 0, correct: 0, papers: 0, papersStarted: 0 }));
  const lectureMistakes = (lectureSittings.mistakes as any[]).map((row) => ({
    id: `lecture-${String(row.answerId)}`,
    questionId: String(row.questionId),
    questionText: String(row.text ?? "Question no longer available"),
    explanation: row.why ?? null,
    explanationSource: row.why ? (row.quote ? "YOUR_MATERIAL" : "GENERAL") : null,
    type: "WRONG_ANSWER",
    selectedAnswer: row.selectedAnswer ?? "",
    correctAnswer: row.correctAnswer ?? "",
    reviewCount: 0,
    resolved: false,
    createdAt: row.at ? (row.at as Date).toISOString() : null,
    source: "LECTURE_EXAM",
  }));
  const mistakeList = [...allMistakes, ...lectureMistakes]
    .sort((a, b) => timeOf(b.createdAt) - timeOf(a.createdAt));

  // =========================
  // SUBJECT PERFORMANCE
  // =========================

  const subjectMap = new Map<
    string,
    {
      subject: string;
      questionsSolved: number;
      correctAnswers: number;
      wrongAnswers: number;
    }
  >();

  for (const progress of progressRecords) {
    const existing = subjectMap.get(
      progress.subject
    );

    if (existing) {
      existing.questionsSolved +=
        progress.questionsSolved;

      existing.correctAnswers +=
        progress.correctAnswers;

      existing.wrongAnswers +=
        progress.wrongAnswers;
    } else {
      subjectMap.set(progress.subject, {
        subject: progress.subject,
        questionsSolved:
          progress.questionsSolved,
        correctAnswers:
          progress.correctAnswers,
        wrongAnswers:
          progress.wrongAnswers,
      });
    }
  }

  const subjectPerformance =
    Array.from(subjectMap.values()).map(
      (subject) => ({
        ...subject,
        accuracy:
          subject.questionsSolved > 0
            ? Math.round(
                (subject.correctAnswers /
                  subject.questionsSolved) *
                  100
              )
            : 0,
      })
    );

  // =========================
  // WEAKEST SUBJECT
  // =========================

  const weakestSubject =
    subjectPerformance.length > 0
      ? [...subjectPerformance].sort(
          (a, b) =>
            a.accuracy - b.accuracy
        )[0]
      : null;

  // =========================
  // COMPLETED SESSIONS
  // =========================

  // A submitted lecture paper is a sitting the student finished, so it counts in
  // the same place a recall session does. Leaving it out made a student who only
  // sat lecture papers read "0 sessions completed" with questions, accuracy and
  // a streak beside it - the one number on the page saying they had done nothing.
  // Papers opened but not submitted count as started, never as completed, so the
  // completed figure can never exceed the started one.
  const completedSessions =
    sessions.filter(
      (session) =>
        session.status === "COMPLETED"
    );

  return {
    stats: {
      recallStrength,
      questionsRecalled,
      correctAnswers,
      wrongAnswers,

      weakSpots: activeWeakSpots.length,

      // A real streak requires a per-day activity history;
      // Progress stores only each topic's latest activity date.
      dayStreak: calculateCurrentStreak(activities.map((activity) => activity.activityDate)),
      flashcards: studyCards.length,
      // Uploaded lectures are material, not notes: counting them made an account
      // with two uploads and no notes of its own read "Notes 2".
      notes: studyNotes.filter((note) => String((note as any).subject ?? "") !== "Uploaded material").length,
      subjectsTracked: subjectPerformance.length,
      availableQuestions: questionRecords.filter((question) => question.isActive).length,
    },

    mistakes: mistakeList.slice(0, 5),

    allMistakes: mistakeList,

    subjects: subjectPerformance,

    weakestSubject,

    weakSpots: activeWeakSpots
      .sort((a, b) => b.priority - a.priority)
      .map((spot) => ({
        id: spot.id,
        subject: spot.subject,
        topic: spot.topic,
        accuracy: spot.accuracy,
        mistakeCount: spot.mistakeCount,
        priority: spot.priority,
        lastDetectedAt: spot.lastDetectedAt,
      })),

    sessions: {
      total: sessions.length + lectureSittings.papersStarted,
      completed: completedSessions.length + lectureSittings.papers,
      completedToday: todayActivity?.sessionsCompleted ?? 0,
    },
    activity: activities.sort((a, b) => b.activityDate.localeCompare(a.activityDate)).slice(0, 30).map((activity) => ({
      date: activity.activityDate, questionsAnswered: activity.questionsAnswered,
      correctAnswers: activity.correctAnswers, wrongAnswers: activity.wrongAnswers,
      sessionsCompleted: activity.sessionsCompleted,
    })),
  };
}