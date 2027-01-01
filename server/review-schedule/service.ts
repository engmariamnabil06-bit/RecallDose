import { Temporal } from "@js-temporal/polyfill";
import { db } from "../db.js";
import { listExamDates } from "../planner/service.js";
import { MISTAKE_COLUMNS, QUESTION_COLUMNS } from "../db-columns.js";

const REVIEW_INTERVAL_DAYS = [1, 3, 7, 14, 30];

/**
 * Transparent, deterministic review schedule based on saved mistakes.
 * Uses existing Mistake fields, so no database schema migration is required.
 * reviewCount selects the next interval; createdAt is the schedule anchor.
 */
export async function buildReviewSchedule(userId: string) {
  const now = Temporal.Now.instant();
  const today = now.toString().slice(0, 10);
  const mistakes = await db.orm.public.Mistake.select(...MISTAKE_COLUMNS)
    .where({ userId, resolved: false })
    .all();

  // A real exam date changes what "later" means. With one saved, no review is
  // scheduled after the day before the exam: the remaining reviews are pulled
  // forward and spread over the days that are actually left.
  const savedExams = await listExamDates(userId);
  const nextExam = savedExams.find((row) => row.examDate >= today) ?? null;
  const daysToExam = nextExam
    ? Math.max(0, Math.round((Date.parse(nextExam.examDate + "T00:00:00Z") - Date.parse(today + "T00:00:00Z")) / 86_400_000))
    : null;
  const lastUsefulDay = nextExam
    ? Temporal.Instant.from(nextExam.examDate + "T00:00:00Z").subtract({ hours: 24 })
    : null;

  const items = await Promise.all(mistakes.map(async (mistake) => {
    const question = await db.orm.public.Question.select(...QUESTION_COLUMNS)
      .where({ id: mistake.questionId })
      .first();
    const intervalDays = REVIEW_INTERVAL_DAYS[
      Math.min(Math.max(mistake.reviewCount ?? 0, 0), REVIEW_INTERVAL_DAYS.length - 1)
    ];
    const createdAt = Temporal.Instant.from(
      new Date(String(mistake.updatedAt)).toISOString()
    );
    let dueAt = createdAt.add({ hours: intervalDays * 24 });
    let pulledForward = false;
    let effectiveIntervalDays = intervalDays;
    if (lastUsefulDay && dueAt.epochMilliseconds > lastUsefulDay.epochMilliseconds) {
      // Spread what is left: with two reviews left before the exam, each one gets
      // a third of the remaining days rather than waiting a full fortnight.
      const slotsLeft = Math.max(1, REVIEW_INTERVAL_DAYS.length - (mistake.reviewCount ?? 0));
      const compressedDays = Math.max(1, Math.floor((daysToExam ?? 1) / slotsLeft));
      const compressed = now.add({ hours: compressedDays * 24 });
      dueAt = compressed.epochMilliseconds > lastUsefulDay.epochMilliseconds ? lastUsefulDay : compressed;
      pulledForward = true;
      effectiveIntervalDays = compressedDays;
    }
    const dueInHours = Math.ceil(
      Number(dueAt.epochMilliseconds - now.epochMilliseconds) / 3_600_000
    );
    return {
      mistakeId: mistake.id,
      questionId: mistake.questionId,
      questionText: question?.text ?? "Question no longer available",
      subject: question?.subject ?? "Uncategorized",
      topic: question?.topic ?? "General review",
      reviewCount: mistake.reviewCount ?? 0,
      intervalDays: effectiveIntervalDays,
      plannedIntervalDays: intervalDays,
      pulledForward,
      dueAt: dueAt.toString(),
      dueInHours,
      status: dueInHours <= 0 ? "DUE" : "UPCOMING",
    };
  }));

  items.sort((a, b) => a.dueInHours - b.dueInHours);
  return {
    generatedAt: now.toString(),
    examDate: nextExam?.examDate ?? null,
    examTitle: nextExam?.title ?? null,
    daysToExam,
    pulledForwardCount: items.filter((item) => item.pulledForward).length,
    dueCount: items.filter((item) => item.status === "DUE").length,
    upcomingCount: items.filter((item) => item.status === "UPCOMING").length,
    items,
  };
}

/** Records that the learner has revisited this mistake and advances its interval. */
export async function recordMistakeReview(userId: string, mistakeId: string) {
  const mistake = await db.orm.public.Mistake.select(...MISTAKE_COLUMNS).where({ id: mistakeId }).first();
  if (!mistake || mistake.userId !== userId) {
    throw new Error("Review item not found");
  }
  if (mistake.resolved) {
    return { id: mistake.id, resolved: true, reviewCount: mistake.reviewCount };
  }
  const now = Temporal.Now.instant();
  const today = now.toString().slice(0, 10);
  const lastDay = (mistake as any).lastReviewedAt
    ? String((mistake as any).lastReviewedAt).slice(0, 10)
    : null;
  // The rule the page states: two correct answers on two different days. Two in
  // the same sitting is one memory, not two.
  const reviewDays = ((mistake as any).reviewDays ?? 0) + (lastDay === today ? 0 : 1);
  const resolved = reviewDays >= 2;
  const updated = await db.orm.public.Mistake.where({ id: mistakeId }).update({
    reviewCount: (mistake.reviewCount ?? 0) + 1,
    reviewDays,
    lastReviewedAt: now,
    resolved,
    updatedAt: now,
  });
  if (!updated) {
    throw new Error("Review item could not be updated");
  }
  return { id: updated.id, resolved: updated.resolved, reviewCount: updated.reviewCount };
}
