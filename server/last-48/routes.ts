/**
 * Last 48 hours: the plan, and the subjects it can be built for.
 *
 * Read-only. The mode changes what is shown first, never what exists.
 */
import { Router, type Request } from "express";
import M from "../messages.js";
import { db } from "../db.js";
import { getSessionUser } from "../auth/sessionUser.js";
import { buildPlan } from "./service.js";
import { normalizeFaculty } from "../scoping.js";
import { MISTAKE_COLUMNS, QUESTION_COLUMNS } from "../db-columns.js";

const router = Router();

function tokenFrom(req: Request): string | null {
  const cookie = req.headers.cookie?.split(";").find((part) => part.trim().startsWith("session="));
  if (!cookie) return null;
  try { return decodeURIComponent(cookie.trim().slice("session=".length)); } catch { return null; }
}

async function userFor(req: Request) {
  const token = tokenFrom(req);
  return token ? await getSessionUser(token) : null;
}

/**
 * The subjects worth offering: the ones the student has sat something in, has
 * notes for, or has an exam date for. An empty list is a real answer - a student
 * with no record yet is told so instead of being given a made-up plan.
 */
router.get("/subjects", async (req, res) => {
  const user = await userFor(req);
  if (!user) return res.status(401).json({ ...M.last48_please_sign_in });
  try {
    const names = new Map<string, { subject: string; questions: number; notes: number; examDate: string | null }>();
    const touch = (subject: unknown, key: "questions" | "notes") => {
      const name = String(subject ?? "").trim();
      if (!name) return;
      const entry = names.get(normalizeFaculty(name)) ?? { subject: name, questions: 0, notes: 0, examDate: null };
      entry[key] += 1;
      names.set(normalizeFaculty(name), entry);
    };

    const mistakes = (await db.orm.public.Mistake.select(...MISTAKE_COLUMNS).where({ userId: user.id }).all()) as any[];
    for (const mistake of mistakes) {
      const question = (await db.orm.public.Question.select(...QUESTION_COLUMNS).where({ id: mistake.questionId }).first()) as any;
      touch(question?.subject, "questions");
    }
    const notes = (await db.orm.public.StudyNote.where({ userId: user.id }).all()) as any[];
    for (const note of notes) touch(note.subject, "notes");
    const dates = (await db.orm.public.ExamDate.where({ userId: user.id }).all()) as any[];
    for (const date of dates) {
      const name = String(date.subject ?? "").trim();
      if (!name) continue;
      const entry = names.get(normalizeFaculty(name)) ?? { subject: name, questions: 0, notes: 0, examDate: null };
      entry.examDate = String(date.examDate ?? "") || null;
      names.set(normalizeFaculty(name), entry);
    }

    const subjects = [...names.values()].sort((a, b) => {
      const aDue = a.examDate ? new Date(a.examDate).getTime() : Number.MAX_SAFE_INTEGER;
      const bDue = b.examDate ? new Date(b.examDate).getTime() : Number.MAX_SAFE_INTEGER;
      return aDue - bDue || b.questions - a.questions;
    });
    return res.json({ subjects });
  } catch (error) {
    console.error("last 48 subjects", error);
    return res.status(500).json({ ...M.last48_could_not_load });
  }
});

/** The plan for one subject, or for whichever subject has the nearest exam. */
router.get("/", async (req, res) => {
  const user = await userFor(req);
  if (!user) return res.status(401).json({ ...M.last48_please_sign_in });
  try {
    const plan = await buildPlan(user.id, String(req.query.subject ?? ""));
    return res.json(plan);
  } catch (error) {
    console.error("last 48 plan", error);
    return res.status(500).json({ ...M.last48_could_not_load });
  }
});

export default router;
