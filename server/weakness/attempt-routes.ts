import { Router, type Request, type Response } from "express";
import M from "../messages.js";
import { getSessionUser } from "../auth/sessionUser.js";
import { refuse, studyCoachGate } from "../plans/entitlements.js";
import { attemptAnalysis, MIN_JUDGED_FOR_READING } from "./attempt.js";
import { buildPractice, clampCount, practiceAllowed } from "./practice.js";

/**
 * Weakness after one exam, and targeted practice from its weak topics.
 * Signed-in students only, and only for their own attempts.
 */
const router = Router();

function sessionToken(req: Request): string | null {
  const value = req.headers.cookie?.split(";").find((part) => part.trim().startsWith("session="));
  if (!value) return null;
  try { return decodeURIComponent(value.trim().slice("session=".length)); } catch { return null; }
}

async function userFor(req: Request) {
  const token = sessionToken(req);
  return token ? getSessionUser(token) : null;
}

router.get("/attempt/:attemptId", async (req: Request, res: Response) => {
  const user = await userFor(req);
  if (!user) return res.status(401).json({ ...M.weakness_please_sign_in_to_see });
  if (refuse(res, await studyCoachGate(user.id))) return;
  try {
    const analysis = await attemptAnalysis(user.id, String(req.params.attemptId));
    if (!analysis) return res.status(404).json({ ...M.weakness_attempt_not_found });
    return res.json({ ...analysis, minJudged: MIN_JUDGED_FOR_READING });
  } catch (error) {
    console.error("attempt weakness", error);
    return res.status(500).json({ ...M.weakness_could_not_build_your_weakness });
  }
});

router.post("/practice", async (req: Request, res: Response) => {
  const user = await userFor(req);
  if (!user) return res.status(401).json({ ...M.weakness_please_sign_in_to_see });
  if (refuse(res, await studyCoachGate(user.id))) return;
  if (!practiceAllowed(user.id)) return res.status(429).json({ ...M.ai_you_ve_reached_the_short });

  const attemptId = typeof req.body?.attemptId === "string" ? req.body.attemptId : "";
  if (!attemptId) return res.status(404).json({ ...M.weakness_attempt_not_found });
  const count = clampCount(req.body?.count);
  try {
    const analysis = await attemptAnalysis(user.id, attemptId);
    if (!analysis) return res.status(404).json({ ...M.weakness_attempt_not_found });
    const result = await buildPractice(user.id, attemptId, analysis, count);
    if (!result.ok) {
      if (result.reason === "no_weak_topics") return res.status(422).json({ ...M.weakness_no_weak_topics_yet });
      if (result.reason === "not_found") return res.status(404).json({ ...M.weakness_attempt_not_found });
      return res.status(503).json({ ...M.weakness_could_not_build_practice, retryable: true });
    }
    return res.json({ setId: result.setId, items: result.items, aiShort: result.aiShort });
  } catch (error) {
    console.error("practice build", error);
    return res.status(500).json({ ...M.weakness_could_not_build_practice });
  }
});

export default router;
