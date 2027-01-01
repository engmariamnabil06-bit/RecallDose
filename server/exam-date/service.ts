/**
 * How big today's dose should be, given a real exam date.
 *
 * The date is not a deadline, it is a divisor: what is left of the subject,
 * divided by the days that are actually left. Nothing here guesses at how much
 * a student can do in a day, so the only pressure on the page is arithmetic.
 *
 * With no exam date saved nothing changes: the dose keeps the size it has
 * always had, and this module returns a null outlook.
 */
import { Temporal } from "@js-temporal/polyfill";
import { db } from "../db.js";
import { listExamDates } from "../planner/service.js";
import { buildReviewSchedule } from "../review-schedule/service.js";
import { QUESTION_COLUMNS } from "../db-columns.js";

export const MIN_DOSE = 5;
export const MAX_DOSE = 40;

/** The three days the page uses to show what the date does to the dose. */
const OUTLOOK_DAYS = [1, 8, 15];

export type DoseRow = { day: number; date: string; dose: number };

export type DoseOutlook = {
  examDate: string | null;
  title: string | null;
  subject: string | null;
  /** Days from today to the exam. 0 means the exam is today. */
  daysLeft: number | null;
  /** How long the student has had the date saved, for the day-x-of-y hairline. */
  spanDays: number | null;
  dayNumber: number | null;
  /** Today's dose, or null when no exam date is saved. */
  todayDose: number | null;
  rows: DoseRow[];
  /** Questions left in the subject, and how many are still unanswered. */
  remaining: number;
  /** True when the arithmetic asks for more than one day can carry. */
  capped: boolean;
  /** Reviews that were due before today and are still open. */
  late: number;
};

export const emptyOutlook: DoseOutlook = {
  examDate: null,
  title: null,
  subject: null,
  daysLeft: null,
  spanDays: null,
  dayNumber: null,
  todayDose: null,
  rows: [],
  remaining: 0,
  capped: false,
  late: 0,
};

/**
 * The whole rule, in one place so it can be read and tested: what is left,
 * divided by the days that are left, never smaller than a short session and
 * never larger than a sitting anyone would actually finish.
 */
export function doseFor(remaining: number, daysLeft: number): number {
  const days = Math.max(1, daysLeft);
  const raw = Math.ceil(Math.max(0, remaining) / days);
  return Math.min(MAX_DOSE, Math.max(MIN_DOSE, raw));
}

const DAY_MS = 86_400_000;
const dayNumber = (date: string) => Date.parse(date + "T00:00:00Z");
const addDays = (date: string, days: number) => Temporal.PlainDate.from(date).add({ days }).toString();

export function todayInCairo(): string {
  return Temporal.Now.instant().toZonedDateTimeISO("Africa/Cairo").toPlainDate().toString();
}

export async function doseOutlook(userId: string, today = todayInCairo()): Promise<DoseOutlook> {
  const saved = await listExamDates(userId);
  const next = saved.find((row) => row.examDate >= today) ?? null;

  // Late reviews are a fact about today, not about the exam, so they are read
  // whether or not a date is saved.
  const schedule = await buildReviewSchedule(userId);
  const late = schedule.items.filter((item) => item.status === "DUE" && item.dueAt.slice(0, 10) < today).length;

  if (!next) return { ...emptyOutlook, late };

  const subject = String(next.subject ?? "").trim();
  const daysLeft = Math.max(0, Math.round((dayNumber(next.examDate) - dayNumber(today)) / DAY_MS));

  const [questions, progress, dates] = await Promise.all([
    db.orm.public.Question.select(...QUESTION_COLUMNS).where({ isActive: true }).all(),
    db.orm.public.Progress.where({ userId }).all(),
    db.orm.public.ExamDate.where({ userId, examDate: next.examDate }).all(),
  ]);

  const inSubject = (value: unknown) => !subject || String(value ?? "").trim() === subject;
  const pool = questions.filter((question) => question.reviewStatus === "APPROVED" && inSubject(question.subject));
  const covered = progress
    .filter((row) => inSubject(row.subject))
    .reduce((sum, row) => sum + (row.questionsSolved ?? 0), 0);
  const remaining = Math.max(0, pool.length - covered);

  const todayDose = doseFor(remaining, daysLeft);
  const rawToday = Math.ceil(remaining / Math.max(1, daysLeft));

  const rows: DoseRow[] = OUTLOOK_DAYS
    .filter((day) => daysLeft === 0 || day <= daysLeft + 1)
    .map((day) => ({
      day,
      date: addDays(today, day - 1),
      dose: doseFor(remaining, Math.max(1, daysLeft - (day - 1))),
    }));

  // The hairline needs the span the student actually has the date for, which is
  // the day it was saved rather than an invented start.
  const savedAt = dates[0]?.createdAt ? new Date(String(dates[0].createdAt)).toISOString().slice(0, 10) : today;
  const spanDays = Math.max(0, Math.round((dayNumber(next.examDate) - dayNumber(savedAt)) / DAY_MS));
  const dayNumberNow = spanDays > 0 ? Math.min(spanDays + 1, Math.max(1, spanDays - daysLeft + 1)) : null;

  return {
    examDate: next.examDate,
    title: next.title ?? null,
    subject: next.subject ?? null,
    daysLeft,
    spanDays: spanDays > 0 ? spanDays + 1 : null,
    dayNumber: dayNumberNow,
    todayDose,
    rows,
    remaining,
    capped: rawToday > MAX_DOSE,
    late,
  };
}
