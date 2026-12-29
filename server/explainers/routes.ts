/**
 * Explanation videos: a lecture turned into a short narrated video, on request.
 *
 * The shape of the thing: a video is a list of scenes, each with its own words
 * and its own MP3. Nothing is rendered on the server, so watching costs nothing
 * and a phone never has to download a file bigger than one scene.
 *
 * It is built in steps rather than in one request, because a video is not one
 * piece of work: writing the script is one model call, and each scene's voice is
 * one more. A single request doing all of it runs past the host's time limit and
 * leaves the student with a spinner and a lost video. So the page asks for the
 * script, then asks for one scene's voice at a time, and shows which scene it is
 * on. Closing the page stops it where it is, and opening it again carries on
 * from the first scene that has no voice yet: the finished parts are already
 * stored, so nothing is paid for twice.
 *
 * Everything is keyed by the student, the lecture and the topic. Another account
 * asking for the same lecture is refused before any work happens.
 */
import { Router, type Request } from "express";
import crypto from "node:crypto";
import { db } from "../db.js";
import { getSessionUser } from "../auth/sessionUser.js";
import { consumeAiUse, refuse } from "../plans/entitlements.js";
import { keepOriginal, originalExists, readOriginal } from "../study-tools/file-store.js";
import { ScriptError, writeScript, type ExplainerScript } from "./script.js";
import { beatPathname, indexPathname, makeBeat, scriptPathname, storedBeat } from "./audio.js";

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

/** A stable, filesystem-safe key for a topic, so the same topic is the same video. */
function topicKeyFor(topic: string): string {
  return crypto.createHash("sha1").update(topic.trim().toLowerCase()).digest("hex").slice(0, 16);
}

async function readJson<T>(pathname: string): Promise<T | null> {
  if (!(await originalExists(pathname))) return null;
  const stored = await readOriginal(pathname);
  if (!stored) return null;
  try {
    const bytes = Buffer.from(await new Response(stored.stream as ReadableStream).arrayBuffer());
    return JSON.parse(bytes.toString("utf8")) as T;
  } catch {
    return null;
  }
}

async function writeJson(pathname: string, value: unknown): Promise<boolean> {
  return keepOriginal(pathname, Buffer.from(JSON.stringify(value), "utf8"), "application/json");
}

/** One entry in the student's own list of videos. */
type IndexEntry = { fileId: string; topic: string; title: string; beats: number; createdAt: string };

async function addToIndex(userId: string, entry: IndexEntry): Promise<void> {
  const pathname = indexPathname(userId);
  const list = (await readJson<IndexEntry[]>(pathname)) ?? [];
  const next = [entry, ...list.filter((item) => !(item.fileId === entry.fileId && item.topic === entry.topic))].slice(0, 60);
  await writeJson(pathname, next);
}

/** The lecture's text, and the file row, for a student who owns it. */
async function materialFor(userId: string, fileId: string) {
  const access = await db.orm.public.FileAccess.where({ fileId, userId }).first();
  if (!access) return null;
  const file = await db.orm.public.File.where({ id: fileId }).first();
  if (!file) return null;
  const note = file.storageKey ? await db.orm.public.StudyNote.where({ id: file.storageKey, userId }).first() : null;
  return { file, material: String(note?.content ?? "").trim() };
}

/** How much of a lecture is readable text, which is what a script can be written from. */
function readableEnough(material: string): boolean {
  const letters = material.replace(/[^\p{L}]/gu, "").length;
  return material.length >= 400 && letters / Math.max(1, material.length) >= 0.4;
}

/** The videos this student has made. */
router.get("/", async (req, res) => {
  const user = await userFor(req);
  if (!user) return res.status(401).json({ message: "Please sign in to see your videos." });
  try {
    const list = (await readJson<IndexEntry[]>(indexPathname(user.id))) ?? [];
    return res.json({ videos: list });
  } catch (error) {
    console.error("explainers list", error instanceof Error ? error.message : "unknown error");
    return res.status(500).json({ message: "Could not load your videos." });
  }
});

/**
 * The script for one lecture and topic, written once and then reused.
 *
 * A second press, a reload, or the same topic from another device answers with
 * the stored script instead of paying for another model call.
 */
router.post("/", async (req, res) => {
  const user = await userFor(req);
  if (!user) return res.status(401).json({ message: "Please sign in to make a video." });
  const fileId = typeof req.body?.fileId === "string" ? req.body.fileId : "";
  const topic = (typeof req.body?.topic === "string" ? req.body.topic : "").trim().slice(0, 120);
  if (!fileId) return res.status(400).json({ message: "Choose one of your lectures first." });

  try {
    const found = await materialFor(user.id, fileId);
    if (!found) return res.status(404).json({ message: "That lecture is not in your material." });
    if (!readableEnough(found.material)) {
      return res.status(400).json({ message: "This lecture does not have enough readable text to build a video from. A lecture with real text works better than a scan." });
    }

    const label = topic || found.file.originalName.replace(/\.[a-z0-9]+$/i, "");
    const key = topicKeyFor(label);
    const pathname = scriptPathname(user.id, fileId, key);

    const stored = await readJson<ExplainerScript & { topic: string }>(pathname);
    if (stored) return res.json({ ...stored, cached: true });

    if (refuse(res, await consumeAiUse(user.id))) return;

    const script = await writeScript({ material: found.material, topic: label, lectureName: found.file.originalName });
    const record = { ...script, topic: label };
    const kept = await writeJson(pathname, record);
    if (!kept) {
      return res.status(503).json({ message: "The video was written but could not be saved. Try again in a minute.", retryable: true });
    }
    await addToIndex(user.id, { fileId, topic: label, title: script.title, beats: script.beats.length, createdAt: new Date().toISOString() });
    return res.status(201).json({ ...record, cached: false });
  } catch (error) {
    if (error instanceof ScriptError) {
      const status = error.code === "AI_FAILED" ? 503 : 422;
      return res.status(status).json({ message: error.message, retryable: error.code === "AI_FAILED" });
    }
    console.error("explainer script", error instanceof Error ? error.message : "unknown error");
    return res.status(503).json({ message: "The video could not be written right now. Your lecture is untouched; try again in a minute.", retryable: true });
  }
});

/**
 * One scene's voice. The page calls this once per scene, so each request stays
 * well inside the host's time limit and the student sees the video fill in.
 */
router.post("/beat", async (req, res) => {
  const user = await userFor(req);
  if (!user) return res.status(401).json({ message: "Please sign in to build a video." });
  const fileId = typeof req.body?.fileId === "string" ? req.body.fileId : "";
  const topic = (typeof req.body?.topic === "string" ? req.body.topic : "").trim().slice(0, 120);
  const index = Number(req.body?.index);
  if (!fileId || !Number.isInteger(index) || index < 0) {
    return res.status(400).json({ message: "That scene is not one of this video's scenes." });
  }

  try {
    const found = await materialFor(user.id, fileId);
    if (!found) return res.status(404).json({ message: "That lecture is not in your material." });
    const key = topicKeyFor(topic || found.file.originalName.replace(/\.[a-z0-9]+$/i, ""));
    const script = await readJson<ExplainerScript & { topic: string }>(scriptPathname(user.id, fileId, key));
    if (!script) return res.status(404).json({ message: "Write the script first." });
    const beat = script.beats[index];
    if (!beat) return res.status(404).json({ message: "That scene is not one of this video's scenes." });

    // Already made: answer with it rather than paying for the same voice twice.
    if (!(await originalExists(beatPathname(user.id, fileId, key, index)))) {
      const kept = await makeBeat(user.id, fileId, key, index, beat.narration);
      if (!kept) {
        return res.status(503).json({ message: "The voice could not be made just now. Try that scene again.", retryable: true });
      }
    }
    return res.json({ index, total: script.beats.length });
  } catch (error) {
    console.error("explainer beat", error instanceof Error ? error.message : "unknown error");
    return res.status(503).json({ message: "The voice could not be made just now. Try that scene again.", retryable: true });
  }
});

/** One scene's narration, to the student who owns the lecture. */
router.get("/audio", async (req, res) => {
  const user = await userFor(req);
  if (!user) return res.status(401).json({ message: "Please sign in." });
  const fileId = typeof req.query.fileId === "string" ? req.query.fileId : "";
  const topic = typeof req.query.topic === "string" ? req.query.topic.trim().slice(0, 120) : "";
  const index = Number(req.query.index);
  if (!fileId || !Number.isInteger(index) || index < 0) return res.status(400).json({ message: "No such scene." });
  try {
    const found = await materialFor(user.id, fileId);
    if (!found) return res.status(404).json({ message: "That lecture is not in your material." });
    const key = topicKeyFor(topic || found.file.originalName.replace(/\.[a-z0-9]+$/i, ""));
    const stored = await storedBeat(user.id, fileId, key, index);
    if (!stored) return res.status(404).json({ message: "This scene has no voice yet." });
    const bytes = Buffer.from(await new Response(stored.stream as ReadableStream).arrayBuffer());
    // MP3 from the read-aloud engine, WAV from the speech model: the store knows
    // which one it kept, so the browser is told the truth instead of guessing.
    const storedType = stored.headers && typeof (stored.headers as Headers).get === "function"
      ? (stored.headers as Headers).get("content-type")
      : null;
    res.setHeader("Content-Type", storedType || "audio/mpeg");
    res.setHeader("Cache-Control", "private, max-age=86400");
    return res.send(bytes);
  } catch (error) {
    console.error("explainer audio", error instanceof Error ? error.message : "unknown error");
    return res.status(500).json({ message: "Could not read this scene's voice." });
  }
});

export default router;
