import { consumeAiUse, refuse } from "../plans/entitlements.js";
import { Router, type Request } from "express";
import { db } from "../db.js";
import { getSessionUser } from "../auth/sessionUser.js";
import { explainFromMaterial } from "./material-citations.js";
import {
  callGemini,
  explainWrongAnswer,
  generateCaseQuestion,
  generateQuestionsFromNotes,
  looksLikePatientAdvice,
  pickReviewItems,
  studyAiEnabled,
  STUDY_DISCLAIMER,
} from "./study-ai.js";

/**
 * Study surfaces. The guard against patient-specific clinical advice is applied
 * here as well as in the prompt, so a request never reaches the model.
 *
 * Every route requires a signed-in session and is rate limited per user: these
 * routes spend the Gemini key, so they must not be callable from outside.
 */
const router = Router();

const WINDOW_MS = 60_000;
const MAX_REQUESTS_PER_WINDOW = Number(process.env.AI_STUDY_RATE_LIMIT || 12);
const requestWindows = new Map<string, number[]>();

const REFUSAL =
  "This is a study tool. I cannot advise on a real patient, diagnosis or treatment. Take that question to your supervising doctor.";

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

/** Returns true when the response has already been sent. */
function guard(res: import("express").Response, text: string) {
  if (looksLikePatientAdvice(text)) {
    res.status(422).json({ message: REFUSAL, disclaimer: STUDY_DISCLAIMER });
    return true;
  }
  return false;
}

function unavailable(res: import("express").Response, error: unknown) {
  const message = error instanceof Error ? error.message : "";
  if (message === "AI_NOT_CONFIGURED") {
    return res.status(503).json({ message: "The AI tutor is not available right now." });
  }
  if (message === "AI_EMPTY_RESPONSE") {
    return res.status(502).json({ message: "The AI tutor returned an empty answer. Try again in a moment.", retryable: true });
  }
  console.error("Study AI error:", message.slice(0, 200));
  // Every model in the chain failed. Say so calmly, and say what still works.
  return res.status(503).json({
    message: "The AI tutor is briefly unavailable. Your notes and saved work are untouched, and it comes back on its own. Try again in a minute.",
    retryable: true,
  });
}

router.get("/study/status", (_req, res) => {
  res.json({ enabled: studyAiEnabled(), disclaimer: STUDY_DISCLAIMER });
});

router.post("/study/questions", async (req, res) => {
  const user = await userFor(req);
  if (!user) return res.status(401).json({ message: "Please sign in to use the AI tutor." });
  if (refuse(res, await consumeAiUse(user.id))) return;
  if (!rateAllowed(user.id)) return res.status(429).json({ message: "You've reached the short-term AI request limit. Please wait a minute and try again." });
  const material = String(req.body?.material ?? "").trim();
  const count = Math.min(10, Math.max(1, Number(req.body?.count ?? 5)));
  if (material.length < 40) return res.status(400).json({ message: "Add some notes first (at least 40 characters)." });
  if (guard(res, material)) return;
  try {
    const result = await generateQuestionsFromNotes(material, count);
    res.json(result);
  } catch (error) {
    unavailable(res, error);
  }
});

router.post("/study/explain", async (req, res) => {
  const user = await userFor(req);
  if (!user) return res.status(401).json({ message: "Please sign in to use the AI tutor." });
  if (refuse(res, await consumeAiUse(user.id))) return;
  if (!rateAllowed(user.id)) return res.status(429).json({ message: "You've reached the short-term AI request limit. Please wait a minute and try again." });
  const material = String(req.body?.material ?? "").trim();
  const stem = String(req.body?.stem ?? "").trim();
  const chosen = String(req.body?.chosen ?? "").trim();
  const correct = String(req.body?.correct ?? "").trim();
  if (!stem || !chosen || !correct) return res.status(400).json({ message: "stem, chosen and correct are required." });
  if (guard(res, `${stem} ${chosen}`)) return;
  try {
    const result = await explainWrongAnswer({ material, stem, chosen, correct });
    res.json(result);
  } catch (error) {
    unavailable(res, error);
  }
});

/**
 * Dr. Subject on a saved mistake. The question, its options, the student's own
 * wrong answer and the course explanation are read from the database, so the
 * client cannot post arbitrary text.
 *
 * The lesson is built from the student's own uploaded material, and every
 * citation is a quote that was checked against that material word for word
 * (see material-citations.ts). When her notes do not cover the point, the
 * answer says so plainly rather than borrowing from somewhere else; the
 * question's own course explanation is only used when a deployment sets
 * STUDY_MATERIAL_FALLBACK=1, and it is labelled as such on screen.
 */
router.post("/study/mistake-explanation", async (req, res) => {
  const user = await userFor(req);
  if (!user) return res.status(401).json({ message: "Please sign in to use the AI tutor." });
  if (refuse(res, await consumeAiUse(user.id))) return;
  if (!rateAllowed(user.id)) return res.status(429).json({ message: "You've reached the short-term AI request limit. Please wait a minute and try again." });
  const questionId = String(req.body?.questionId ?? "").trim();
  if (!questionId) return res.status(400).json({ message: "questionId is required." });

  const mistake = await db.orm.public.Mistake
    .where({ userId: user.id, questionId })
    .first();
  if (!mistake) return res.status(404).json({ message: "No saved mistake for that question." });

  const question = await db.orm.public.Question
    .where({ id: questionId })
    .first();
  if (!question) return res.status(404).json({ message: "Question not found." });

  const options = await db.orm.public.QuestionOption
    .where({ questionId })
    .all();

  const correct = String(mistake.correctAnswer ?? options.find((option) => option.isCorrect)?.text ?? "").trim();
  const chosen = String(mistake.selectedAnswer ?? "").trim();
  const material = `${question.text} ${chosen}`;
  if (guard(res, material)) return;

  try {
    const lesson = await explainFromMaterial({
      userId: user.id,
      stem: String(question.text ?? ""),
      chosen,
      correct,
      subject: question.subject ?? undefined,
      topic: question.topic ?? undefined,
      courseExplanation: question.explanation ?? undefined,
      sourceTitle: question.sourceTitle ?? undefined,
      sourceReference: question.sourceReference ?? undefined,
      language: req.body?.language === "ar" ? "ar" : "en",
    });
    return res.json({
      text: lesson.text,
      engine: lesson.engine,
      coverage: lesson.coverage,
      citations: lesson.citations,
      coverageNote: lesson.coverageNote,
      usedFallback: lesson.usedFallback,
      model: lesson.model,
      disclaimer: lesson.disclaimer,
    });
  } catch (error) {
    return unavailable(res, error);
  }
});

router.post("/study/review-plan", async (req, res) => {
  const user = await userFor(req);
  if (!user) return res.status(401).json({ message: "Please sign in to use the AI tutor." });
  if (refuse(res, await consumeAiUse(user.id))) return;
  if (!rateAllowed(user.id)) return res.status(429).json({ message: "You've reached the short-term AI request limit. Please wait a minute and try again." });
  const material = String(req.body?.material ?? "").trim();
  const candidates = Array.isArray(req.body?.candidates) ? req.body.candidates : [];
  if (candidates.length === 0) return res.status(400).json({ message: "No cards to review yet." });
  try {
    const result = await pickReviewItems({ material, candidates });
    res.json(result);
  } catch (error) {
    unavailable(res, error);
  }
});

router.post("/study/case-question", async (req, res) => {
  const user = await userFor(req);
  if (!user) return res.status(401).json({ message: "Please sign in to use the AI tutor." });
  if (refuse(res, await consumeAiUse(user.id))) return;
  if (!rateAllowed(user.id)) return res.status(429).json({ message: "You've reached the short-term AI request limit. Please wait a minute and try again." });
  const material = String(req.body?.material ?? "").trim();
  const topic = String(req.body?.topic ?? "").trim();
  if (material.length < 40 || !topic) return res.status(400).json({ message: "material and topic are required." });
  if (guard(res, topic)) return;
  try {
    const result = await generateCaseQuestion(material, topic);
    res.json(result);
  } catch (error) {
    unavailable(res, error);
  }
});

export default router;
