/**
 * The daily review of what the tutor told students.
 *
 * Two jobs. Every tutor answer is written down so the owner can read a random
 * sample of the day, and any question that touches a dose, the direction of an
 * effect or a drug interaction is marked so it sits at the top of her list with
 * the question and the answer beside it.
 *
 * No names: the review reads a short pseudonym derived from the user id, never
 * the address or the profile. Rows go into the existing AiEngineEvent log, which
 * already carries a user id and a free-form metadata column, so no table has to
 * be added to a database that only a deploy may touch.
 *
 * Nothing here throws: a missing row must never turn a working answer into an
 * error for the student.
 */
import crypto from "node:crypto";
import { Temporal } from "@js-temporal/polyfill";
import { db } from "../db.js";

export type ReviewReason = "dose" | "direction" | "interaction";

/** A stated amount: 5 mg, 10 mcg/kg, 2 ml, "جرعة", "ملغ". */
const DOSE = /(?:\d+(?:[.,]\d+)?\s?(?:mg|mcg|µg|ug|gm|g|ml|iu|units?|mmol|meq|mg\/kg|mcg\/kg|mg\/day|g\/day)\b)|(?:\bجرع[ةه]\b|\bملغ\b|\bمجم\b|\bميكروجرام\b|\bوحد[ةه]\s?دولي)/i;

/** A direction of effect: the class of statement that produced the wrong answer. */
const DIRECTION = /(?:\b(?:increas|decreas|rais|lower|elevat|reduc|augment|inhibit|block|stimulat|suppress|enhanc|impair|agonist|antagonist|up-?regulat|down-?regulat|vasodilat|vasoconstrict|bronchodilat|bronchoconstrict)\w*\b)|(?:يزيد|بيزيد|زيادة|يقلل|بتقلل|بيقلل|نقص|ينقص|يرفع|بيرفع|يخفض|بيخفض|يحفز|بيحفز|يثبط|بيثبط|ناهض|مضاد|يوسع|يضيق)/i;

/** Drug interaction wording, in either language. */
const INTERACTION = /(?:\binteract\w*|\bco-?admin\w*|\bcombined with\b|\btaken with\b|\bwith (?:warfarin|aspirin|metformin|digoxin|insulin|heparin|clopidogrel|ssris?)\b|\bcontraindicat\w*)|(?:تداخل|مع بعض|مع استخدام|مع أدوية|بيتعارض)/i;

export function reviewReasons(question: string, answer: string): ReviewReason[] {
  const text = `${question}\n${answer}`;
  const reasons: ReviewReason[] = [];
  if (DOSE.test(text)) reasons.push("dose");
  if (DIRECTION.test(question)) reasons.push("direction");
  if (INTERACTION.test(text)) reasons.push("interaction");
  return reasons;
}

/** The day key the rows are filed under, in the student's own calendar. */
export function reviewDay(now: Temporal.Instant = Temporal.Now.instant()): string {
  return now.toZonedDateTimeISO("Africa/Cairo").toPlainDate().toString();
}

/** A stable short name for a student: the same every day, and not their identity. */
export function pseudonymFor(userId: string): string {
  return "student-" + crypto.createHash("sha256").update(`recalldose-review:${userId}`).digest("hex").slice(0, 6);
}

const KIND_FLAG = "ai-review-flagged";
const KIND_ANSWER = "ai-review-answer";

export type TutorTurn = {
  userId: string;
  mode: string;
  question: string;
  answer: string;
  engine?: string;
  generalAnswer?: boolean;
};

/**
 * Writes one answered tutor turn. Flagged turns go under their own reason so the
 * review can read them with an exact lookup, and every turn is also filed as an
 * answer so the sample is drawn from everything that was actually said.
 */
export async function recordTutorTurn(turn: TutorTurn): Promise<void> {
  const question = turn.question.slice(0, 4000);
  const answer = turn.answer.slice(0, 6000);
  if (!answer.trim()) return;
  const reasons = reviewReasons(question, answer);
  const day = reviewDay();
  const metadata = JSON.stringify({
    day,
    mode: turn.mode,
    question,
    answer,
    reasons,
    engine: turn.engine ?? null,
    general: Boolean(turn.generalAnswer),
  });
  const base = {
    fromEngine: "ai-tutor",
    toEngine: (turn.engine ?? "general model").slice(0, 120),
    userId: turn.userId,
    metadata,
    createdAt: Temporal.Now.instant(),
  };
  try {
    if (reasons.length) {
      await db.orm.public.AiEngineEvent.create({ ...base, reason: `${KIND_FLAG}|${day}` });
    }
    await db.orm.public.AiEngineEvent.create({ ...base, reason: `${KIND_ANSWER}|${day}` });
  } catch (error) {
    console.warn("Could not write the tutor review row.", error instanceof Error ? error.message.slice(0, 160) : "unknown error");
  }
}

export type ReviewRow = {
  at: string;
  student: string;
  mode: string;
  reasons: ReviewReason[];
  question: string;
  answer: string;
  engine: string | null;
  general: boolean;
};

function toRow(event: { createdAt?: unknown; userId?: string | null; toEngine?: string; metadata?: string | null }): ReviewRow | null {
  try {
    const parsed = JSON.parse(event.metadata || "{}") as Record<string, unknown>;
    const createdAt = event.createdAt as { toString?: () => string } | string;
    const at = typeof createdAt === "string" ? createdAt : createdAt?.toString?.() ?? "";
    return {
      at,
      student: pseudonymFor(String(event.userId ?? "")),
      mode: String(parsed.mode ?? "tutor"),
      reasons: Array.isArray(parsed.reasons) ? (parsed.reasons as ReviewReason[]) : [],
      question: String(parsed.question ?? ""),
      answer: String(parsed.answer ?? ""),
      engine: typeof parsed.engine === "string" ? parsed.engine : event.toEngine ?? null,
      general: Boolean(parsed.general),
    };
  } catch {
    return null;
  }
}

/**
 * One day of review: everything that was marked, and a random sample of the day's
 * answers drawn from all of them, so a quiet day still shows what the tutor is
 * telling students.
 */
export async function readReview(day: string, sampleSize = 20): Promise<{ day: string; flagged: ReviewRow[]; sample: ReviewRow[]; answered: number }> {
  const flaggedEvents = await db.orm.public.AiEngineEvent.where({ reason: `${KIND_FLAG}|${day}` }).all();
  const answerEvents = await db.orm.public.AiEngineEvent.where({ reason: `${KIND_ANSWER}|${day}` }).all();

  const byNewest = (a: ReviewRow, b: ReviewRow) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0);
  const flagged = flaggedEvents.map(toRow).filter((row): row is ReviewRow => row !== null).sort(byNewest);
  const all = answerEvents.map(toRow).filter((row): row is ReviewRow => row !== null);

  const pool = [...all];
  for (let i = pool.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  return { day, flagged, sample: pool.slice(0, sampleSize).sort(byNewest), answered: all.length };
}
