import { Router, type Request } from "express";
import { db } from "../db.js";
import { getSessionUser } from "../auth/sessionUser.js";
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
    return res.status(502).json({ message: "The AI tutor returned an empty answer. Try again in a moment." });
  }
  console.error("Study AI error:", message.slice(0, 200));
  return res.status(502).json({ message: "The AI tutor could not answer just now. Try again in a moment." });
}

router.get("/study/status", (_req, res) => {
  res.json({ enabled: studyAiEnabled(), disclaimer: STUDY_DISCLAIMER });
});

router.post("/study/questions", async (req, res) => {
  const user = await userFor(req);
  if (!user) return res.status(401).json({ message: "Please sign in to use the AI tutor." });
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
 * lesson is grounded in her material and the client cannot post arbitrary text.
 */
router.post("/study/mistake-explanation", async (req, res) => {
  const user = await userFor(req);
  if (!user) return res.status(401).json({ message: "Please sign in to use the AI tutor." });
  if (!rateAllowed(user.id)) return res.status(429).json({ message: "You've reached the short-term AI request limit. Please wait a minute and try again." });
  const questionId = String(req.body?.questionId ?? "").trim();
  if (!questionId) return res.status(400).json({ message: "questionId is required." });
  if (!studyAiEnabled()) return res.status(503).json({ message: "The AI tutor is not available right now." });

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

  const material = [
    `Subject: ${question.subject ?? "not specified"}`,
    `Topic: ${question.topic ?? "not specified"}`,
    `Question: ${question.text}`,
    "Options:",
    ...options.map((option) => `- ${option.text}`),
    `Correct answer: ${mistake.correctAnswer ?? "not recorded"}`,
    `The student chose: ${mistake.selectedAnswer ?? "not recorded"}`,
    `Course explanation: ${question.explanation ?? "none supplied"}`,
  ].join("\n");

  if (guard(res, material)) return;

  try {
    const result = await callGemini({
      surface: "wrong-answer-explanation",
      maxOutputTokens: 900,
      instruction: `The student answered this question wrongly. Write a short private lesson in under 150 words: name the exact misconception behind their choice, explain why the correct option is right and why theirs is wrong, then give one memory hook for exam day. Use only the question, its options and the course explanation below.`,
      material,
    });
    // Shown as plain text in the mistake card and the answer feedback, so
    // drop the model's markdown emphasis instead of printing asterisks.
    const text = result.text.replace(/\*\*/g, "").replace(/^#{1,6}\s*/gm, "").trim();
    return res.json({ text, model: result.model, disclaimer: result.disclaimer });
  } catch (error) {
    return unavailable(res, error);
  }
});

router.post("/study/review-plan", async (req, res) => {
  const user = await userFor(req);
  if (!user) return res.status(401).json({ message: "Please sign in to use the AI tutor." });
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
