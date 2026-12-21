/**
 * The rules for a come-back message, in one place, on the server.
 *
 * The copy promises four things: it names something real, it never comes more
 * than once a day, it never comes in the middle of the night, and it stops when
 * a student ignores it twice. A promise held only in the wording is not held at
 * all, so every one of them is decided here, and the sender asks this module
 * before it sends anything.
 *
 * Hours are Cairo hours whatever timezone the student is in: the site speaks to
 * Egyptian students, and "not in the middle of the night" means her night, not
 * a phone's. This module takes the current instant and answers in Cairo time.
 */
import { Temporal } from "@js-temporal/polyfill";

export const CAIRO = "Africa/Cairo";
export const QUIET_START_HOUR = 21; // 9pm
export const QUIET_END_HOUR = 9; // 9am
export const IGNORES_BEFORE_BACKOFF = 2;
export const BACKOFF_DAYS = 7;

export type NudgeState = {
  /** When the student was last sent one, if ever. */
  lastNudgeAt?: Date | string | null;
  /** How many nudges in a row the student has ignored. */
  ignoredInRow?: number | null;
  /** Mistakes whose due date has arrived. Nothing real to say means no message. */
  dueCount: number;
  /** The one-tap switch, once off it stays off. */
  optedOut?: boolean | null;
};

export type NudgeDecision =
  | { send: true; topic: string | null; dueCount: number }
  | { send: false; reason: "opted_out" | "nothing_due" | "quiet_hours" | "already_today" | "backoff" };

/** The Cairo wall-clock reading of an instant, used for both the hour and the day. */
function cairoTime(now: Date | string): Temporal.ZonedDateTime {
  const instant = Temporal.Instant.from(
    typeof now === "string" ? Temporal.Instant.from(now).toString() : now.toISOString(),
  );
  return instant.toZonedDateTimeISO(CAIRO);
}

export function isQuietHour(now: Date | string): boolean {
  const hour = cairoTime(now).hour;
  return hour < QUIET_END_HOUR || hour >= QUIET_START_HOUR;
}

/** The Cairo calendar day of an instant, so "once a day" means her day. */
export function cairoDay(now: Date | string): string {
  return cairoTime(now).toPlainDate().toString();
}

export function canSendNudge(state: NudgeState, now: Date | string = new Date()): NudgeDecision {
  if (state.optedOut) return { send: false, reason: "opted_out" };
  if (!state.dueCount || state.dueCount <= 0) return { send: false, reason: "nothing_due" };
  if (isQuietHour(now)) return { send: false, reason: "quiet_hours" };

  if (state.lastNudgeAt) {
    const last = cairoTime(state.lastNudgeAt);
    const today = cairoTime(now);
    if (last.toPlainDate().toString() === today.toPlainDate().toString()) {
      return { send: false, reason: "already_today" };
    }
    if ((state.ignoredInRow ?? 0) >= IGNORES_BEFORE_BACKOFF) {
      const daysSince = last.toPlainDate().until(today.toPlainDate()).days;
      if (daysSince < BACKOFF_DAYS) return { send: false, reason: "backoff" };
    }
  }

  return { send: true, topic: null, dueCount: state.dueCount };
}

/** What a send records, so the next decision can see it. */
export function afterSend(now: Date | string = new Date()): { lastNudgeAt: Date } {
  return { lastNudgeAt: new Date(typeof now === "string" ? now : now.toISOString()) };
}

/** A student ignoring a message is not an event; the next visit without a review is. */
export function afterIgnored(ignoredInRow: number | null | undefined): { ignoredInRow: number } {
  return { ignoredInRow: (ignoredInRow ?? 0) + 1 };
}

/** Any review clears the count, because the message did its job. */
export function afterReviewed(): { ignoredInRow: number } {
  return { ignoredInRow: 0 };
}
