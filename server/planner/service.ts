/**
 * A study plan built only from what the app knows: the mistakes still open and
 * when each one is due for review, the weak topics from the weakness report,
 * and the days left before the exam the student names.
 *
 * There is no exam-date field in the database, so the date is passed in from the
 * page each time. With no date the plan covers the next seven days.
 *
 * Re-planning is the point: the plan is derived fresh on every request, so a
 * day the student misses is not a day they owe. Overdue review items stay due
 * and land at the top of today, and the remaining work is spread over the days
 * that are actually left.
 */
import { Temporal } from "@js-temporal/polyfill";
import { db } from "../db.js";
import { buildReviewSchedule } from "../review-schedule/service.js";
import { weaknessReport } from "../weakness/service.js";

export type PlanBlock = { subject: string; topic: string; why: string };

export type PlanDay = {
  date: string;
  label: string;
  reviewItems: number;
  blocks: PlanBlock[];
  minutes: number;
};

export type StudyPlan = {
  generatedAt: string;
  examDate: string | null;
  daysLeft: number | null;
  horizonDays: number;
  days: PlanDay[];
  notes: string[];
  gaps: string[];
};

const DAY_MS = 24 * 60 * 60 * 1000;
const MAX_HORIZON = 60;

const dateOnly = (date: Date): string => date.toISOString().slice(0, 10);

const label = (date: Date, today: Date): string => {
  const days = Math.round((new Date(dateOnly(date)).getTime() - new Date(dateOnly(today)).getTime()) / DAY_MS);
  if (days === 0) return "Today";
  if (days === 1) return "Tomorrow";
  return date.toLocaleDateString("en-GB", { weekday: "long" });
};

export async function listExamDates(userId: string): Promise<Array<{ examDate: string; title: string | null; subject: string | null }>> {
  const rows = await db.orm.public.ExamDate.where({ userId }).all();
  return rows
    .map((row) => ({ examDate: row.examDate, title: row.title ?? null, subject: row.subject ?? null }))
    .sort((a, b) => a.examDate.localeCompare(b.examDate));
}

/** Saves the student's exam date, so the plan survives a reload. */
export async function saveExamDate(userId: string, examDate: string, title?: string | null, subject?: string | null) {
  const now = Temporal.Now.instant();
  const existing = await db.orm.public.ExamDate.where({ userId, examDate }).first();
  if (existing) {
    await db.orm.public.ExamDate.where({ id: existing.id }).update({ title: title ?? existing.title, subject: subject ?? existing.subject, updatedAt: now });
    return;
  }
  await db.orm.public.ExamDate.create({ userId, examDate, title: title ?? null, subject: subject ?? null, updatedAt: now });
}

export async function deleteExamDate(userId: string, examDate: string) {
  const existing = await db.orm.public.ExamDate.where({ userId, examDate }).first();
  if (existing) await db.orm.public.ExamDate.where({ id: existing.id }).delete();
}

/** The next exam the student has saved, if any. */
async function nextSavedExam(userId: string, now: Date): Promise<string | null> {
  const today = dateOnly(now);
  const dates = await listExamDates(userId);
  return dates.find((row) => row.examDate >= today)?.examDate ?? null;
}

export async function studyPlan(userId: string, examDate?: string | null, now = new Date()): Promise<StudyPlan> {
  const requested = examDate ?? await nextSavedExam(userId, now);
  const [schedule, weakness] = await Promise.all([
    buildReviewSchedule(userId),
    weaknessReport(userId, now),
  ]);

  const due = schedule.items.filter((item) => item.status === "DUE");
  const upcoming = schedule.items.filter((item) => item.status === "UPCOMING");

  // Review work is grouped by topic so a day reads as "these topics", not as a
  // list of question ids.
  const reviewByTopic = new Map<string, { subject: string; topic: string; count: number; overdue: boolean }>();
  for (const item of [...due, ...upcoming]) {
    const id = item.subject + "||" + item.topic;
    const row = reviewByTopic.get(id) ?? { subject: item.subject, topic: item.topic, count: 0, overdue: false };
    row.count += 1;
    if (item.status === "DUE") row.overdue = true;
    reviewByTopic.set(id, row);
  }
  const reviewTopics = [...reviewByTopic.values()].sort((a, b) => Number(b.overdue) - Number(a.overdue) || b.count - a.count);

  const weakBlocks: PlanBlock[] = weakness.nextUp.map((item) => ({
    subject: item.subject,
    topic: item.topic,
    why: item.why,
  }));
  // A topic that is both weak and carrying reviews should not be planned twice.
  const queued = new Set(weakBlocks.map((block) => block.subject + "||" + block.topic));
  for (const row of reviewTopics) {
    const id = row.subject + "||" + row.topic;
    if (queued.has(id)) continue;
    weakBlocks.push({
      subject: row.subject,
      topic: row.topic,
      why: row.count + " question" + (row.count === 1 ? "" : "s") + " due for review" + (row.overdue ? " (overdue)" : ""),
    });
    queued.add(id);
  }

  const parsedExam = requested && /^\d{4}-\d{2}-\d{2}$/.test(requested) ? new Date(requested + "T00:00:00Z") : null;
  const validExam = parsedExam && !Number.isNaN(parsedExam.getTime()) && parsedExam.getTime() >= new Date(dateOnly(now)).getTime() ? parsedExam : null;
  const daysLeft = validExam ? Math.round((validExam.getTime() - new Date(dateOnly(now)).getTime()) / DAY_MS) : null;
  const horizon = Math.min(MAX_HORIZON, Math.max(1, daysLeft === null ? 7 : daysLeft + 1));

  // Reviews land on the day they are actually due. Before this, every due item
  // was piled onto today and every later day was hard-coded to zero, so the week
  // strip was one spike and six blanks and "Reviewed this week" read 0 for a
  // student whose reviews were all still ahead of them.
  const reviewsByDate = new Map<string, number>();
  for (const item of upcoming) {
    const day = dateOnly(new Date(item.dueAt));
    reviewsByDate.set(day, (reviewsByDate.get(day) ?? 0) + 1);
  }

  const days: PlanDay[] = [];
  let cursor = 0;
  for (let offset = 0; offset < horizon; offset += 1) {
    const date = new Date(new Date(dateOnly(now)).getTime() + offset * DAY_MS);
    const blocks: PlanBlock[] = [];
    if (cursor < weakBlocks.length) {
      blocks.push(weakBlocks[cursor]);
      cursor += 1;
    } else if (weakBlocks.length > 0) {
      // Every topic has had a day; keep going round so the days before the exam
      // still have work, and say that it is a second pass rather than new ground.
      const again = weakBlocks[cursor % weakBlocks.length];
      blocks.push({ subject: again.subject, topic: again.topic, why: "second pass: " + again.why });
      cursor += 1;
    }
    // Days left over after every weak topic has had a day go back to reviews.
    if (cursor >= weakBlocks.length && reviewTopics.length > 0 && offset === 0) {
      const row = reviewTopics[0];
      if (!blocks.some((block) => block.subject === row.subject && block.topic === row.topic)) {
        blocks.push({ subject: row.subject, topic: row.topic, why: "clear the review queue" });
      }
    }
    // Today carries everything already due, including what is overdue, because
    // that is the work that cannot wait. Later days carry what falls due on them.
    const reviewItems = offset === 0
      ? due.length + (reviewsByDate.get(dateOnly(date)) ?? 0)
      : (reviewsByDate.get(dateOnly(date)) ?? 0);
    days.push({
      date: dateOnly(date),
      label: label(date, now),
      reviewItems,
      blocks,
      minutes: Math.min(90, 20 + blocks.length * 25 + reviewItems * 3),
    });
  }

  const notes: string[] = [];
  notes.push("The plan is rebuilt from today every time you open it, so a day you missed does not pile up: overdue reviews stay at the top of today and the rest spreads over the days that are left.");
  if (validExam && daysLeft !== null) notes.push(daysLeft === 0 ? "Your exam is today, so this is the last pass." : daysLeft + " day" + (daysLeft === 1 ? "" : "s") + " until your exam on " + dateOnly(validExam) + ".");
  else notes.push("No exam date is set, so this covers the next seven days. Set a date and the plan spreads over the days you actually have.");

  const gaps: string[] = [];
  if (due.length === 0 && weakness.nextUp.length === 0) {
    gaps.push("There is nothing to plan yet: no mistake is due for review and no topic has enough answers to be called weak. Answer a practice set first.");
  }
  // The same sentence used to appear twice in two wordings, once as a note and
  // once as a gap. The note above already says it, so the gap is not repeated.

  return {
    generatedAt: now.toISOString(),
    examDate: validExam ? dateOnly(validExam) : null,
    daysLeft,
    horizonDays: horizon,
    days,
    notes,
    gaps,
  };
}
