import { Router, type Request } from "express";
import { getSessionUser } from "../auth/sessionUser.js";
import { refuse, studyCoachGate } from "../plans/entitlements.js";
import { deleteExamDate, listExamDates, saveExamDate, studyPlan } from "./service.js";
import { doseOutlook } from "../exam-date/service.js";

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

// What the saved date does to the dose: the days left, today's size, and what
// the same arithmetic gives on the days the page shows.
router.get("/outlook", async (req, res) => {
  const token = sessionToken(req);
  const user = token ? await getSessionUser(token) : null;
  if (!user) return res.status(401).json({ message: "Please sign in to see your exam countdown." });
  try {
    return res.json(await doseOutlook(user.id));
  } catch (error) {
    console.error("dose outlook", error);
    return res.status(500).json({ message: "Could not work out your dose right now. Try again in a moment." });
  }
});

router.get("/dates", async (req, res) => {
  const token = sessionToken(req);
  const user = token ? await getSessionUser(token) : null;
  if (!user) return res.status(401).json({ message: "Please sign in to see your exam dates." });
  return res.json({ dates: await listExamDates(user.id) });
});

router.post("/dates", async (req, res) => {
  const token = sessionToken(req);
  const user = token ? await getSessionUser(token) : null;
  if (!user) return res.status(401).json({ message: "Please sign in to save an exam date." });
  if (refuse(res, await studyCoachGate(user.id))) return;
  const body = req.body ?? {};
  const examDate = body.examDate;
  if (typeof examDate !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(examDate)) {
    return res.status(400).json({ message: "Give the exam date as YYYY-MM-DD." });
  }
  if (examDate < new Date().toISOString().slice(0, 10)) {
    return res.status(400).json({ message: "That date is already past. Pick the next exam." });
  }
  await saveExamDate(user.id, examDate, typeof body.title === "string" ? body.title.slice(0, 120) : null, typeof body.subject === "string" ? body.subject.slice(0, 120) : null);
  return res.json({ saved: true, examDate });
});

router.delete("/dates", async (req, res) => {
  const token = sessionToken(req);
  const user = token ? await getSessionUser(token) : null;
  if (!user) return res.status(401).json({ message: "Please sign in to change your exam dates." });
  const examDate = typeof req.query.examDate === "string" ? req.query.examDate : "";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(examDate)) return res.status(400).json({ message: "Give the exam date as YYYY-MM-DD." });
  await deleteExamDate(user.id, examDate);
  return res.json({ deleted: true, examDate });
});

export default router;
