import { Router } from "express";
import {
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
 */
const router = Router();

const REFUSAL =
  "This is a study tool. I cannot advise on a real patient, diagnosis or treatment. Take that question to your supervising doctor.";

function guard(res: import("express").Response, text: string) {
  if (looksLikePatientAdvice(text)) {
    res.status(422).json({ message: REFUSAL, disclaimer: STUDY_DISCLAIMER });
    return true;
  }
  return false;
}

router.get("/study/status", (_req, res) => {
  res.json({ enabled: studyAiEnabled(), disclaimer: STUDY_DISCLAIMER });
});

router.post("/study/questions", async (req, res) => {
  const material = String(req.body?.material ?? "").trim();
  const count = Math.min(10, Math.max(1, Number(req.body?.count ?? 5)));
  if (material.length < 40) return res.status(400).json({ message: "Add some notes first (at least 40 characters)." });
  if (guard(res, material)) return;
  try {
    const result = await generateQuestionsFromNotes(material, count);
    res.json(result);
  } catch (error) {
    res.status(502).json({ message: "The study model could not answer just now. Try again in a moment." });
  }
});

router.post("/study/explain", async (req, res) => {
  const material = String(req.body?.material ?? "").trim();
  const stem = String(req.body?.stem ?? "").trim();
  const chosen = String(req.body?.chosen ?? "").trim();
  const correct = String(req.body?.correct ?? "").trim();
  if (!stem || !chosen || !correct) return res.status(400).json({ message: "stem, chosen and correct are required." });
  if (guard(res, `${stem} ${chosen}`)) return;
  try {
    const result = await explainWrongAnswer({ material, stem, chosen, correct });
    res.json(result);
  } catch {
    res.status(502).json({ message: "The study model could not answer just now. Try again in a moment." });
  }
});

router.post("/study/review-plan", async (req, res) => {
  const material = String(req.body?.material ?? "").trim();
  const candidates = Array.isArray(req.body?.candidates) ? req.body.candidates : [];
  if (candidates.length === 0) return res.status(400).json({ message: "No cards to review yet." });
  try {
    const result = await pickReviewItems({ material, candidates });
    res.json(result);
  } catch {
    res.status(502).json({ message: "The study model could not answer just now. Try again in a moment." });
  }
});

router.post("/study/case-question", async (req, res) => {
  const material = String(req.body?.material ?? "").trim();
  const topic = String(req.body?.topic ?? "").trim();
  if (material.length < 40 || !topic) return res.status(400).json({ message: "material and topic are required." });
  if (guard(res, topic)) return;
  try {
    const result = await generateCaseQuestion(material, topic);
    res.json(result);
  } catch {
    res.status(502).json({ message: "The study model could not answer just now. Try again in a moment." });
  }
});

export default router;
