/**
 * A record of every time the medical engine did not answer and another one did.
 *
 * The free medical host has a daily allowance, so when it runs out the tutor
 * quietly answers from the general model with the student's fallback line. The
 * owner needs to see that happen, which means writing it down at the moment it
 * does. This is bookkeeping: it never throws, because a missing row must never
 * turn a working answer into an error.
 */
import { Temporal } from "@js-temporal/polyfill";
import { db } from "../db.js";

export type EngineFailover = {
  /** The engine that was supposed to answer. */
  fromEngine: string;
  /** The engine that actually answered. */
  toEngine: string;
  reason: string;
  userId?: string | null;
};

export async function recordEngineFailover(event: EngineFailover): Promise<void> {
  try {
    await db.orm.public.AiEngineEvent.create({
      fromEngine: event.fromEngine.slice(0, 120) || "medical model",
      toEngine: event.toEngine.slice(0, 120) || "general model",
      reason: event.reason.slice(0, 400) || "unknown",
      userId: event.userId ?? null,
      createdAt: Temporal.Now.instant(),
    });
  } catch (error) {
    console.warn("Could not record an engine failover.", error instanceof Error ? error.message.slice(0, 160) : "unknown error");
  }
}
