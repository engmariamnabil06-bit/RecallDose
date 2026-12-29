/**
 * How much new audio a student may turn into notes, and how much is left.
 *
 * The limit is minutes, not lectures, because a student's week is minutes: ten
 * five-minute snippets and one fifty-minute lecture are the same amount of work
 * for the transcriber, and pretending otherwise invites splitting a lecture into
 * pieces to get around the cap.
 *
 * A lecture that is already in the shared cache does not touch this at all. The
 * student pays nothing for a recording the platform has already transcribed,
 * which is the whole point of the cache: the second student in a class is free.
 */
import { db } from "../db.js";
import { entitlementsFor, PLAN_LIMITS } from "../plans/entitlements.js";

export type AudioBudget = {
  /** Minutes allowed in a rolling week. */
  limitMinutes: number;
  usedMinutes: number;
  remainingMinutes: number;
  /** True when the student has already used their week's new audio. */
  exhausted: boolean;
};

const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

/** The week's allowance as it stands right now. */
export async function audioBudget(userId: string): Promise<AudioBudget> {
  const { plan } = await entitlementsFor(userId);
  const limitMinutes = PLAN_LIMITS[plan].audioMinutesPerWeek;
  const since = new Date(Date.now() - WEEK_MS);
  let usedSeconds = 0;
  try {
    const rows = await db.orm.public.LectureNote.where({ userId }).orderBy("createdAt", "desc").limit(100);
    usedSeconds = (rows ?? [])
      .filter((row: any) => new Date(row.createdAt).getTime() >= since.getTime())
      .reduce((total: number, row: any) => total + (Number(row.countedSeconds) || 0), 0);
  } catch {
    usedSeconds = 0;
  }
  const usedMinutes = Math.round(usedSeconds / 60);
  return {
    limitMinutes,
    usedMinutes,
    remainingMinutes: Math.max(0, limitMinutes - usedMinutes),
    exhausted: usedMinutes >= limitMinutes,
  };
}

/**
 * Whether a lecture of this length can be transcribed now.
 *
 * A recording longer than the whole weekly allowance is refused with the number
 * rather than silently half-processed.
 */
export async function audioAllowance(userId: string, seconds: number): Promise<{ ok: true } | { ok: false; message: string }> {
  const budget = await audioBudget(userId);
  const minutes = Math.ceil(seconds / 60);
  if (budget.remainingMinutes <= 0) {
    return {
      ok: false,
      message: `خلصت دقايق الصوت الجديدة بتاعتك الأسبوع ده (${budget.limitMinutes} دقيقة). بيتجددوا تاني بعد ٧ أيام، وأي محاضرة موجودة عندنا بالفعل مش بتتحسب عليك.`,
    };
  }
  if (minutes > budget.remainingMinutes) {
    return {
      ok: false,
      message: `المحاضرة دي ${minutes} دقيقة، وفاضلك ${budget.remainingMinutes} دقيقة بس من ${budget.limitMinutes} في الأسبوع. ارفعي جزء منها، أو استني التجديد.`,
    };
  }
  return { ok: true };
}

/** Writes down what this note actually cost the student, in seconds of new audio. */
export async function recordAudioUse(userId: string, id: string, seconds: number): Promise<void> {
  try {
    await db.orm.public.LectureNote.where({ id, userId }).update({ countedSeconds: Math.max(0, Math.round(seconds)) });
  } catch {
    // A note that is saved without its count is still a usable note.
  }
}
