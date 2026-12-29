import { Router, type Request } from "express";
import { getSessionUser } from "../auth/sessionUser.js";
import { adminOverview } from "./overview.js";
import { db } from "../db.js";
import { getActivityDateKey } from "../activity/service.js";
import { buildResetLinkForEmail } from "../auth/password-reset.js";
import { readReview, reviewDay } from "../ai/review-log.js";

const router = Router();

function sessionToken(req: Request): string | null {
  const value = req.headers.cookie?.split(";").find((part) => part.trim().startsWith("session="));
  if (!value) return null;
  try { return decodeURIComponent(value.trim().slice("session=".length)); } catch { return null; }
}

async function ownerFor(req: Request) {
  const token = sessionToken(req);
  const user = token ? await getSessionUser(token) : null;
  return user && user.role === "ADMIN" ? user : null;
}

router.get("/overview", async (req, res) => {
  const owner = await ownerFor(req);
  if (!owner) return res.status(403).json({ message: "This page is for the RecallDose owner." });
  try {
    return res.json(await adminOverview());
  } catch (error) {
    console.error("admin overview", error);
    return res.status(500).json({ message: "Could not build the overview right now." });
  }
});

/**
 * Retention at a glance: who signed up, when they were last here, how much they
 * have actually done, and how many separate days they studied in the last month.
 * Owner only; a student never sees another student here.
 */
/**
 * A one-time password reset link for one student, built here so the owner can
 * hand it over herself while the email provider is not configured. Owner only;
 * the link carries the same signature and 30-minute expiry the email would.
 */
router.post("/password-reset-link", async (req, res) => {
  const owner = await ownerFor(req);
  if (!owner) return res.status(403).json({ message: "This page is for the RecallDose owner." });
  const email = typeof req.body?.email === "string" ? req.body.email.trim().toLowerCase() : "";
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return res.status(400).json({ message: "Enter the student's email address." });
  }
  try {
    const url = await buildResetLinkForEmail(email);
    return res.json({ found: Boolean(url), url });
  } catch (error) {
    console.error("admin password reset link", error);
    return res.status(500).json({ message: "Could not build a reset link right now." });
  }
});

router.get("/retention", async (req, res) => {
  const owner = await ownerFor(req);
  if (!owner) return res.status(403).json({ message: "This page is for the RecallDose owner." });
  try {
    const users = (await db.orm.public.User.all()) as any[];
    const activities = (await db.orm.public.StudyActivity.all()) as any[];
    const notes = (await db.orm.public.StudyNote.all()) as any[];
    const today = getActivityDateKey();
    const cutoff = new Date(`${today}T00:00:00.000Z`);
    cutoff.setUTCDate(cutoff.getUTCDate() - 29);
    const since = cutoff.toISOString().slice(0, 10);

    const byUser = new Map<string, { questions: number; days: Set<string> }>();
    for (const row of activities) {
      const entry = byUser.get(row.userId) ?? { questions: 0, days: new Set<string>() };
      entry.questions += Number(row.questionsAnswered ?? 0);
      if (String(row.activityDate) >= since) entry.days.add(String(row.activityDate));
      byUser.set(row.userId, entry);
    }
    const uploads = new Map<string, number>();
    for (const note of notes) {
      if (String(note.subject ?? "") !== "Uploaded material") continue;
      uploads.set(note.userId, (uploads.get(note.userId) ?? 0) + 1);
    }

    const students = users
      .filter((user) => String(user.role ?? "STUDENT") !== "ADMIN")
      .map((user) => ({
        id: user.id,
        name: `${user.firstName ?? ""} ${user.lastName ?? ""}`.trim() || user.email,
        email: user.email,
        signedUpAt: user.createdAt ? String(user.createdAt) : null,
        lastActiveAt: user.lastActiveAt ? String(user.lastActiveAt) : null,
        questionsAnswered: byUser.get(user.id)?.questions ?? 0,
        lecturesUploaded: uploads.get(user.id) ?? 0,
        activeDaysLast30: byUser.get(user.id)?.days.size ?? 0,
      }))
      .sort((a, b) => {
        const left = a.lastActiveAt ? Date.parse(a.lastActiveAt) : 0;
        const right = b.lastActiveAt ? Date.parse(b.lastActiveAt) : 0;
        return right - left;
      });

    return res.json({ generatedAt: new Date().toISOString(), students });
  } catch (error) {
    console.error("admin retention", error instanceof Error ? error.message : "unknown");
    return res.status(500).json({ message: "Could not build the retention view right now." });
  }
});

/**
 * The tutor review for one day: the questions that touched a dose, a direction of
 * effect or a drug interaction, with the answer beside each, and a random sample
 * of the day's answers so a quiet day still shows what students are being told.
 * Students appear as a short pseudonym, never a name or an address.
 */
router.get("/ai-review", async (req, res) => {
  const owner = await ownerFor(req);
  if (!owner) return res.status(403).json({ message: "This page is for the RecallDose owner." });
  const requested = typeof req.query.day === "string" && /^\d{4}-\d{2}-\d{2}$/.test(req.query.day) ? req.query.day : reviewDay();
  try {
    return res.json(await readReview(requested));
  } catch (error) {
    console.error("admin ai review", error);
    return res.status(500).json({ message: "Could not read the tutor review right now." });
  }
});

export default router;
