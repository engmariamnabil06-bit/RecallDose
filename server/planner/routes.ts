import { Router, type Request } from "express";
import { getSessionUser } from "../auth/sessionUser.js";
import { refuse, studyCoachGate } from "../plans/entitlements.js";
import { studyPlan } from "./service.js";

const router = Router();

function sessionToken(req: Request): string | null {
  const value = req.headers.cookie?.split(";").find((part) => part.trim().startsWith("session="));
  if (!value) return null;
  try { return decodeURIComponent(value.trim().slice("session=".length)); } catch { return null; }
}

router.get("/", async (req, res) => {
  const token = sessionToken(req);
  const user = token ? await getSessionUser(token) : null;
  if (!user) return res.status(401).json({ message: "Please sign in to see your study plan." });
  if (refuse(res, await studyCoachGate(user.id))) return;
  const examDate = typeof req.query.examDate === "string" ? req.query.examDate : null;
  try {
    return res.json(await studyPlan(user.id, examDate));
  } catch (error) {
    console.error("study plan", error);
    return res.status(500).json({ message: "Could not build your study plan right now. Try again in a moment." });
  }
});

export default router;
