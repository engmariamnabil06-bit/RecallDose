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
 * Known limit: there is no row anywhere that records an AI request, so a per-day
 * AI quota cannot be counted honestly yet. AI is therefore gated by plan, with
 * the existing per-minute limiter for bursts. A daily counter needs a small
 * table (an additive migration) and is the next step, not something to fake
 * with an in-memory counter that resets with every serverless instance.
 */
import { Temporal } from "@js-temporal/polyfill";
import { db } from "../db.js";

export type PlanKey = "FREE_TRIAL" | "FREE" | "PLUS" | "PRO";

export type Limits = {
  /** Whether the AI surfaces (tutor, study tools, oral exam) are open at all. */
  ai: boolean;
  /** Uploads allowed per calendar day. */
  uploadsPerDay: number;
  /** Largest single upload, in bytes. */
  maxFileBytes: number;
  /** Saved notes allowed in total. */
  savedNotes: number;
};

const MB = 1024 * 1024;
const number = (name: string, fallback: number) => {
  const raw = Number(process.env[name]);
  return Number.isFinite(raw) && raw > 0 ? Math.floor(raw) : fallback;
};

export const PLAN_LIMITS: Record<PlanKey, Limits> = {
  FREE_TRIAL: {
    ai: true,
    uploadsPerDay: number("PLAN_TRIAL_UPLOADS_PER_DAY", 20),
    maxFileBytes: number("PLAN_TRIAL_MAX_FILE_BYTES", 12 * MB),
    savedNotes: number("PLAN_TRIAL_SAVED_NOTES", 500),
  },
  FREE: {
    ai: false,
    uploadsPerDay: number("PLAN_FREE_UPLOADS_PER_DAY", 5),
    maxFileBytes: number("PLAN_FREE_MAX_FILE_BYTES", 8 * MB),
    savedNotes: number("PLAN_FREE_SAVED_NOTES", 100),
  },
  PLUS: {
    ai: true,
    uploadsPerDay: number("PLAN_PLUS_UPLOADS_PER_DAY", 40),
    maxFileBytes: number("PLAN_PLUS_MAX_FILE_BYTES", 12 * MB),
    savedNotes: number("PLAN_PLUS_SAVED_NOTES", 1000),
  },
  PRO: {
    ai: true,
    uploadsPerDay: number("PLAN_PRO_UPLOADS_PER_DAY", 80),
    maxFileBytes: number("PLAN_PRO_MAX_FILE_BYTES", 12 * MB),
    savedNotes: number("PLAN_PRO_SAVED_NOTES", 3000),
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
  let subscription = await db.orm.public.Subscription.where({ userId }).first();

  if (!subscription) {
    const ends = now.add({ hours: 60 * 24 });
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
  const trialActive = subscription.status === "TRIALING" && trialEndsAt.epochMilliseconds > now.epochMilliseconds;

  if (subscription.status === "TRIALING" && !trialActive) {
    // Write the lapse once, so every other reader agrees with this answer.
    await db.orm.public.Subscription.where({ id: subscription.id })
      .update({ plan: "FREE", status: "EXPIRED", updatedAt: now })
      .catch((error: unknown) => console.warn("could not mark a lapsed trial", error instanceof Error ? error.message : error));
    return { plan: "FREE", trialActive: false, trialEndsAt: trialEndsAt ? new Date(trialEndsAt.epochMilliseconds) : null, limits: PLAN_LIMITS.FREE };
  }

  const plan = (trialActive ? "FREE_TRIAL" : subscription.plan) as PlanKey;
  const limits = PLAN_LIMITS[plan] ?? PLAN_LIMITS.FREE;
  return { plan, trialActive, trialEndsAt: trialEndsAt ? new Date(trialEndsAt.epochMilliseconds) : null, limits };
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

/** Uploads per day and the largest single file, both from the plan. */
export async function uploadGate(userId: string, bytes: number): Promise<Gate> {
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

/** How many notes a plan may keep. */
export async function noteGate(userId: string): Promise<Gate> {
  const { plan, limits } = await entitlementsFor(userId);
  const notes = await db.orm.public.StudyNote.where({ userId }).all();
  if (notes.length >= limits.savedNotes) {
    return {
      allowed: false,
      status: 402,
      message: `Your plan keeps up to ${limits.savedNotes} saved notes. Delete one you no longer need, or move to a plan with more room when paid plans open.`,
      planRequired: plan === "FREE",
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
