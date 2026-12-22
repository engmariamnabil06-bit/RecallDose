/**
 * The mind map a student asks for, from a lecture they already own.
 *
 * Every read is owner-only: a map is made from one student's private upload, so
 * another account asking for it gets the same answer as asking for a map that
 * does not exist. There is no public or admin surface here.
 */
import { Router, type Request } from "express";
import { db } from "../db.js";
import { getSessionUser } from "../auth/sessionUser.js";
import { consumeAiUse, refuse } from "../plans/entitlements.js";
import { MapError, writeMindMap } from "./map.js";

const router = Router();

function tokenFrom(req: Request): string | null {
  const part = req.headers.cookie?.split(";").find((value) => value.trim().startsWith("session="));
  if (!part) return null;
  try { return decodeURIComponent(part.trim().slice("session=".length)); } catch { return null; }
}
async function userFor(req: Request) {
  const token = tokenFrom(req);
  return token ? getSessionUser(token) : null;
}

router.get("/", async (req, res) => {
  const user = await userFor(req);
  if (!user) return res.status(401).json({ message: "Please sign in." });
  try {
    const rows = ((await db.orm.public.MindMap.where({ createdByUserId: user.id }).all()) as any[])
      .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
    return res.json({ maps: rows.map((row) => ({ id: row.id, title: row.title, lecture: row.sourceLectureName, createdAt: row.createdAt })) });
  } catch {
    return res.status(500).json({ message: "Could not load your maps." });
  }
});

router.post("/", async (req, res) => {
  const user = await userFor(req);
  if (!user) return res.status(401).json({ message: "Please sign in to make a map." });
  const fileId = typeof req.body?.fileId === "string" ? req.body.fileId : "";
  if (!fileId) return res.status(400).json({ message: "Choose a lecture first." });
  try {
    const access = await db.orm.public.FileAccess.where({ fileId, userId: user.id }).first();
    if (!access) return res.status(404).json({ message: "That lecture is not in your material." });
    const file = await db.orm.public.File.where({ id: fileId }).first();
    if (!file) return res.status(404).json({ message: "That lecture is not in your material." });

    const note = file.storageKey ? await db.orm.public.StudyNote.where({ id: file.storageKey, userId: user.id }).first() : null;
    const material = String(note?.content ?? "").trim();
    const letters = material.replace(/[^\p{L}]/gu, "").length;
    if (material.length < 400 || letters / Math.max(1, material.length) < 0.4) {
      return res.status(400).json({
        message: "There is not enough readable text in this lecture to build a map. A lecture with real text works better than a scan.",
      });
    }

    // A lecture that already has a map hands it back: pressing the button twice, or a
    // reload, must not cost the student a second generation. A lecture whose text has
    // changed since the map was made is rebuilt instead of served stale.
    const existing = (await db.orm.public.MindMap.where({ createdByUserId: user.id, sourceFileId: fileId }).first()) as any;
    const noteUpdated = String((note as any)?.updatedAt ?? "");
    if (existing && (!noteUpdated || String(existing.createdAt) >= noteUpdated)) {
      return res.status(200).json({ id: existing.id, map: JSON.parse(String(existing.mapJson)), reused: true });
    }

    if (refuse(res, await consumeAiUse(user.id))) return;

    // One automatic retry: the model occasionally answers with something the guard cannot
    // read back, and a student pressing a button should not see that as "try again later".
    // The guard is unchanged - a second bad answer still fails, and nothing is stored either way.
    let built: { spec: any; model: string; language: "ar" | "en" } | null = null;
    let firstError: unknown = null;
    for (let attempt = 0; attempt < 2 && !built; attempt++) {
      try {
        built = await writeMindMap({ material, lectureName: file.originalName });
      } catch (error) {
        if (attempt === 0 && error instanceof MapError) { firstError = error; continue; }
        throw error;
      }
    }
    if (!built) throw firstError ?? new MapError("UNSOURCEABLE", "The map could not be read back as a structure.");
    const { spec, model, language } = built;

    if (existing) {
      await db.orm.public.MindMap.where({ id: existing.id }).update({
        title: spec.title, mapJson: JSON.stringify(spec), model, status: "READY", language,
        sourceLectureName: file.originalName, sourceCharacters: material.length,
      } as any);
      return res.status(200).json({ id: existing.id, map: spec, reused: false, rebuilt: true });
    }

    const created = await db.orm.public.MindMap.create({
      title: spec.title,
      language,
      status: "READY",
      mapJson: JSON.stringify(spec),
      sourceFileId: fileId,
      sourceLectureName: file.originalName,
      sourceCharacters: material.length,
      model,
      createdByUserId: user.id,
    } as any);
    const row = Array.isArray(created) ? created[0] : created;
    return res.status(201).json({ id: (row as any)?.id, map: spec });
  } catch (error) {
    if (error instanceof MapError) {
      return res.status(422).json({ message: error.message, code: error.code });
    }
    return res.status(503).json({ message: "The map could not be built right now. Your lecture is untouched; try again in a minute.", retryable: true });
  }
});

router.get("/:id", async (req, res) => {
  const user = await userFor(req);
  if (!user) return res.status(401).json({ message: "Please sign in." });
  try {
    const row = await db.orm.public.MindMap.where({ id: req.params.id }).first();
    // A map belongs to the student whose lecture made it. Anyone else is told it
    // does not exist, which is the same answer as a wrong id and reveals nothing.
    if (!row || String((row as any).createdByUserId) !== user.id) {
      return res.status(404).json({ message: "That map does not exist." });
    }
    return res.json({
      id: (row as any).id,
      title: (row as any).title,
      lecture: (row as any).sourceLectureName,
      createdAt: (row as any).createdAt,
      map: JSON.parse(String((row as any).mapJson)),
    });
  } catch {
    return res.status(500).json({ message: "Could not load that map." });
  }
});

export default router;
