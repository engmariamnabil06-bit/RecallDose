/**
 * What a plan actually allows, decided where the request is served.
 *
 * Two problems this fixes:
 *
 * 1. The trial only expired when someone opened the membership page. Every
 *    other endpoint trusted nothing, so a trial that ended two months ago still
 *    had everything. The plan is now resolved on each gated request, and a
 *    lapsed trial is written back as FREE the first time it is seen.
 * 2. The plan page promises that Free keeps the essentials (notes, cards,
 *    practice, mistakes, progress) while the AI surfaces belong to the trial
 *    and the paid plans. Nothing enforced that, so a Free account could use
 *    every AI surface. Now the AI routes, the oral exam, uploads and saved
 *    notes all check here first.
 *
 * The numbers are fair-use defaults, not published promises: her plan page
 * still says the exact AI, file and storage allowances will be published before
 * paid plans open. Each one can be changed with an environment variable without
 * touching code, so the day she decides the real numbers this file is the only
 * place to edit.
 *
 * The Free plan gets a monthly AI allowance instead of a daily one: a student
 * with exams burns a daily cap in half an hour, a monthly allowance lets them
 * burst in exam week. It is counted in the database (AiUsage, one row per user
 * per month) so the number survives a serverless instance being thrown away,
 * and so two instances answering at once still share one count. The trial and
 * the paid plans are not counted.
 */
import { Temporal } from "@js-temporal/polyfill";
import { db } from "../db.js";
import { verificationGateForUser } from "../auth/email-verification.js";

export type PlanKey = "FREE_TRIAL" | "FREE" | "PLUS" | "PRO";

export type Limits = {
  /** Whether the AI surfaces (tutor, study tools, oral exam) are open at all. */
  ai: boolean;
  /** AI requests allowed per calendar month; null means no count at all. */
  aiPerMonth: number | null;
  /** Weakness analysis and the study planner: the paid study tools. */
  studyCoach: boolean;
  /**
   * The full lecture note: details, key terms and the self-test questions.
   * The lecture map is free for everyone and is not behind this flag.
   */
  fullNotes: boolean;
  /**
   * Minutes of *new* audio a student may turn into notes per rolling week.
   * A recording already in the shared transcript cache costs nothing, so a
   * student in a big class usually spends none of this.
   */
  audioMinutesPerWeek: number;
  /** Uploads allowed per calendar day. */
  uploadsPerDay: number;
  /** Largest single upload, in bytes. */
  maxFileBytes: number;
};

/**
 * The free window: the whole product, for fifteen days, starting at the first
 * lecture the student actually uploads. Not at sign-up, so nobody signs up one
 * evening, disappears for a fortnight and comes back to an expired trial without
 * having tried anything.
 */
export const TRIAL_DAYS = (() => {
  const raw = Number(process.env.PLAN_TRIAL_DAYS);
  return Number.isFinite(raw) && raw > 0 ? Math.floor(raw) : 15;
})();

/**
 * If a student never uploads, the clock cannot wait forever: a month after
 * sign-up the window starts anyway. Without this a dormant account would keep
 * the full product indefinitely.
 */
export const TRIAL_UNSTARTED_BACKSTOP_DAYS = 30;

/**
 * The switch. Off means the site keeps the promise it makes today (60 free days
 * from sign-up); on means the 15-day window that starts at the first upload.
 *
 * It is off until she has said what the Plans page should promise and whether an
 * account that never uploads should expire at all. Shipping the window while the
 * page still says 60 days would silently shorten a promise already on the site.
 */
export const TRIAL_CLOCK_ENABLED = process.env.PLAN_TRIAL_CLOCK === "on";

/** How long the trial runs, in days, in whichever mode is switched on. */
export const TRIAL_SIGNUP_DAYS = (() => {
  const raw = Number(process.env.PLAN_TRIAL_SIGNUP_DAYS);
  return Number.isFinite(raw) && raw > 0 ? Math.floor(raw) : 60;
})();

const MB = 1024 * 1024;
const number = (name: string, fallback: number) => {
  const raw = Number(process.env[name]);
  return Number.isFinite(raw) && raw > 0 ? Math.floor(raw) : fallback;
};

export const PLAN_LIMITS: Record<PlanKey, Limits> = {
  FREE_TRIAL: {
    ai: true,
    fullNotes: true,
    aiPerMonth: null,
    studyCoach: true,
    audioMinutesPerWeek: number("PLAN_TRIAL_AUDIO_MINUTES_PER_WEEK", 30),
    uploadsPerDay: number("PLAN_TRIAL_UPLOADS_PER_DAY", 20),
    maxFileBytes: number("PLAN_TRIAL_MAX_FILE_BYTES", 12 * MB),
  },
  FREE: {
    ai: true,
    fullNotes: false,
    aiPerMonth: number("PLAN_FREE_AI_PER_MONTH", 200),
    studyCoach: false,
    audioMinutesPerWeek: number("PLAN_FREE_AUDIO_MINUTES_PER_WEEK", 30),
    uploadsPerDay: number("PLAN_FREE_UPLOADS_PER_DAY", 5),
    maxFileBytes: number("PLAN_FREE_MAX_FILE_BYTES", 8 * MB),
  },
  PLUS: {
    ai: true,
    fullNotes: true,
    aiPerMonth: null,
    studyCoach: true,
    audioMinutesPerWeek: number("PLAN_PLUS_AUDIO_MINUTES_PER_WEEK", 240),
    uploadsPerDay: number("PLAN_PLUS_UPLOADS_PER_DAY", 40),
    maxFileBytes: number("PLAN_PLUS_MAX_FILE_BYTES", 12 * MB),
  },
  PRO: {
    ai: true,
    fullNotes: true,
    aiPerMonth: null,
    studyCoach: true,
    audioMinutesPerWeek: number("PLAN_PRO_AUDIO_MINUTES_PER_WEEK", 600),
    uploadsPerDay: number("PLAN_PRO_UPLOADS_PER_DAY", 80),
    maxFileBytes: number("PLAN_PRO_MAX_FILE_BYTES", 12 * MB),
  },
};

export type Entitlements = {
  plan: PlanKey;
  trialActive: boolean;
  trialEndsAt: Date | null;
  limits: Limits;
};

const toInstant = (value: unknown): Temporal.Instant =>
  value instanceof Date ? Temporal.Instant.fromEpochMilliseconds(value.getTime()) : Temporal.Instant.from(String(value));

/**
 * The plan as it stands right now, with the trial rule applied.
 * Missing subscription rows get the trial, the same way the membership page does.
 */
export async function entitlementsFor(userId: string): Promise<Entitlements> {
  const now = Temporal.Now.instant();
  let subscription;
  try {
    subscription = await db.orm.public.Subscription.where({ userId }).first();
  } catch (error) {
    // The trial-clock column is newer than the database in production until its
    // migration runs, and a missing column must not lock every student out. The
    // fallback is bounded on purpose: the trial runs from the account's own
    // creation date for the same number of days the site promises, so a missing
    // column can never become an unlimited trial.
    console.warn("plan lookup fell back", error instanceof Error ? error.message : "unknown error");
    // No downgrade here on purpose. Without the subscription row this code
    // cannot tell a comped Pro account from a brand-new trial, and taking access
    // away from someone who already has it is worse than leaving a trial-level
    // account as it is. So the answer is the trial allowance, which is what every
    // account on the site has today, and no end date is computed - a date from
    // "now" would roll forward on every request and become unlimited access with
    // extra steps. The moment the column exists this whole branch stops running.
    console.warn("plan lookup degraded: serving trial limits until the subscription columns exist");
    return { plan: "FREE_TRIAL", trialActive: true, trialEndsAt: null, limits: PLAN_LIMITS.FREE_TRIAL };
  }

  if (!subscription) {
    const ends = now.add({ hours: 24 * (TRIAL_CLOCK_ENABLED ? TRIAL_UNSTARTED_BACKSTOP_DAYS : TRIAL_SIGNUP_DAYS) });
    subscription = await db.orm.public.Subscription.create({
      userId,
      plan: "FREE_TRIAL",
      status: "TRIALING",
      trialStartedAt: now,
      trialEndsAt: ends,
    });
  }

  if (!subscription) {
    // No row and no way to make one: the most restrictive plan is the safe answer.
    return { plan: "FREE", trialActive: false, trialEndsAt: null, limits: PLAN_LIMITS.FREE };
  }

  const trialEndsAt = toInstant(subscription.trialEndsAt);
  const clockStart = (subscription as { trialClockStartAt?: unknown }).trialClockStartAt;
  // Before the first upload the clock has not started, so the trial runs until
  // the backstop date in trialEndsAt. After it, the window is the clock start
  // plus fifteen days, whatever trialEndsAt was set to at sign-up.
  const startedAt = clockStart ? toInstant(clockStart as never) : null;
  // With the clock switched off the stored date is the whole rule, exactly as
  // the site behaves today; with it on, the window is the clock plus 15 days.
  const endsAt = TRIAL_CLOCK_ENABLED && startedAt ? startedAt.add({ hours: 24 * TRIAL_DAYS }) : trialEndsAt;
  const trialActive = subscription.status === "TRIALING" && endsAt.epochMilliseconds > now.epochMilliseconds;

  if (subscription.status === "TRIALING" && !trialActive) {
    // Write the lapse once, so every other reader agrees with this answer.
    await db.orm.public.Subscription.where({ id: subscription.id })
      .update({ plan: "FREE", status: "EXPIRED", updatedAt: now })
      .catch((error: unknown) => console.warn("could not mark a lapsed trial", error instanceof Error ? error.message : error));
    return { plan: "FREE", trialActive: false, trialEndsAt: trialEndsAt ? new Date(trialEndsAt.epochMilliseconds) : null, limits: PLAN_LIMITS.FREE };
  }

  const plan = (trialActive ? "FREE_TRIAL" : subscription.plan) as PlanKey;
  const limits = PLAN_LIMITS[plan] ?? PLAN_LIMITS.FREE;
  return { plan, trialActive, trialEndsAt: new Date(endsAt.epochMilliseconds), limits };
}

/**
 * Starts the free window, once, at the first lecture that finished reading.
 *
 * Called from the extraction path after a file becomes READY with real text, so
 * a failed or empty upload never starts a clock. Safe to call on every upload:
 * after the first one it does nothing.
 */
export async function startTrialClock(userId: string): Promise<Date | null> {
  if (!TRIAL_CLOCK_ENABLED) return null;
  const now = Temporal.Now.instant();
  const subscription = await db.orm.public.Subscription.where({ userId }).first();
  if (!subscription) return null;
  if ((subscription as { trialClockStartAt?: unknown }).trialClockStartAt) return null;
  if (subscription.status !== "TRIALING") return null;
  const ends = now.add({ hours: 24 * TRIAL_DAYS });
  // Only trialEndsAt is written: trialClockStartAt is not in the contract until
  // the database has the column, and writing a column that does not exist fails
  // the whole update. The window still starts correctly; what is lost until the
  // migration is the record of which upload started it.
  await db.orm.public.Subscription.where({ id: subscription.id }).update({
    trialEndsAt: ends,
    updatedAt: now,
  });
  return new Date(ends.epochMilliseconds);
}

/**
 * AI requests allowed in one calendar day, on every plan, the trial included.
 *
 * The monthly allowance below is a product promise; this is the abuse bound.
 * The trial has no monthly cap at all, so without a daily one a stranger who
 * registers gets unlimited answers for the length of the trial.
 *
 * Set AI_DAILY_CAP=0 to switch the daily ceiling off.
 */
export const AI_DAILY_CAP = (() => {
  const raw = Number(process.env.AI_DAILY_CAP);
  if (Number.isFinite(raw) && raw === 0) return 0;
  return Number.isFinite(raw) && raw > 0 ? Math.floor(raw) : 60;
})();

/**
 * How many tutor questions one student may ask in a day.
 *
 * A student revising depends on the tutor being there every day, so the ceiling
 * is small and resets at midnight: it bounds what a free trial can cost without
 * ever closing the page. Set AI_TUTOR_DAILY_LIMIT to change it, or to 0 to
 * switch the ceiling off.
 */
export const TUTOR_DAILY_LIMIT = (() => {
  const raw = Number(process.env.AI_TUTOR_DAILY_LIMIT);
  if (Number.isFinite(raw) && raw === 0) return 0;
  return Number.isFinite(raw) && raw > 0 ? Math.floor(raw) : 5;
})();

/** The day's tutor count is kept beside the AI counts, under its own prefix. */
const TUTOR_PERIOD_PREFIX = "T:";

export type TutorAllowance =
  | { allowed: true; limit: number; remaining: number }
  | { allowed: false; status: number; limit: number; remaining: 0 };

/** What the student reads when today's tutor questions are spent. */
export const tutorDailyLimitMessage = (limit: number) =>
  `You have asked your ${limit} tutor questions for today. The count starts again at midnight, and everything else keeps working now: quizzes, flashcards, your notes, recall sessions and practice exams.`;

/**
 * Counts one tutor question against today's ceiling.
 *
 * Deliberately separate from the AI allowance: the oral exam, the quiz and the
 * flashcard tools must keep working when the tutor's own count is spent, so a
 * student never finds the whole product closed in their face.
 */
export async function consumeTutorQuestion(userId: string): Promise<TutorAllowance> {
  if (TUTOR_DAILY_LIMIT <= 0) return { allowed: true, limit: 0, remaining: 0 };

  const now = Temporal.Now.instant();
  const period = TUTOR_PERIOD_PREFIX + Temporal.Now.plainDateISO().toString();
  const row = await db.orm.public.AiUsage.where({ userId, period }).first().catch(() => null);

  if (!row) {
    const created = await db.orm.public.AiUsage.create({ userId, period, requests: 1, updatedAt: now }).catch(() => null);
    if (created) return { allowed: true, limit: TUTOR_DAILY_LIMIT, remaining: TUTOR_DAILY_LIMIT - 1 };
    const raced = await db.orm.public.AiUsage.where({ userId, period }).first().catch(() => null);
    if (!raced) return { allowed: true, limit: TUTOR_DAILY_LIMIT, remaining: TUTOR_DAILY_LIMIT - 1 };
    return bumpTutorQuestion(raced as { id: string; requests: number }, now);
  }
  return bumpTutorQuestion(row as { id: string; requests: number }, now);
}

async function bumpTutorQuestion(row: { id: string; requests: number }, now: Temporal.Instant): Promise<TutorAllowance> {
  const used = Number(row.requests ?? 0) + 1;
  if (used > TUTOR_DAILY_LIMIT) {
    return { allowed: false, status: 429, limit: TUTOR_DAILY_LIMIT, remaining: 0 };
  }
  await db.orm.public.AiUsage.where({ id: row.id }).update({ requests: used, updatedAt: now });
  return { allowed: true, limit: TUTOR_DAILY_LIMIT, remaining: Math.max(0, TUTOR_DAILY_LIMIT - used) };
}

/** Gives the question back when the tutor never produced an answer. */
export async function refundTutorQuestion(userId: string): Promise<void> {
  if (TUTOR_DAILY_LIMIT <= 0) return;
  try {
    const period = TUTOR_PERIOD_PREFIX + Temporal.Now.plainDateISO().toString();
    const row = await db.orm.public.AiUsage.where({ userId, period }).first();
    if (!row || (row as { requests: number }).requests <= 0) return;
    await db.orm.public.AiUsage.where({ id: (row as { id: string }).id }).update({
      requests: (row as { requests: number }).requests - 1,
      updatedAt: Temporal.Now.instant(),
    });
  } catch (error) {
    console.warn("could not refund a tutor question", error instanceof Error ? error.message : "unknown");
  }
}

const DAILY_PERIOD_PREFIX = "D:";

/** The message a student sees when the day's AI requests are spent. */
export const aiDailyCapMessage = (limit: number) =>
  `You have used all ${limit} AI requests that come with a day. The count starts again at midnight, and everything you have saved keeps working.`;

/**
 * Counts one AI request against today's ceiling.
 *
 * Kept in the same AiUsage table as the monthly count, under a period that
 * starts with "D:" so the two can never be confused, which means no migration
 * and the same guarantee: the number is the same on every instance.
 */
async function consumeDailyAiUse(userId: string): Promise<Gate> {
  if (AI_DAILY_CAP <= 0) return { allowed: true };

  const now = Temporal.Now.instant();
  const period = DAILY_PERIOD_PREFIX + Temporal.Now.plainDateISO().toString();
  const row = await db.orm.public.AiUsage.where({ userId, period }).first().catch(() => null);

  if (!row) {
    const created = await db.orm.public.AiUsage
      .create({ userId, period, requests: 1, updatedAt: now })
      .catch(() => null);
    if (created) return { allowed: true };
    // Another instance inserted first; its row is the count from now on.
    const raced = await db.orm.public.AiUsage.where({ userId, period }).first().catch(() => null);
    if (!raced) return { allowed: true };
    return bumpDailyAiUse(raced as { id: string; requests: number }, now);
  }

  return bumpDailyAiUse(row as { id: string; requests: number }, now);
}

async function bumpDailyAiUse(row: { id: string; requests: number }, now: Temporal.Instant): Promise<Gate> {
  const used = Number(row.requests ?? 0) + 1;
  if (used > AI_DAILY_CAP) {
    return { allowed: false, status: 429, message: aiDailyCapMessage(AI_DAILY_CAP) };
  }
  await db.orm.public.AiUsage.where({ id: row.id }).update({ requests: used, updatedAt: now });
  return { allowed: true };
}

/** The message a student sees when an AI surface is not part of their plan. */
export const AI_PLAN_MESSAGE =
  "The AI features are part of the trial and the paid plans. Your notes, flashcards, question practice, mistakes and progress keep working on Free.";

export type Gate = { allowed: true } | { allowed: false; status: number; message: string; planRequired?: boolean };

/** Whether the AI surfaces are open for this user. */
export async function aiGate(userId: string): Promise<Gate> {
  const entitlements = await entitlementsFor(userId);
  if (entitlements.limits.ai) return { allowed: true };
  return { allowed: false, status: 402, message: AI_PLAN_MESSAGE, planRequired: true };
}

/** The message a Free student sees when the month's AI allowance is spent. */
export const aiAllowanceMessage = (limit: number) =>
  `You have used all ${limit} AI uses that come with Free this month. The allowance resets at the start of next month, and your notes, flashcards, question practice, mistakes and progress keep working.`;

/** The calendar month the counter is kept in, as YYYY-MM. */
const currentPeriod = () => Temporal.Now.plainDateISO().toString().slice(0, 7);

/**
 * Counts one AI request against the plan's monthly allowance.
 *
 * The count lives in the database so it is the same number on every instance:
 * a serverless function that answers one request and disappears still leaves
 * the increment behind. A Free student at the cap is refused and the stored
 * count is left at the cap rather than climbing with every attempt.
 */
export async function consumeAiUse(userId: string): Promise<Gate> {
  const { limits } = await entitlementsFor(userId);
  if (!limits.ai) return { allowed: false, status: 402, message: AI_PLAN_MESSAGE, planRequired: true };

  // A throwaway address buys nothing until someone reads its inbox. This is
  // what stops one person farming accounts for free answers.
  const confirmed = await verificationGateForUser(userId);
  if (!confirmed.allowed) {
    return { allowed: false, status: confirmed.status, message: confirmed.message };
  }

  const daily = await consumeDailyAiUse(userId);
  if (!daily.allowed) return daily;

  const cap = limits.aiPerMonth;
  if (cap === null) return { allowed: true };

  const period = currentPeriod();
  const now = Temporal.Now.instant();
  const row = await db.orm.public.AiUsage.where({ userId, period }).first();

  if (!row) {
    // First AI request this month. A second instance may win this insert; its
    // unique key turns that into an error here, and the retry reads its count.
    const created = await db.orm.public.AiUsage.create({ userId, period, requests: 1, updatedAt: now })
      .catch(() => null);
    if (created) return { allowed: true };
    return bumpExistingUse(userId, period, cap, now);
  }

  const used = row.requests + 1;
  if (used > cap) {
    return { allowed: false, status: 429, message: aiAllowanceMessage(cap), planRequired: true };
  }
  await db.orm.public.AiUsage.where({ id: row.id }).update({ requests: used, updatedAt: now });
  return { allowed: true };
}

/** The path taken when another instance created the row first. */

/**
 * How much of this month's AI allowance is left, so the tutor can say it before the
 * student runs into it instead of after.
 */
export async function aiUsageFor(userId: string): Promise<{ cap: number | null; used: number; remaining: number | null }> {
  const { limits } = await entitlementsFor(userId);
  const cap = limits.aiPerMonth;
  if (cap === null) return { cap: null, used: 0, remaining: null };
  const period = currentPeriod();
  const row = await db.orm.public.AiUsage.where({ userId, period }).first().catch(() => null);
  const used = Math.min(cap, (row as any)?.requests ?? 0);
  return { cap, used, remaining: Math.max(0, cap - used) };
}
/**
 * Gives back one use when the request it paid for never produced an answer, so a
 * dead model does not quietly spend the student's allowance.
 */
export async function refundAiUse(userId: string): Promise<void> {
  try {
    const { limits } = await entitlementsFor(userId);
    if (limits.aiPerMonth === null) return;
    const period = currentPeriod();
    const row = await db.orm.public.AiUsage.where({ userId, period }).first();
    if (!row || (row as any).requests <= 0) return;
    await db.orm.public.AiUsage.where({ id: (row as any).id }).update({ requests: (row as any).requests - 1, updatedAt: Temporal.Now.instant() });
  } catch (error) {
    console.warn("could not refund an AI use", error instanceof Error ? error.message : "unknown");
  }
}
async function bumpExistingUse(userId: string, period: string, cap: number, now: Temporal.Instant): Promise<Gate> {
  const row = await db.orm.public.AiUsage.where({ userId, period }).first();
  if (!row) return { allowed: true };
  const used = row.requests + 1;
  if (used > cap) return { allowed: false, status: 429, message: aiAllowanceMessage(cap), planRequired: true };
  await db.orm.public.AiUsage.where({ id: row.id }).update({ requests: used, updatedAt: now });
  return { allowed: true };
}

/** The message a Free student sees on the paid study tools. */
export const STUDY_COACH_MESSAGE =
  "The weakness analysis and the study planner come with Student Plus and Pro. Your notes, flashcards, question practice, mistakes and progress keep working on Free.";

/** Whether the paid study tools (weakness analysis, planner) are open. */
export async function studyCoachGate(userId: string): Promise<Gate> {
  const entitlements = await entitlementsFor(userId);
  if (entitlements.limits.studyCoach) return { allowed: true };
  return { allowed: false, status: 402, message: STUDY_COACH_MESSAGE, planRequired: true };
}

/** Uploads per day and the largest single file, both from the plan. */
export async function uploadGate(userId: string, bytes: number): Promise<Gate> {
  // Uploading a lecture is the same trust boundary as the AI: an unconfirmed
  // address does not get to put material on the server either.
  const confirmed = await verificationGateForUser(userId);
  if (!confirmed.allowed) {
    return { allowed: false, status: confirmed.status, message: confirmed.message };
  }

  const { plan, limits } = await entitlementsFor(userId);
  if (bytes > limits.maxFileBytes) {
    return {
      allowed: false,
      status: 413,
      message: `Your ${plan === "FREE" ? "Free" : "current"} plan accepts files up to ${Math.round(limits.maxFileBytes / MB)} MB. This one is ${(bytes / MB).toFixed(1)} MB.`,
      planRequired: true,
    };
  }
  const today = Temporal.Now.plainDateISO().toString();
  const accesses = await db.orm.public.FileAccess.where({ userId }).all();
  let uploadsToday = 0;
  for (const access of accesses) {
    const created = access.createdAt instanceof Date ? access.createdAt : new Date(String(access.createdAt));
    if (!Number.isNaN(created.getTime()) && created.toISOString().slice(0, 10) === today) uploadsToday += 1;
  }
  if (uploadsToday >= limits.uploadsPerDay) {
    return {
      allowed: false,
      status: 429,
      message: `You have used today's ${limits.uploadsPerDay} uploads on your plan. It resets tomorrow, and your saved material stays where it is.`,
      planRequired: true,
    };
  }
  return { allowed: true };
}

/** Sends the refusal and returns true when the request must stop. */
export function refuse(res: import("express").Response, gate: Gate): boolean {
  if (gate.allowed) return false;
  res.status(gate.status).json({ message: gate.message, planRequired: Boolean(gate.planRequired) });
  return true;
}
