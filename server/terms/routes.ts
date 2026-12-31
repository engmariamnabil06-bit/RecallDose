import { Router, type Request, type Response } from "express";
import { Temporal } from "@js-temporal/polyfill";
import M from "../messages.js";
import { db } from "../db.js";
import { getSessionUser } from "../auth/sessionUser.js";
import { consumeAiUse, refundAiUse, refuse } from "../plans/entitlements.js";
import { looksLikePatientAdvice } from "../ai/study-ai.js";
import {
  cleanContext, contextHash, generateTermAnswer, termLanguage, validTerm, type TermAnswer,
} from "./lookup.js";

/**
 * "Tap a medical word" lookups. A cached meaning is served without a model call
 * and without using the student's AI allowance; only a new term spends one.
 * Every route needs a signed-in session, and each user is rate limited.
 */
const router = Router();

const WINDOW_MS = 60_000;
const MAX_REQUESTS_PER_WINDOW = Number(process.env.TERMS_RATE_LIMIT || 60);
const requestWindows = new Map<string, number[]>();

function sessionToken(req: Request): string | null {
  const value = req.headers.cookie?.split(";").find((part) => part.trim().startsWith("session="));
  if (!value) return null;
  try { return decodeURIComponent(value.trim().slice("session=".length)); } catch { return null; }
}

async function userFor(req: Request) {
  const token = sessionToken(req);
  return token ? getSessionUser(token) : null;
}

function rateAllowed(userId: string): boolean {
  const now = Date.now();
  const active = (requestWindows.get(userId) ?? []).filter((stamp) => now - stamp < WINDOW_MS);
  if (active.length >= MAX_REQUESTS_PER_WINDOW) {
    requestWindows.set(userId, active);
    return false;
  }
  active.push(now);
  requestWindows.set(userId, active);
  if (requestWindows.size > 5000) {
    for (const [id, stamps] of requestWindows) {
      if (!stamps.some((stamp) => now - stamp < WINDOW_MS)) requestWindows.delete(id);
    }
  }
  return true;
}

function unavailable(res: Response, error: unknown) {
  const message = error instanceof Error ? error.message : "";
  if (message === "AI_NOT_CONFIGURED") return res.status(503).json({ ...M.ai_the_ai_tutor_is_not });
  if (message === "AI_EMPTY_RESPONSE") return res.status(502).json({ ...M.ai_the_ai_tutor_returned_an, retryable: true });
  console.error("Term lookup AI error:", message.slice(0, 200));
  return res.status(503).json({ ...M.ai_the_ai_tutor_is_briefly, retryable: true });
}

function fromCache(row: { resultJson: string }): TermAnswer {
  return JSON.parse(row.resultJson) as TermAnswer;
}

router.post("/lookup", async (req, res) => {
  const user = await userFor(req);
  if (!user) return res.status(401).json({ ...M.terms_please_sign_in_to_look });
  if (!rateAllowed(user.id)) return res.status(429).json({ ...M.ai_you_ve_reached_the_short });

  const term = validTerm(String(req.body?.term ?? ""));
  if (!term) return res.status(400).json({ ...M.terms_tap_a_single_medical_word });
  const context = cleanContext(String(req.body?.context ?? "")) || term;
  if (looksLikePatientAdvice(`${term} ${context}`)) {
    return res.status(422).json({ ...M.terms_this_is_a_study_tool });
  }

  const language = termLanguage(term);
  const hash = contextHash(context);
  try {
    const cached = await db.orm.public.TermLookup.where({ termKey: term, language, contextHash: hash }).first();
    if (cached) {
      await db.orm.public.TermLookup.where({ id: cached.id }).update({ hits: cached.hits + 1, updatedAt: Temporal.Now.instant() });
      return res.json({ ...fromCache(cached), cached: true });
    }

    if (refuse(res, await consumeAiUse(user.id))) return;
    let answer: TermAnswer;
    try {
      answer = await generateTermAnswer(term, context);
    } catch (error) {
      await refundAiUse(user.id);
      return unavailable(res, error);
    }
    try {
      await db.orm.public.TermLookup.create({
        termKey: term, language, contextHash: hash, term,
        resultJson: JSON.stringify(answer), hits: 0,
      });
    } catch (error) {
      // Two taps on the same word at once: the second write finds the first row.
      console.warn("Term cache write skipped", error instanceof Error ? error.message.slice(0, 120) : "unknown");
    }
    return res.json({ ...answer, cached: false });
  } catch (error) {
    console.error("term lookup", error);
    return res.status(500).json({ ...M.terms_could_not_look_up_this_word });
  }
});

export default router;
