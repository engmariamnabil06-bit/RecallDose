import { Router, type Request } from "express";
import { getSessionUser } from "../auth/sessionUser.js";
import { adminOverview } from "./overview.js";
import { adminPeople } from "./people.js";
import { adminVisitors } from "./visitors.js";
import { db } from "../db.js";
import { getActivityDateKey } from "../activity/service.js";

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
 * Everyone who registered, with the profile they filled in and what they have
 * actually done since. This is the page the owner asked for: who signed up, who
 * never did anything, and which faculty and year they are in.
 */
router.get("/people", async (req, res) => {
  const owner = await ownerFor(req);
  if (!owner) return res.status(403).json({ message: "This page is for the RecallDose owner." });
  try {
    return res.json(await adminPeople());
  } catch (error) {
    console.error("admin people", error instanceof Error ? error.message.slice(0, 200) : "unknown");
    return res.status(500).json({ message: "Could not build the people list right now." });
  }
});

/**
 * People who opened the site without signing in. Nothing here identifies a
 * visitor; the owner sees counts, the page they landed on and when.
 */
router.get("/visitors", async (req, res) => {
  const owner = await ownerFor(req);
  if (!owner) return res.status(403).json({ message: "This page is for the RecallDose owner." });
  try {
    return res.json(await adminVisitors());
  } catch (error) {
    console.error("admin visitors", error instanceof Error ? error.message.slice(0, 200) : "unknown");
    return res.status(500).json({ message: "Could not build the visitor view right now." });
  }
});

/**
 * Retention at a glance: who signed up, when they were last here, how much they
 * have actually done, and how many separate days they studied in the last month.
 * Owner only; a student never sees another student here.
 */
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

export default router;
