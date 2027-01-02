import { Temporal } from "@js-temporal/polyfill";
import M from "../messages.js";
import express, { Router, type Request } from "express";
import multer from "multer";
import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { extractFigures, pdfPageCount, pdfjs, renderPagePng } from "./figures.js";
import { expectedQuestions, listeningText, summariseLecture } from "./lecture.js";
import { noteSegmentAudio, planNoteSegments, readCardVoice, readNoteSegment, voiceForCard } from "./voice.js";
import { setTeacherForUser, teacherForUser, teachers } from "./teacher.js";
import { createWorker } from "tesseract.js";
import { concat, explainerConfigured, narrate, readBytes, renderSlide, segment, workDirFor, writeScript } from "../video/explainer.js";
import { looksArabic, rebuildPage, tidyArabicWords } from "./arabic-text.js";
import { readPdfWithModel, readPhotoWithModel, visionOcrAvailable } from "./vision-ocr.js";
import { studentScope, materialScope, scopeMismatch } from "../scoping.js";
import { Readable } from "node:stream";
import { db } from "../db.js";
import { getSessionUser } from "../auth/sessionUser.js";
import { DB_FILE_LIMIT, blobConfigured, deleteOriginal, keepOriginal, originalExists, originalPathname, readOriginal } from "./file-store.js";
import { head as blobHead } from "@vercel/blob";
import { handleUpload, type HandleUploadBody } from "@vercel/blob/client";
import { refuse, uploadGate, consumeAiUse, startTrialClock } from "../plans/entitlements.js";
import { generateDrugCards } from "../ai/study-ai.js";
import { quoteAppearsIn } from "./grounding.js";


/**
 * The lecture's own sentence for a fact the model stated in its own words.
 *
 * Cards are only kept when their quote is in the lecture word for word. A model
 * that paraphrases the quote used to lose the whole card, and a long lecture
 * could come back with nothing at all. This finds the sentence that carries the
 * same claim, so a real fact survives a reworded citation.
 */
function sentenceFromMaterial(material: string, phrase: string): string {
  const clean = String(phrase ?? "").trim();
  if (clean.length < 12) return "";
  const flat = material.replace(/\s+/g, " ");
  const at = flat.toLowerCase().indexOf(clean.replace(/\s+/g, " ").toLowerCase());
  if (at < 0) return "";
  const start = flat.lastIndexOf(".", at) + 1;
  const end = flat.indexOf(".", at + clean.length);
  return flat.slice(start, end < 0 ? Math.min(flat.length, at + clean.length + 120) : end + 1).trim();
}

const router = Router();
const here = path.dirname(fileURLToPath(import.meta.url));
const dataRoot = path.resolve(process.env.STUDY_DATA_DIR || path.join(here, "../../study-data"));
const MAX_FILE_BYTES = 12 * 1024 * 1024;
const allowedExtensions = new Set([".pdf", ".png", ".jpg", ".jpeg", ".webp", ".txt", ".md"]);
/**
 * Uploads stay in memory. The production API runs as a serverless function
 * whose filesystem is read-only apart from /tmp, and /tmp is ephemeral and
 * shared between invocations, so nothing here writes a file: the extracted
 * text is what gets saved.
 */
const storage = multer.memoryStorage();
const upload = multer({
  storage,
  limits: { fileSize: MAX_FILE_BYTES, files: 1 },
  fileFilter: (_req, file, callback) => {
    const ext = path.extname(file.originalname).toLowerCase();
    const allowedMimeByExtension: Record<string, string[]> = {
      ".pdf": ["application/pdf", "application/x-pdf"],
      ".png": ["image/png"],
      ".jpg": ["image/jpeg"],
      ".jpeg": ["image/jpeg"],
      ".webp": ["image/webp"],
      ".txt": ["text/plain"],
      ".md": ["text/markdown", "text/plain"],
    };
    const allowedMimes = allowedMimeByExtension[ext] || [];
    const mimeMatches = !file.mimetype || file.mimetype === "application/octet-stream" || allowedMimes.includes(file.mimetype);
    if (!allowedExtensions.has(ext) || !mimeMatches) return callback(new Error("Unsupported file type. Upload PDF, PNG, JPG, WEBP, TXT or MD."));
    callback(null, true);
  },
});

type LegacyNote = { id: string; title: string; subject: string; content: string; updatedAt: string };
type LegacyCard = { id: string; front: string; back: string; subject: string; createdAt: string };
type LegacyStudyData = { notes?: LegacyNote[]; cards?: LegacyCard[] };

function tokenFrom(req: Request): string | null {
  const part = req.headers.cookie?.split(";").find((value) => value.trim().startsWith("session="));
  if (!part) return null;
  try { return decodeURIComponent(part.trim().slice("session=".length)); } catch { return null; }
}
async function userFor(req: Request) {
  const token = tokenFrom(req);
  return token ? getSessionUser(token) : null;
}
function safeId(value: unknown): value is string {
  return typeof value === "string" && /^[a-zA-Z0-9_-]{1,100}$/.test(value);
}
async function legacyDataPath(userId: string) {
  try {
    await fs.mkdir(dataRoot, { recursive: true });
  } catch {
    // Read-only serverless filesystem: there is no legacy file store to read.
    return null;
  }
  return path.join(dataRoot, `${crypto.createHash("sha256").update(userId).digest("hex")}.json`);
}

/**
 * PostgreSQL text columns reject NUL and the other C0 control characters, and a
 * PDF's text layer can carry them. Stripping them keeps the upload that was read
 * from also being saved, instead of failing after the expensive part succeeded.
 */
function plainText(value: string): string {
  return value
    .replace(/\u0000/g, "")
    .replace(/[\u0001-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "")
    .replace(/\r\n?/g, "\n");
}

async function upsertNote(userId: string, input: { id?: unknown; title: string; subject: string; content: string }) {
  let id = safeId(input.id) ? input.id : crypto.randomUUID();
  const existing = await db.orm.public.StudyNote.where({ id, userId }).first();
  if (existing) {
    return db.orm.public.StudyNote.where({ id, userId }).update({
      title: input.title.trim(),
      subject: input.subject.trim(),
      content: plainText(input.content).trim(),
    });
  }
  const collision = await db.orm.public.StudyNote.where({ id }).first();
  if (collision) id = crypto.randomUUID();
  return db.orm.public.StudyNote.create({
    id,
    userId,
    title: input.title.trim(),
    subject: input.subject.trim(),
    content: plainText(input.content).trim(),
  });
}

/**
 * One generation per lecture, for one student.
 *
 * The key is the student's own id, the lecture text, the artifact kind, the
 * language and a generator version. The owner is in the key on purpose: two
 * accounts that upload identical text must never see each other's artifact, so
 * matching text is not permission to share, and a student's lecture material is
 * the most private thing in the product. A re-upload of the same material by the
 * same student is a hit, an edited lecture regenerates, and Arabic never reuses
 * an English artifact. Bump the version when a prompt changes shape.
 */
const CARD_PROMPT_VERSION = "drug-cards-v7";

function lectureKey(userId: string, kind: string, material: string, extra = "", language = "ar"): string {
  const normalised = material.replace(/\s+/g, " ").trim().toLowerCase();
  return crypto
    .createHash("sha256")
    .update(`${userId}|${kind}|${CARD_PROMPT_VERSION}|${language}|${extra}|${normalised}`)
    .digest("hex");
}

async function readGenerated<T>(cacheKey: string, userId: string): Promise<T | null> {
  try {
    const row = await db.orm.public.GeneratedSet.where({ cacheKey }).first();
    // Belt and braces: the key already names the owner, and the row is checked
    // against it again so a key built wrong somewhere can never cross accounts.
    if (!row || !row.payload || row.userId !== userId) return null;
    return JSON.parse(row.payload) as T;
  } catch { return null; }
}

async function writeGenerated(cacheKey: string, userId: string, kind: string, payload: unknown, model?: string) {
  try {
    const body = JSON.stringify(payload);
    const existing = await db.orm.public.GeneratedSet.where({ cacheKey }).first();
    if (existing) return;
    await db.orm.public.GeneratedSet.create({ cacheKey, userId, kind, payload: body, model: model ?? null });
  } catch (error) {
    console.error("store generated set failed", error instanceof Error ? error.message : "unknown error");
  }
}

/**
 * A stable id for one card of one lecture, so re-opening it never duplicates.
 *
 * The id is derived from the student, the lecture text and the card's position,
 * not from the cache key: bumping the prompt version must replace a student's
 * cards, not hand them a second set alongside the old one.
 */
function cardIdFor(userId: string, material: string, index: number): string {
  const lecture = crypto.createHash("sha256").update(material.replace(/\s+/g, " ").trim().toLowerCase()).digest("hex");
  const hex = crypto.createHash("sha256").update(`${userId}|${lecture}|${index}`).digest("hex");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20, 32)}`;
}

type CardInput = { id?: unknown; front: string; back: string; subject: string; figureId?: unknown; mnemonic?: unknown; detail?: unknown };

/** The six blocks of a generated drug card, kept as one JSON string on the row. */
function detailText(value: unknown): string | null {
  if (value === null || value === undefined || value === "") return null;
  try {
    const raw = typeof value === "string" ? value : JSON.stringify(value);
    if (!raw || raw.length > 4000) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return null;
    return JSON.stringify(parsed).slice(0, 4000);
  } catch { return null; }
}

async function upsertCard(userId: string, input: CardInput) {
  let id = safeId(input.id) ? input.id : crypto.randomUUID();
  const figureId = typeof input.figureId === "string" ? input.figureId : null;
  const mnemonic = typeof input.mnemonic === "string" ? input.mnemonic.slice(0, 400) : null;
  const detail = detailText(input.detail);
  const existing = await db.orm.public.StudyCard.where({ id, userId }).first();
  if (existing) {
    return db.orm.public.StudyCard.where({ id, userId }).update({
      figureId: figureId ?? undefined,
      mnemonic: mnemonic ?? undefined,
      detail: detail ?? undefined,
      front: input.front.trim(),
      back: input.back.trim(),
      subject: input.subject.trim(),
    });
  }
  const collision = await db.orm.public.StudyCard.where({ id }).first();
  if (collision) id = crypto.randomUUID();
  return db.orm.public.StudyCard.create({
    id,
    figureId,
    mnemonic,
    detail,
    userId,
    front: input.front.trim(),
    back: input.back.trim(),
    subject: input.subject.trim(),
  });
}

const migratedLegacyUsers = new Set<string>();
async function migrateLegacyStudyData(userId: string) {
  if (migratedLegacyUsers.has(userId)) return;
  const file = await legacyDataPath(userId);
  if (!file) { migratedLegacyUsers.add(userId); return; }
  let legacy: LegacyStudyData;
  try {
    legacy = JSON.parse(await fs.readFile(file, "utf8")) as LegacyStudyData;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      migratedLegacyUsers.add(userId);
      return;
    }
    throw error;
  }

  for (const note of Array.isArray(legacy.notes) ? legacy.notes : []) {
    if (note && typeof note.title === "string" && typeof note.subject === "string" && typeof note.content === "string") {
      await upsertNote(userId, note);
    }
  }
  for (const card of Array.isArray(legacy.cards) ? legacy.cards : []) {
    if (card && typeof card.front === "string" && typeof card.back === "string" && typeof card.subject === "string") {
      await upsertCard(userId, card);
    }
  }

  await fs.unlink(file).catch((error) => {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
  });
  migratedLegacyUsers.add(userId);
}


/**
 * The same document read with pdf-parse. Its entry point runs a debug branch
 * when it is loaded outside a CommonJS parent, which is exactly what a bundled
 * serverless build looks like, so the library file is imported directly.
 */
async function pdfParseText(buffer: Buffer): Promise<string> {
  const spec = "pdf-parse/lib/pdf-parse.js";
  const mod: any = await import(spec);
  const parse = typeof mod === "function" ? mod : mod?.default;
  if (typeof parse !== "function") throw new Error("pdf-parse not loadable");
  const result = await parse(buffer);
  return String(result?.text ?? "");
}

/** The selectable text of a PDF, page by page, read with pdfjs. */
async function pdfTextLayer(buffer: Buffer): Promise<string> {
  const lib = await pdfjs();
  const doc = await lib.getDocument({ data: new Uint8Array(buffer), useSystemFonts: true }).promise;
  const pages: string[] = [];
  for (let pageNumber = 1; pageNumber <= doc.numPages; pageNumber += 1) {
    const page = await doc.getPage(pageNumber);
    const content = await page.getTextContent();
    // Arabic pages come back as positioned glyph pieces in visual order. Joining
    // them with spaces splits every word into single letters and runs the words
    // backwards, so a page that reads as Arabic is rebuilt from the pieces
    // themselves. Latin pages keep the plain join they always had.
    const joined = content.items.map((item: any) => (typeof item?.str === "string" ? item.str : "")).join(" ").replace(/\s+/g, " ").trim();
    const placed = content.items
      .filter((item: any) => typeof item?.str === "string" && item.str.length > 0)
      .map((item: any) => ({ str: item.str, x: Number(item.transform?.[4] ?? 0), y: Number(item.transform?.[5] ?? 0), w: Number(item.width ?? 0), dir: typeof item.dir === "string" ? item.dir : undefined }));
    const line = looksArabic(placed.map((item: any) => item.str).join("")) ? tidyArabicWords(rebuildPage(placed)) : joined;
    if (line) pages.push(line);
  }
  return pages.join("\n\n");
}

export async function extractText(buffer: Buffer, ext: string, language: "eng" | "ara" | "eng+ara"): Promise<{ text: string; method: string }> {
  if (ext === ".txt" || ext === ".md") {
    return { text: buffer.toString("utf8").slice(0, 200_000), method: "text-file" };
  }
  if (ext === ".pdf") {
    // Three readers, in order, because the host and the laptop disagree about
    // which one can start. pdfjs gives the text page by page and is what the
    // figures and page rendering use; pdf-parse is a second, independent reader
    // in case pdfjs cannot load its worker in the bundle; the model reads the
    // document when neither finds selectable text. Only then is the page drawn
    // and OCR'd.
    let text = "";
    let method = "pdf-text-extraction";
    try {
      text = (await pdfTextLayer(buffer)).trim();
    } catch (error) {
      console.warn("pdf text layer failed:", error instanceof Error ? error.message : "unknown");
    }
    if (text.length < 20) {
      try {
        text = (await pdfParseText(buffer)).trim();
        method = "pdf-parse-extraction";
      } catch (error) {
        console.warn("pdf-parse failed:", error instanceof Error ? error.message : "unknown");
        text = "";
      }
    }
    // A slide deck often yields a few headings and nothing else. Handing the model
    // that list is what produced "the material contains only the subject and topic
    // headers", so anything this thin goes down the page-image path instead.
    const wordCount = text.trim().split(/\s+/).filter(Boolean).length;
    if (text.length >= 400 && wordCount >= 60) {
      return { text: text.slice(0, 200_000), method };
    }
    if (text.length >= 20) {
      console.error("pdf text too thin, reading pages as images", { characters: text.length, words: wordCount });
    }
    if (visionOcrAvailable()) {
      try {
        const result = await readPdfWithModel(buffer, language);
        if (result.text) return { text: result.text, method: `pdf-model-read-${language}` };
      } catch (error) {
        const reason = error instanceof Error ? error.message : "unknown";
        console.error("pdf model read unavailable", reason);
        if (reason === "photo-reading-busy") throw new Error("photo-reading-busy");
      }
    }
    // A scanned PDF: no selectable text, so the pages are drawn and read.
    const pages = Math.min(await pdfPageCount(buffer), 5);
    const worker = await createWorker(language);
    const chunks: string[] = [];
    try {
      for (let page = 1; page <= pages; page += 1) {
        const png = await renderPagePng(buffer, page, 1.5);
        if (!png) continue;
        const result = await worker.recognize(png);
        const pageText = (result.data.text || "").trim();
        if (pageText) chunks.push("--- page " + page + " ---\n" + pageText);
      }
    } finally {
      await worker.terminate();
    }
    return {
      text: chunks.join("\n\n").slice(0, 200_000),
      method: chunks.length > 0 ? "pdf-page-ocr-" + language + " (" + pages + " pages)" : "pdf-page-ocr-empty",
    };
  }
  // A photographed page is read by the model that already answers the tutor:
  // one request, no worker to start inside the function, and a clear refusal
  // when the page cannot be read. The local engine stays as the fallback.
  const mimeType = ext === ".png" ? "image/png" : ext === ".webp" ? "image/webp" : "image/jpeg";
  if (visionOcrAvailable()) {
    try {
      const result = await readPhotoWithModel(buffer, mimeType, language);
      return { text: result.text, method: result.text ? `vision-ocr-${language}` : "vision-ocr-empty" };
    } catch (error) {
      // Falling back to the local engine here would put the student back in the
      // hang this replaced: on the host that worker never returns. Say so instead.
      const reason = error instanceof Error ? error.message : "unknown";
      console.error("photo reading failed", reason);
      throw new Error(reason === "photo-reading-busy" ? "photo-reading-busy" : "photo-reading-failed");
    }
  }
  const worker = await createWorker(language);
  try {
    const result = await worker.recognize(buffer);
    return { text: (result.data.text || "").trim().slice(0, 100_000), method: `image-ocr-${language}` };
  } finally {
    await worker.terminate();
  }
}
router.put("/notes/sync", async (req, res) => {
  const user = await userFor(req);
  if (!user) return res.status(401).json({ ...M.api_please_sign_in });
  const notes = req.body?.notes;
  if (!Array.isArray(notes) || notes.length > 500 || notes.some((note: any) =>
    !note || typeof note.title !== "string" || !note.title.trim() || note.title.length > 120 ||
    typeof note.subject !== "string" || note.subject.length > 100 ||
    typeof note.content !== "string" || !note.content.trim() || note.content.length > 30000
  )) return res.status(400).json({ ...M.study_invalid_notes_payload });

  try {
    await migrateLegacyStudyData(user.id);
    for (const note of notes) await upsertNote(user.id, note);
    const saved = await db.orm.public.StudyNote.where({ userId: user.id }).all();
    return res.json({ notes: saved.sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt))) });
  } catch (error) {
    console.error("sync study notes", error);
    return res.status(500).json({ ...M.study_could_not_sync_study_notes });
  }
});

router.put("/cards/sync", async (req, res) => {
  const user = await userFor(req);
  if (!user) return res.status(401).json({ ...M.api_please_sign_in });
  const cards = req.body?.cards;
  if (!Array.isArray(cards) || cards.length > 1000 || cards.some((card: any) =>
    !card || typeof card.front !== "string" || !card.front.trim() || card.front.length > 500 ||
    typeof card.back !== "string" || !card.back.trim() || card.back.length > 3000 ||
    typeof card.subject !== "string" || card.subject.length > 100
  )) return res.status(400).json({ ...M.study_invalid_flashcards_payload });

  try {
    await migrateLegacyStudyData(user.id);
    for (const card of cards) await upsertCard(user.id, card);
    const saved = await db.orm.public.StudyCard.where({ userId: user.id }).all();
    return res.json({ cards: saved.sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt))) });
  } catch (error) {
    console.error("sync study flashcards", error);
    return res.status(500).json({ ...M.study_could_not_sync_flashcards });
  }
});

router.get("/notes", async (req, res) => {
  const user = await userFor(req);
  if (!user) return res.status(401).json({ ...M.api_please_sign_in });
  try {
    await migrateLegacyStudyData(user.id);
    const notes = await db.orm.public.StudyNote.where({ userId: user.id }).all();
    return res.json({ notes: notes.sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt))) });
  } catch (error) {
    console.error("list study notes", error);
    return res.status(500).json({ ...M.study_could_not_load_study_notes });
  }
});

router.post("/notes", async (req, res) => {
  const user = await userFor(req);
  if (!user) return res.status(401).json({ ...M.api_please_sign_in });
  const { title, subject, content, id } = req.body ?? {};
  if (typeof title !== "string" || !title.trim() || title.length > 120 ||
      typeof subject !== "string" || subject.length > 100 ||
      typeof content !== "string" || !content.trim() || content.length > 30000) {
    return res.status(400).json({ ...M.study_a_title_subject_and_note });
  }
  try {
    await migrateLegacyStudyData(user.id);
    // Notes are not capped by plan: a student should never hit a wall on their own writing.
    await upsertNote(user.id, { id, title, subject, content });
    const notes = await db.orm.public.StudyNote.where({ userId: user.id }).all();
    return res.status(201).json({ notes: notes.sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt))) });
  } catch (error) {
    console.error("save study note", error);
    return res.status(500).json({ ...M.study_could_not_save_this_note });
  }
});

router.delete("/notes/:id", async (req, res) => {
  const user = await userFor(req);
  if (!user) return res.status(401).json({ ...M.api_please_sign_in });
  try {
    await migrateLegacyStudyData(user.id);
    await db.orm.public.StudyNote.where({ id: req.params.id, userId: user.id }).delete();
    const notes = await db.orm.public.StudyNote.where({ userId: user.id }).all();
    return res.json({ notes: notes.sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt))) });
  } catch (error) {
    console.error("delete study note", error);
    return res.status(500).json({ ...M.study_could_not_delete_this_note });
  }
});

/**
 * The plan for listening to one note: how many parts, how long, which voice.
 *
 * Nothing is synthesised here. The player asks for this first, then fetches the
 * parts it actually plays, so opening the player on a long note costs nothing.
 */
router.get("/notes/:id/audio", async (req, res) => {
  const user = await userFor(req);
  if (!user) return res.status(401).json({ ...M.notes_audio_please_sign_in });
  const note = await db.orm.public.StudyNote.where({ id: req.params.id, userId: user.id }).first();
  if (!note) return res.status(404).json({ ...M.notes_audio_note_not_found });
  const text = String((note as any).content ?? "");
  if (!text.trim()) return res.status(400).json({ ...M.notes_audio_nothing_to_read });

  try {
    const teacher = await teacherForUser(user.id);
    const segments = planNoteSegments(text, teacher);
    const revision = new Date(String((note as any).updatedAt)).toISOString();
    const ready: boolean[] = [];
    for (const segment of segments) {
      ready.push(Boolean(await readNoteSegment(user.id, String((note as any).id), revision, segment.index)));
    }
    return res.json({
      noteId: String((note as any).id),
      title: String((note as any).title ?? ""),
      subject: String((note as any).subject ?? ""),
      revision,
      totalCharacters: text.length,
      seconds: segments.reduce((sum, segment) => sum + segment.seconds, 0),
      segments: segments.map((segment, position) => ({
        index: segment.index,
        characters: segment.characters,
        arabic: segment.arabic,
        voice: segment.voice,
        seconds: segment.seconds,
        ready: ready[position],
      })),
    });
  } catch (error) {
    console.error("note audio plan", error);
    return res.status(500).json({ ...M.notes_audio_unavailable });
  }
});

/**
 * One part of a note, as MP3.
 *
 * The part is made on first request and cached under the note's revision, so the
 * second commute over the same note streams from the store. A synthesis failure
 * answers with a sentence, never a broken player.
 */
router.get("/notes/:id/audio/:index", async (req, res) => {
  const user = await userFor(req);
  if (!user) return res.status(401).json({ ...M.notes_audio_please_sign_in });
  const note = await db.orm.public.StudyNote.where({ id: req.params.id, userId: user.id }).first();
  if (!note) return res.status(404).json({ ...M.notes_audio_note_not_found });

  try {
    const teacher = await teacherForUser(user.id);
    const segments = planNoteSegments(String((note as any).content ?? ""), teacher);
    const wanted = segments.find((segment) => segment.index === Number(req.params.index));
    if (!wanted) return res.status(404).json({ ...M.notes_audio_part_not_found });
    const revision = new Date(String((note as any).updatedAt)).toISOString();
    const audio = await noteSegmentAudio({
      userId: user.id,
      noteId: String((note as any).id),
      revision,
      index: wanted.index,
      text: wanted.text,
      teacher,
    });
    res.setHeader("Content-Type", "audio/mpeg");
    res.setHeader("Cache-Control", "private, max-age=86400");
    return res.send(audio);
  } catch (error) {
    console.error("note audio segment", error instanceof Error ? error.message : "unknown error");
    return res.status(503).json({ ...M.notes_audio_unavailable });
  }
});

router.get("/cards", async (req, res) => {
  const user = await userFor(req);
  if (!user) return res.status(401).json({ ...M.api_please_sign_in });
  try {
    await migrateLegacyStudyData(user.id);
    const cards = await db.orm.public.StudyCard.where({ userId: user.id }).all();
    return res.json({ cards: cards.sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt))) });
  } catch (error) {
    console.error("list study flashcards", error);
    return res.status(500).json({ ...M.study_could_not_load_flashcards });
  }
});

router.post("/cards", async (req, res) => {
  const user = await userFor(req);
  if (!user) return res.status(401).json({ ...M.api_please_sign_in });
  const { front, back, subject, id, detail } = req.body ?? {};
  if (typeof front !== "string" || !front.trim() || front.length > 500 ||
      typeof back !== "string" || !back.trim() || back.length > 3000 ||
      typeof subject !== "string" || subject.length > 100) {
    return res.status(400).json({ ...M.study_a_front_back_and_subject });
  }
  try {
    await migrateLegacyStudyData(user.id);
    await upsertCard(user.id, { id, front, back, subject, detail });
    const cards = await db.orm.public.StudyCard.where({ userId: user.id }).all();
    return res.status(201).json({ cards: cards.sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt))) });
  } catch (error) {
    console.error("save study flashcard", error);
    return res.status(500).json({ ...M.study_could_not_save_this_flashcard });
  }
});


/**
 * The drug cards for one lecture, in the shape she approved: name and class,
 * uses, side effects, a memory line, and the lecture sentence the card came from.
 *
 * No card survives without that sentence. The generator writes the quote, and
 * this route checks it against the extracted text the same way the summary
 * panels do: a quote that is not in the lecture drops the card rather than being
 * shown with a warning. The memory line is never presented as a lecture fact -
 * the interface labels it, and the card carries the line saying so.
 */
router.post("/lectures/:fileId/drug-cards", async (req, res) => {
  const user = await userFor(req);
  if (!user) return res.status(401).json({ ...M.api_please_sign_in });
  const lecture = await lectureFor(user.id, req.params.fileId);
  if (!lecture) return res.status(404).json({ ...M.api_that_lecture_is_not_in });
  if (lecture.material.length < 200) {
    return res.status(400).json({ code: "SHORT_TEXT", message: "There is not enough readable text in this lecture to build cards from." });
  }
  const count = Math.min(6, Math.max(1, Number(req.body?.count) || 3));
  const language: "ar" | "en" = req.body?.language === "ar" ? "ar" : "en";
  const cacheKey = lectureKey(user.id, "drug-cards", lecture.material, `lecture:${count}`, language);
  const stored = await readGenerated<{ cards: any[]; dropped?: number }>(cacheKey, user.id);
  if (stored) {
    return res.json({ ...stored, fileId: lecture.file.id, fileName: lecture.file.originalName, cached: true, groundedIn: "your uploaded material only" });
  }
  if (refuse(res, await consumeAiUse(user.id))) return;
  try {
    const generated = await generateDrugCards(lecture.material, count, language);
    const inMaterial = (phrase: string) => quoteAppearsIn(lecture.material, phrase);
    const prepared = generated
      .map((card) => ({
        name: String(card.name ?? card.front ?? "").trim(),
        className: String(card.className ?? "").trim(),
        uses: String(card.uses ?? card.back ?? "").trim(),
        sideEffects: String(card.sideEffects ?? "").trim(),
        memoryLine: String(card.memoryLine ?? "").trim(),
        memoryNote: String(card.memoryNote ?? "").trim() || (language === "ar" ? "الجملة دي للتذكير بس، مش معلومة من المحاضرة." : "This line is a memory aid, not a fact from the lecture."),
        quote: String(card.quote ?? "").trim(),
      }))
      // The refusal that matters: no lecture sentence, or a sentence that is not
      // in this lecture. Either way the card is not shown.
      // A card whose quote is a paraphrase still states a fact that may be in
      // the lecture word for word, so the lecture's own sentence is put back
      // before the card is thrown away. Losing every card to a reworded quote
      // is how a lecture ended with no cards and no explanation.
      .map((card) => {
        if (card.quote && inMaterial(card.quote)) return card;
        const salvaged = sentenceFromMaterial(lecture.material, card.uses) || sentenceFromMaterial(lecture.material, card.sideEffects);
        return salvaged ? { ...card, quote: salvaged } : card;
      })
      .filter((card) => card.name && card.quote && inMaterial(card.quote));

    // One card per drug. A student scrolling the panel should not meet the same
    // drug twice: the facts are merged into one card, and every claim keeps its
    // own sentence underneath.
    const byName = new Map<string, { name: string; className: string; uses: string[]; sideEffects: string[]; memoryLine: string; memoryNote: string; quotes: string[] }>();
    for (const card of prepared) {
      const key = card.name.toLowerCase();
      const existing = byName.get(key);
      if (!existing) {
        byName.set(key, {
          name: card.name,
          className: card.className,
          uses: card.uses ? [card.uses] : [],
          sideEffects: card.sideEffects ? [card.sideEffects] : [],
          memoryLine: card.memoryLine,
          memoryNote: card.memoryNote,
          quotes: [card.quote],
        });
        continue;
      }
      if (card.uses && !existing.uses.includes(card.uses)) existing.uses.push(card.uses);
      if (card.sideEffects && !existing.sideEffects.includes(card.sideEffects)) existing.sideEffects.push(card.sideEffects);
      if (!existing.memoryLine && card.memoryLine) { existing.memoryLine = card.memoryLine; existing.memoryNote = card.memoryNote; }
      if (!existing.quotes.includes(card.quote)) existing.quotes.push(card.quote);
    }
    // A card whose uses and effects would be equally true of the drug next to it
    // says nothing about either of them. Two cards that ended up with the same
    // text are collapsed to the first, and the count of what was dropped is
    // reported rather than silently losing a drug.
    const seen = new Set<string>();
    for (const [key, card] of [...byName.entries()]) {
      const signature = `${card.uses.join("|").toLowerCase()}::${card.sideEffects.join("|").toLowerCase()}`;
      if (card.uses.length || card.sideEffects.length) {
        if (seen.has(signature)) byName.delete(key);
        else seen.add(signature);
      }
    }
    const cards = [...byName.values()].map((card) => ({
      name: card.name,
      className: card.className,
      uses: card.uses.join(" · "),
      sideEffects: card.sideEffects.join(" · "),
      memoryLine: card.memoryLine,
      memoryNote: card.memoryNote,
      quotes: card.quotes,
      memoryIsAid: true as const,
    }));
    const dropped = generated.length - cards.length;
    // Nothing kept is not a success with zero cards: it is a result the student
    // has to be told about, or the button looks broken.
    if (!cards.length) {
      return res.status(502).json({
        code: "NO_GROUNDED_CARDS",
        message: language === "ar"
          ? "الذكاء الاصطناعي كتب كروت من غير ما يقتبس جملة من المحاضرة، فمفيش كارت اتحفظ. جرّب تاني، ولو اتكرر ارفع المحاضرة PDF."
          : "The AI wrote cards without quoting this lecture, so none were kept. Try again, and if it keeps happening upload the lecture as a PDF.",
        dropped,
      });
    }
    await writeGenerated(cacheKey, user.id, "drug-cards", { cards, dropped });
    return res.status(201).json({
      cards,
      dropped,
      fileId: lecture.file.id,
      fileName: lecture.file.originalName,
      cached: false,
      groundedIn: "your uploaded material only",
    });
  } catch (error) {
    console.error("lecture drug cards", error instanceof Error ? error.message : "unknown error");
    return res.status(502).json({ ...M.study_the_cards_did_not_come });
  }
});

router.post("/cards/generate", async (req, res) => {
  const user = await userFor(req);
  if (!user) return res.status(401).json({ ...M.api_please_sign_in });
  const material = typeof req.body?.material === "string" ? req.body.material.trim() : "";
  const subject = typeof req.body?.subject === "string" && req.body.subject.trim() ? req.body.subject.trim().slice(0, 100) : "General";
  const count = Math.min(8, Math.max(1, Number(req.body?.count) || 4));
  if (material.length < 200) return res.status(400).json({ ...M.study_give_the_ai_at_least });
  if (material.length > 20000) return res.status(400).json({ ...M.study_keep_the_material_under_12 });

  const language: "ar" | "en" = req.body?.language === "en" ? "en" : "ar";
  const cacheKey = lectureKey(user.id, "drug-cards", material, String(count), language);
  const cached = await readGenerated<{ cards: any[]; generatedAt?: string }>(cacheKey, user.id);
  const reuse = Boolean(cached && Array.isArray(cached.cards) && cached.cards.length);

  let generated: any[] = reuse ? (cached as any).cards : [];
  if (!reuse) {
    if (refuse(res, await consumeAiUse(user.id))) return;
    try {
      generated = await generateDrugCards(material, count, language);
    } catch (error) {
      console.error("generate study flashcards", error);
      const message = error instanceof Error && /quota|429/i.test(error.message)
        ? "The AI has used today's free requests. Your saved cards still work; try again after midnight."
        : "Could not build cards from that material right now.";
      return res.status(502).json({ message });
    }
    if (!generated.length) return res.status(502).json({ ...M.study_the_ai_did_not_return });
  }

  try {
    await migrateLegacyStudyData(user.id);
    let saved = 0;
    let position = 0;
    for (const card of generated.slice(0, count)) {
      const cardId = cardIdFor(user.id, material, position);
      position += 1;
      const name = String(card?.name || "").trim();
      const back = String(card?.back || card?.uses || "").trim();
      const front = String(card?.front || name).trim();
      if (!front || !back) continue;
      await upsertCard(user.id, {
        id: cardId,
        front: front.slice(0, 500),
        back: back.slice(0, 3000),
        subject,
        mnemonic: card?.memoryLine ? String(card.memoryLine).slice(0, 400) : undefined,
        detail: {
          name: name || front,
          className: card?.className || undefined,
          uses: card?.uses || undefined,
          sideEffects: card?.sideEffects || undefined,
          memoryLine: card?.memoryLine || undefined,
          memoryNote: card?.memoryNote || undefined,
          // The deck labels the card in the language its content was written in,
          // so a label never sits in one language over content in another.
          language,
        },
      });
      saved += 1;
    }
    const generatedAt = reuse ? (cached?.generatedAt ?? null) : new Date().toISOString();
    if (!reuse) await writeGenerated(cacheKey, user.id, "drug-cards", { cards: generated, generatedAt });
    const cards = await db.orm.public.StudyCard.where({ userId: user.id }).all();
    return res.status(reuse ? 200 : 201).json({
      cards: cards.sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt))),
      created: saved,
      cached: reuse,
      generatedAt,
    });
  } catch (error) {
    console.error("save generated study flashcards", error);
    return res.status(500).json({ ...M.study_the_cards_were_built_but });
  }
});


/**
 * The explainer video, in steps that fit the function limit.
 *
 * A minute of video is a script, four to six narrations, four to six rendered
 * slides and a concat. Rendered in one request it passes the sixty-second
 * function limit and dies with nothing to show, which is why the feature never
 * shipped. So the work is split: the start call writes the script and saves the
 * job, one beat call renders one beat and saves its segment, and the finish call
 * joins the segments into the MP4. The client walks the steps and shows the
 * count, and a request that dies loses one beat rather than the whole video.
 */
type ExplainerJob = {
  jobId: string;
  userId: string;
  fileId: string;
  title: string;
  language: "ar" | "en";
  beats: { title: string; bullets: string[]; narration: string; figure?: number | null }[];
  narrations: string[];
  slides: string[];
  segments: string[];
  status: "script" | "beats" | "ready" | "failed";
  videoPath?: string;
  error?: string;
};

const explainerPath = (userId: string, jobId: string) => `recalldose/explainer/${userId}/${jobId}.json`;
const explainerSegmentPath = (userId: string, jobId: string, index: number) => `recalldose/explainer/${userId}/${jobId}-${index}.mp4`;
const explainerVideoPath = (userId: string, jobId: string) => `recalldose/explainer/${userId}/${jobId}.mp4`;

/**
 * The job lives in the database, not in the object store.
 *
 * Blob reads come back through a cache, and a job written one second ago was
 * read back stale: the same scene was narrated three times and the finish call
 * was told four scenes were done when five were. A row is read after write, so
 * the job moves forward every time.
 */
async function readJob(userId: string, jobId: string): Promise<ExplainerJob | null> {
  if (!safeId(jobId)) return null;
  const row = await db.orm.public.StoredFile.where({ pathname: explainerPath(userId, jobId) }).first();
  if (!row?.bytes) return null;
  try {
    const job = JSON.parse(Buffer.from(row.bytes as unknown as Uint8Array).toString("utf8")) as ExplainerJob;
    return job.userId === userId ? job : null;
  } catch {
    return null;
  }
}

async function writeJob(job: ExplainerJob): Promise<void> {
  const pathname = explainerPath(job.userId, job.jobId);
  const bytes = Buffer.from(JSON.stringify(job), "utf8");
  const row = { contentType: "application/json", size: bytes.length, bytes: new Uint8Array(bytes) };
  const existing = await db.orm.public.StoredFile.where({ pathname }).first();
  if (existing) await db.orm.public.StoredFile.where({ pathname }).update(row);
  else await db.orm.public.StoredFile.create({ pathname, ...row });
}

/** One scene's bytes, also kept in the database so a read after write is a read. */
async function putScene(pathname: string, bytes: Buffer, contentType: string): Promise<boolean> {
  try {
    const row = { contentType, size: bytes.length, bytes: new Uint8Array(bytes) };
    const existing = await db.orm.public.StoredFile.where({ pathname }).first();
    if (existing) await db.orm.public.StoredFile.where({ pathname }).update(row);
    else await db.orm.public.StoredFile.create({ pathname, ...row });
    return true;
  } catch (error) {
    console.error("explainer scene store failed", error instanceof Error ? error.message : "unknown error");
    return false;
  }
}

async function getScene(pathname: string): Promise<Buffer | null> {
  const row = await db.orm.public.StoredFile.where({ pathname }).first();
  return row?.bytes ? Buffer.from(row.bytes as unknown as Uint8Array) : null;
}


/**
 * The pictures the video may use, taken from the lecture itself.
 *
 * A medical lecture is mostly figures, and a scene that shows the student's own
 * diagram is worth more than a slide of bullet text. The figures are the ones
 * the upload already produced; if this lecture has none yet, one window of
 * pages is extracted here so the first video still has pictures to choose from.
 */
async function figuresForExplainer(userId: string, fileId: string): Promise<{ id: string; page: number; width: number; height: number; url: string }[]> {
  const toView = (rows: any[]) => rows
    .sort((a: any, b: any) => a.page - b.page || a.indexOnPage - b.indexOnPage)
    .map((figure: any) => ({
      id: figure.id,
      page: figure.page,
      width: figure.width,
      height: figure.height,
      url: "/api/study-tools/figures/" + figure.id + "/image",
    }));
  try {
    const existing = await db.orm.public.Figure.where({ userId, fileId }).all();
    if (existing.length) return toView(existing).slice(0, 24);
    const record = await db.orm.public.File.where({ id: fileId }).first();
    const extension = String((record as any)?.extension || "").toLowerCase();
    if (!record || extension !== ".pdf") return [];
    const stored = await readOriginal(originalPathname(userId, record.id, extension));
    if (!stored) return [];
    const bytes = Buffer.from(await new Response(stored.stream as any).arrayBuffer());
    const list = await extractFigures(bytes, { fromPage: 1, toPage: 8, maxFigures: 16 });
    for (const figure of list) {
      const storageKey = "recalldose/figures/" + userId + "/" + record.id + "/p" + figure.page + "-" + figure.index + ".png";
      const existingRow = await db.orm.public.Figure.where({ storageKey }).first().catch(() => null);
      if (existingRow) continue;
      const kept = await keepOriginal(storageKey, figure.png, "image/png");
      if (!kept) continue;
      await db.orm.public.Figure.create({
        fileId: record.id,
        userId,
        page: figure.page,
        indexOnPage: figure.index,
        storageKey,
        width: figure.width,
        height: figure.height,
        bytes: figure.png.length,
        source: "OWN_MATERIAL",
        attributionRequired: false,
      });
    }
    const after = await db.orm.public.Figure.where({ userId, fileId }).all();
    return toView(after).slice(0, 24);
  } catch (error) {
    console.error("explainer figures", error instanceof Error ? error.message : "unknown");
    return [];
  }
}

router.post("/lectures/:fileId/explainer", async (req, res) => {
  const user = await userFor(req);
  if (!user) return res.status(401).json({ ...M.api_please_sign_in });
  if (!explainerConfigured()) return res.status(503).json({ code: "EXPLAINER_NOT_CONFIGURED", message: "The video maker is not switched on for this site yet." });
  const lecture = await lectureFor(user.id, req.params.fileId);
  if (!lecture) return res.status(404).json({ ...M.api_that_lecture_is_not_in });
  if (lecture.material.length < 200) return res.status(400).json({ code: "SHORT_TEXT", message: "There is not enough readable text in this lecture to make a video from." });
  if (refuse(res, await consumeAiUse(user.id))) return;
  const language: "ar" | "en" = req.body?.language === "en" ? "en" : "ar";
  const topic = typeof req.body?.topic === "string" && req.body.topic.trim()
    ? req.body.topic.trim().slice(0, 160)
    : lecture.file.originalName.replace(/\.[a-z0-9]+$/i, "");
  try {
    const figures = await figuresForExplainer(user.id, lecture.file.id);
    const script = await writeScript(lecture.material, topic, language, figures.map((figure) => ({ page: figure.page, width: figure.width, height: figure.height })));
    const jobId = crypto.randomUUID();
    const job: ExplainerJob = {
      jobId,
      userId: user.id,
      fileId: lecture.file.id,
      title: script.title || topic,
      language,
      beats: script.beats,
      narrations: [],
      slides: [],
      segments: [],
      status: "script",
    };
    await writeJob(job);
    // The beats travel to the client in full: the slide for each scene is drawn
    // in the student's browser, which is the only place a font is guaranteed.
    // Each scene carries the picture chosen for it, as a URL the page can draw.
    const beats = job.beats.map((beat) => ({
      ...beat,
      figureUrl: typeof beat.figure === "number" && figures[beat.figure] ? figures[beat.figure].url : null,
      figurePage: typeof beat.figure === "number" && figures[beat.figure] ? figures[beat.figure].page : null,
    }));
    return res.status(201).json({ jobId, title: job.title, total: job.beats.length, done: 0, beats, figures: figures.length });
  } catch (error) {
    console.error("explainer script failed", error instanceof Error ? error.message : "unknown");
    return res.status(502).json({ code: "EXPLAINER_SCRIPT_FAILED", message: "The script for this video could not be written. Try again in a moment." });
  }
});

/**
 * The slide for one scene, drawn in the student's browser and uploaded as a PNG.
 *
 * This host has no font stack worth using: libass rendered every letter as an
 * empty box, English included, whatever font was bundled. The browser already
 * draws Arabic correctly everywhere else in the app, so the client draws the
 * slide at 1080x1920 and the server keeps it, then muxes it with the voice.
 */
router.post("/explainer/:jobId/slide", express.raw({ type: ["image/png", "video/webm"], limit: "12mb" }), async (req, res) => {
  const user = await userFor(req);
  if (!user) return res.status(401).json({ ...M.api_please_sign_in });
  const job = await readJob(user.id, req.params.jobId);
  if (!job) return res.status(404).json({ code: "EXPLAINER_NOT_FOUND", message: "That video job is not here any more." });
  const index = Math.max(0, Math.min(job.beats.length - 1, Number(req.query.index) || 0));
  const body = req.body as unknown;
  if (!Buffer.isBuffer(body) || body.length < 1000) {
    return res.status(400).json({ code: "EXPLAINER_SLIDE_EMPTY", message: "The slide image did not arrive." });
  }
  // A scene arrives either as one still or as a short piece of motion drawn in
  // the browser; the extension is what tells the muxer which it has.
  const moving = String(req.headers["content-type"] || "").includes("webm");
  const pathname = explainerSegmentPath(user.id, job.jobId, index).replace(/\.mp4$/, moving ? ".webm" : ".png");
  const saved = await putScene(pathname, body, moving ? "video/webm" : "image/png");
  if (!saved) return res.status(502).json({ code: "EXPLAINER_SLIDE_FAILED", message: "The slide could not be stored." });
  job.slides[index] = pathname;
  await writeJob(job);
  return res.json({ stored: true, index });
});

router.post("/explainer/:jobId/beat", async (req, res) => {
  const user = await userFor(req);
  if (!user) return res.status(401).json({ ...M.api_please_sign_in });
  const job = await readJob(user.id, req.params.jobId);
  if (!job) return res.status(404).json({ code: "EXPLAINER_NOT_FOUND", message: "That video job is not here any more." });
  if (job.status === "ready") return res.json({ status: "ready", done: job.segments.length, total: job.beats.length, videoUrl: `/api/study-tools/explainer/${job.jobId}/video` });
  const index = job.segments.length;
  if (index >= job.beats.length) {
    job.status = "beats";
    await writeJob(job);
    return res.json({ status: "beats", done: index, total: job.beats.length });
  }
  const beat = job.beats[index];
  const workDir = await workDirFor(job.jobId, index);
  try {
    // One scene is two requests, not one: the voice and the picture are each
    // slow enough on this host that doing both inside one invocation ran past
    // the sixty-second limit and returned nothing. The voice is asked for
    // first and stored, then the same scene is rendered from it.
    if (job.narrations.length <= index) {
      const audio = await narrate(beat.narration, workDir, index);
      const pathname = explainerSegmentPath(user.id, job.jobId, index).replace(/\.mp4$/, ".mp3");
      const saved = await putScene(pathname, await readBytes(audio), "audio/mpeg");
      if (!saved) throw new Error("voice could not be stored");
      job.narrations.push(pathname);
      await writeJob(job);
      return res.json({ status: "voice", done: index, total: job.beats.length, title: beat.title });
    }
    const voice = await getScene(job.narrations[index]);
    if (!voice) throw new Error("voice is missing");
    const audioPath = path.join(workDir, `beat-${index}.mp3`);
    await fs.writeFile(audioPath, voice);
    // The browser's slide when it arrived, the host's renderer only as a
    // fallback for a client that could not draw.
    let slide = "";
    const uploaded = job.slides?.[index] ? await getScene(job.slides[index]) : null;
    if (uploaded) {
      const extension = String(job.slides[index]).endsWith(".webm") ? ".webm" : ".png";
      slide = path.join(workDir, `slide-${index}${extension}`);
      await fs.writeFile(slide, uploaded);
    } else {
      slide = await renderSlide(beat, index, job.beats.length, workDir);
    }
    const file = await segment(slide, audioPath, workDir, index);
    const pathname = explainerSegmentPath(user.id, job.jobId, index);
    const saved = await putScene(pathname, await readBytes(file), "video/mp4");
    if (!saved) throw new Error("segment could not be stored");
    job.segments.push(pathname);
    job.status = job.segments.length >= job.beats.length ? "beats" : "script";
    await writeJob(job);
    return res.json({ status: job.status, done: job.segments.length, total: job.beats.length, title: beat.title });
  } catch (error) {
    console.error("explainer beat failed", error instanceof Error ? error.message : "unknown");
    job.status = "failed";
    job.error = error instanceof Error ? error.message.slice(0, 200) : "unknown error";
    await writeJob(job).catch(() => undefined);
    return res.status(502).json({ code: "EXPLAINER_BEAT_FAILED", message: "One scene of this video could not be made. Try again, and the finished scenes are kept." });
  }
});

router.post("/explainer/:jobId/finish", async (req, res) => {
  const user = await userFor(req);
  if (!user) return res.status(401).json({ ...M.api_please_sign_in });
  const job = await readJob(user.id, req.params.jobId);
  if (!job) return res.status(404).json({ code: "EXPLAINER_NOT_FOUND", message: "That video job is not here any more." });
  if (job.segments.length < job.beats.length) {
    return res.status(409).json({ code: "EXPLAINER_NOT_READY", message: "Some scenes are still being made.", done: job.segments.length, total: job.beats.length });
  }
  if (job.videoPath) return res.json({ status: "ready", videoUrl: `/api/study-tools/explainer/${job.jobId}/video` });
  const workDir = await workDirFor(job.jobId, 99);
  try {
    const local: string[] = [];
    for (let index = 0; index < job.segments.length; index += 1) {
      const bytes = await getScene(job.segments[index]);
      if (!bytes) throw new Error(`segment ${index} is missing`);
      const file = path.join(workDir, `seg-${index}.mp4`);
      await fs.writeFile(file, bytes);
      local.push(file);
    }
    const out = path.join(workDir, "explainer.mp4");
    await concat(local, workDir, out);
    const pathname = explainerVideoPath(user.id, job.jobId);
    const saved = await keepOriginal(pathname, await readBytes(out), "video/mp4");
    if (!saved) throw new Error("video could not be stored");
    job.videoPath = pathname;
    job.status = "ready";
    await writeJob(job);
    return res.json({ status: "ready", videoUrl: `/api/study-tools/explainer/${job.jobId}/video`, title: job.title });
  } catch (error) {
    console.error("explainer finish failed", error instanceof Error ? error.message : "unknown");
    return res.status(502).json({ code: "EXPLAINER_FINISH_FAILED", message: "The scenes are ready but the video could not be joined. Try finishing it again." });
  }
});

router.get("/explainer/:jobId", async (req, res) => {
  const user = await userFor(req);
  if (!user) return res.status(401).json({ ...M.api_please_sign_in });
  const job = await readJob(user.id, req.params.jobId);
  if (!job) return res.status(404).json({ code: "EXPLAINER_NOT_FOUND", message: "That video job is not here any more." });
  return res.json({
    jobId: job.jobId,
    status: job.status,
    title: job.title,
    done: job.segments.length,
    total: job.beats.length,
    videoUrl: job.videoPath ? `/api/study-tools/explainer/${job.jobId}/video` : null,
    error: job.error ?? null,
  });
});

router.get("/explainer/:jobId/video", async (req, res) => {
  const user = await userFor(req);
  if (!user) return res.status(401).json({ ...M.api_please_sign_in });
  const job = await readJob(user.id, req.params.jobId);
  if (!job?.videoPath) return res.status(404).json({ code: "EXPLAINER_NOT_FOUND", message: "That video is not ready yet." });
  // The finished file goes to the object store, whose reads are cached: one
  // short retry covers the moment between the write and the file being servable.
  let stored = await readOriginal(job.videoPath);
  if (!stored) {
    await new Promise((resolve) => setTimeout(resolve, 1500));
    stored = await readOriginal(job.videoPath);
  }
  if (!stored) return res.status(404).json({ code: "EXPLAINER_NOT_FOUND", message: "That video is not here any more." });
  res.setHeader("Content-Type", "video/mp4");
  res.setHeader("Cache-Control", "private, max-age=3600");
  const stream = Readable.fromWeb(stored.stream as any);
  stream.pipe(res);
});

router.post("/cards/:id/review", async (req, res) => {
  const user = await userFor(req);
  if (!user) return res.status(401).json({ ...M.api_please_sign_in });
  const rating = req.body?.rating;
  if (!["again", "hard", "easy"].includes(rating)) {
    return res.status(400).json({ ...M.study_choose_again_hard_or_easy });
  }
  try {
    const card = await db.orm.public.StudyCard.where({ id: req.params.id, userId: user.id }).first();
    if (!card) return res.status(404).json({ ...M.study_flashcard_not_found });
    const now = Temporal.Now.instant();
    const oldEase = Number(card.easeFactor || 2.5);
    const oldInterval = Number(card.intervalDays || 0);
    let easeFactor = oldEase;
    let intervalDays = 1;
    if (rating === "again") {
      easeFactor = Math.max(1.3, oldEase - 0.2);
      intervalDays = 1;
    } else if (rating === "hard") {
      easeFactor = Math.max(1.3, oldEase - 0.15);
      intervalDays = Math.max(1, Math.round((oldInterval || 1) * 1.2));
    } else {
      easeFactor = Math.min(3.2, oldEase + 0.15);
      intervalDays = card.reviewCount === 0 ? 3 : Math.max(2, Math.round((oldInterval || 1) * oldEase));
    }
    const nextReviewAt = now.add({ hours: intervalDays * 24 });
    const updated = await db.orm.public.StudyCard.where({ id: card.id, userId: user.id }).update({
      reviewCount: card.reviewCount + 1,
      easeFactor,
      intervalDays,
      lastRating: rating,
      lastReviewedAt: now,
      nextReviewAt,
    });
    return res.json({ card: updated, nextReviewAt: nextReviewAt.toString(), intervalDays, rating });
  } catch (error) {
    console.error("review flashcard", error);
    return res.status(500).json({ ...M.study_could_not_save_this_review });
  }
});

router.delete("/cards/:id", async (req, res) => {
  const user = await userFor(req);
  if (!user) return res.status(401).json({ ...M.api_please_sign_in });
  try {
    await migrateLegacyStudyData(user.id);
    await db.orm.public.StudyCard.where({ id: req.params.id, userId: user.id }).delete();
    const cards = await db.orm.public.StudyCard.where({ userId: user.id }).all();
    return res.json({ cards: cards.sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt))) });
  } catch (error) {
    console.error("delete study flashcard", error);
    return res.status(500).json({ ...M.study_could_not_delete_this_flashcard });
  }
});

/**
 * Deleting one uploaded lecture, and everything the app made from it.
 *
 * A student who uploads the wrong file - or a file with a patient's name in it -
 * had no way to take it back short of closing the whole account. This removes the
 * lecture for real: the stored original, the extracted text, the private exam set
 * built from it, its figures, and the access row that made it theirs. Nothing is
 * shared with anyone else, so nothing else is touched.
 */
router.delete("/uploads/:id", async (req, res) => {
  const user = await userFor(req);
  if (!user) return res.status(401).json({ ...M.api_please_sign_in });
  const id = String(req.params.id || "");
  if (!safeId(id)) return res.status(400).json({ ...M.study_invalid_file_reference });
  try {
    const access = await db.orm.public.FileAccess.where({ fileId: id, userId: user.id }).first();
    if (!access) return res.status(404).json({ ...M.study_that_upload_is_not_yours });
    const others = (await db.orm.public.FileAccess.where({ fileId: id }).all()) as Array<{ userId: string }>;
    if (others.some((entry) => entry.userId !== user.id)) {
      return res.status(409).json({ ...M.study_that_upload_is_shared });
    }

    const file = (await db.orm.public.File.where({ id: id }).first()) as { id: string; storageKey?: string | null } | null;
    if (!file) return res.status(404).json({ ...M.study_that_upload_is_not_yours });

    // The private exam set built from this lecture, with its questions and attempts.
    const sets = (await db.orm.public.LectureExamSet.where({ userId: user.id, fileId: id }).all()) as Array<{ id: string }>;
    for (const set of sets) {
      await db.orm.public.LectureExamSet.where({ id: set.id }).delete().catch(() => undefined);
    }
    await db.orm.public.Figure.where({ fileId: id }).delete().catch(() => undefined);
    await db.orm.public.FileAccess.where({ fileId: id, userId: user.id }).delete().catch(() => undefined);
    if (file.storageKey) {
      await db.orm.public.StoredFile.where({ pathname: file.storageKey }).delete().catch(() => undefined);
    }
    await db.orm.public.File.where({ id }).delete();
    // The bytes also live in the private store; a missing object is not an error.
    await deleteOriginal(originalPathname(user.id, id, (file as any).extension || "")).catch(() => undefined);

    const accesses = (await db.orm.public.FileAccess.where({ userId: user.id }).all()) as Array<{ fileId: string }>;
    return res.json({ deleted: id, remaining: accesses.length });
  } catch (error) {
    console.error("delete upload", error);
    return res.status(500).json({ ...M.study_could_not_delete_this_upload });
  }
});

router.get("/uploads", async (req, res) => {
  const user = await userFor(req); if (!user) return res.status(401).json({ ...M.api_please_sign_in });
  try {
    const accesses = await db.orm.public.FileAccess.where({ userId: user.id }).all();
    const records = await Promise.all(accesses.map(async (access: any) => {
      const file = await db.orm.public.File.where({ id: access.fileId }).first();
      if (!file) return null;
      // Whether the original bytes are still there, so the page offers a
      // download only for files that can actually be downloaded.
      const hasOriginal = await originalExists(originalPathname(user.id, file.id, file.extension || ""));
      return { id: file.id, originalName: file.originalName, mimeType: file.mimeType, sizeBytes: String(file.sizeBytes), status: file.status, uploadedAt: file.uploadedAt, processingError: file.processingError, hasOriginal };
    }));
    return res.json({ uploads: records.filter(Boolean) });
  } catch (error) { console.error("list uploads", error); return res.status(500).json({ ...M.study_could_not_list_uploads_check }); }
});

/**
 * The original lecture file back, to the student who uploaded it.
 *
 * Access is a FileAccess row, not a guessable id: an id alone gets nothing.
 * The bytes come from the private store, never from a public URL.
 */
router.get("/uploads/:id/file", async (req, res) => {
  const user = await userFor(req); if (!user) return res.status(401).json({ ...M.api_please_sign_in });
  const id = String(req.params.id || "");
  if (!safeId(id)) return res.status(400).json({ ...M.study_invalid_file_reference });
  try {
    const access = await db.orm.public.FileAccess.where({ fileId: id, userId: user.id }).first();
    if (!access) return res.status(404).json({ ...M.study_uploaded_file_not_found });
    const record = await db.orm.public.File.where({ id }).first();
    if (!record) return res.status(404).json({ ...M.study_uploaded_file_not_found });
    // A small file is kept as a database row even without a blob store, so this
    // asks the store rather than assuming which one answered at upload time.
    const stored = await readOriginal(originalPathname(user.id, record.id, record.extension || ""));
    if (!stored) {
      return res.status(404).json({ ...M.study_the_original_file_is_no });
    }
    res.setHeader("Content-Type", record.mimeType || "application/octet-stream");
    res.setHeader("Content-Disposition", `attachment; filename*=UTF-8''${encodeURIComponent(record.originalName || "lecture")}`);
    res.setHeader("X-Content-Type-Options", "nosniff");
    Readable.fromWeb(stored.stream as never).pipe(res);
  } catch (error) {
    console.error("download original lecture file", error instanceof Error ? error.message : "unknown error");
    if (!res.headersSent) return res.status(500).json({ ...M.study_could_not_read_the_original });
    res.end();
  }
});
router.get("/uploads/:id/text", async (req, res) => {
  const user = await userFor(req); if (!user) return res.status(401).json({ ...M.api_please_sign_in });
  try {
    const access = await db.orm.public.FileAccess.where({ userId: user.id, fileId: req.params.id }).first();
    if (!access) return res.status(404).json({ ...M.study_uploaded_file_not_found });
    const record = await db.orm.public.File.where({ id: req.params.id }).first();
    if (!record) return res.status(404).json({ ...M.study_uploaded_file_not_found });
    const storageKey = String(record.storageKey || "");
    if (storageKey && (path.basename(storageKey) !== storageKey || storageKey.includes(".."))) return res.status(400).json({ ...M.study_invalid_file_reference });
    const note = storageKey
      ? await db.orm.public.StudyNote.where({ id: storageKey, userId: user.id }).first()
      : null;
    const text = note ? String(note.content ?? "") : "";
    return res.json({ id: record.id, originalName: record.originalName, extractedText: text, hasText: Boolean(text) });
  } catch (error) { console.error("read extracted upload text", error); return res.status(500).json({ ...M.study_could_not_read_the_saved }); }
});

/**
 * The browser uploads the file itself.
 *
 * The host refuses request bodies over about 4.5 MB, so a twelve-megabyte
 * lecture can never travel through this function no matter how the server is
 * written. Instead the browser asks here for a short-lived permission to write
 * one path in the store, sends the bytes straight there, and tells us the
 * pathname afterwards. The bytes never pass through the API.
 */
router.get("/uploads/direct-path", async (req, res) => {
  const user = await userFor(req);
  if (!user) return res.status(401).json({ ...M.api_please_sign_in });
  if (!blobConfigured()) return res.status(503).json({ ...M.study_direct_upload_is_not_available });
  const ext = String(req.query.ext || "").toLowerCase();
  if (!allowedExtensions.has(ext)) return res.status(400).json({ ...M.study_upload_a_pdf_png_jpg });
  const fileId = crypto.randomUUID();
  return res.json({ fileId, pathname: originalPathname(user.id, fileId, ext) });
});

router.post("/uploads/direct", async (req, res) => {
  const user = await userFor(req);
  if (!user) return res.status(401).json({ ...M.api_please_sign_in });
  if (!blobConfigured()) return res.status(503).json({ ...M.study_direct_upload_is_not_available });
  try {
    const result = await handleUpload({
      body: req.body as HandleUploadBody,
      request: req,
      onBeforeGenerateToken: async (pathname) => {
        // One student can only ever write inside their own folder, and only the
        // file kinds this product accepts.
        if (!pathname.startsWith(`recalldose/lectures/${user.id}/`)) throw new Error("That path does not belong to you.");
        const ext = path.extname(pathname).toLowerCase();
        if (!allowedExtensions.has(ext)) throw new Error("Upload a PDF, PNG, JPG, WEBP, TXT or MD file.");
        return {
          allowedContentTypes: [
            "application/pdf", "image/png", "image/jpeg", "image/webp",
            "text/plain", "text/markdown", "application/octet-stream",
          ],
          maximumSizeInBytes: MAX_FILE_BYTES,
          addRandomSuffix: false,
          allowOverwrite: true,
        };
      },
      onUploadCompleted: async () => {
        // The browser tells us the pathname in its own request, so nothing is
        // recorded here: a callback that wrote rows could run twice.
      },
    });
    return res.json(result);
  } catch (error) {
    return res.status(400).json({ message: error instanceof Error ? error.message : "That upload could not be started." });
  }
});

router.post("/uploads/from-blob", async (req, res) => {
  const user = await userFor(req);
  if (!user) return res.status(401).json({ ...M.api_please_sign_in });
  if (!blobConfigured()) return res.status(503).json({ ...M.study_direct_upload_is_not_available });
  const pathname = typeof req.body?.pathname === "string" ? req.body.pathname : "";
  const originalName = path.basename(typeof req.body?.originalName === "string" ? req.body.originalName : "").slice(0, 255);
  if (!pathname.startsWith(`recalldose/lectures/${user.id}/`)) {
    return res.status(400).json({ ...M.study_that_file_does_not_belong });
  }
  const ext = path.extname(pathname).toLowerCase();
  const recordId = path.basename(pathname, ext);
  if (!allowedExtensions.has(ext) || !safeId(recordId)) {
    return res.status(400).json({ ...M.study_upload_a_pdf_png_jpg });
  }
  let info: { size: number; contentType?: string } | null = null;
  try {
    info = await blobHead(pathname);
  } catch {
    info = null;
  }
  if (!info) return res.status(404).json({ ...M.study_the_file_did_not_arrive });
  if (info.size > MAX_FILE_BYTES) return res.status(413).json({ ...M.study_this_file_is_larger_than });
  if (info.size === 0) return res.status(400).json({ ...M.study_the_selected_file_is_empty });
  if (refuse(res, await uploadGate(user.id, info.size))) return;
  try {
    await db.orm.public.File.create({
      id: recordId,
      originalName: originalName || `lecture${ext}`,
      storageKey: `upload-${recordId}`,
      mimeType: info.contentType || "application/octet-stream",
      extension: ext,
      sizeBytes: BigInt(info.size),
      sha256: "",
      type: ext === ".pdf" ? "PDF" : [".txt", ".md"].includes(ext) ? "TXT" : "OTHER",
      status: "PROCESSING",
      processingError: null,
      uploadedAt: Temporal.Now.instant(),
      processedAt: null,
    });
    await db.orm.public.FileAccess.create({ fileId: recordId, userId: user.id });
  } catch (error) {
    console.error("direct upload save failed", error instanceof Error ? error.message : "unknown error");
    return res.status(503).json({ ...M.study_the_file_arrived_but_could });
  }
  return res.status(202).json({
    upload: {
      id: recordId,
      originalName: originalName || `lecture${ext}`,
      status: "PROCESSING",
      sizeBytes: info.size,
      extractedText: "",
      extractionMethod: "",
      extractionPending: true,
      hasText: false,
      figures: 0,
      figuresPending: false,
      originalKept: true,
      originalNoteCode: "SAVED",
      originalNote: "Your file is saved with your notes, and you can download it again from this page.",
      note: "Your file is saved. Reading its text now.",
    },
  });
});

router.post("/upload", async (req, res) => {
  const user = await userFor(req);
  if (!user) return res.status(401).json({ ...M.api_please_sign_in });

  upload.single("file")(req, res, async (uploadError) => {
    if (uploadError) {
      const tooLarge = uploadError instanceof multer.MulterError && uploadError.code === "LIMIT_FILE_SIZE";
      return res.status(tooLarge ? 413 : 400).json({
        message: tooLarge
          ? "This file is larger than the 12 MB upload limit. Choose a smaller file."
          : uploadError.message || "That file could not be accepted. Upload a PDF, PNG, JPG, WEBP, TXT or MD file.",
      });
    }

    const file = req.file;
    if (!file?.buffer) return res.status(400).json({ ...M.study_choose_a_file_to_upload });
    if (file.buffer.length === 0) {
      return res.status(400).json({ ...M.study_the_selected_file_is_empty_2 });
    }

    // The plan decides the largest file and how many uploads a day, and it is
    // checked here, before the text extraction does any work.
    if (refuse(res, await uploadGate(user.id, file.buffer.length))) return;

    const ext = path.extname(file.originalname).toLowerCase();
    // The host refuses request bodies over 4.5 MB, so a document above this never
    // arrives whole. Photos are shrunk in the browser and stay far below it.
    const isPhotoUpload = [".png", ".jpg", ".jpeg", ".webp"].includes(ext);
    if (!isPhotoUpload && file.buffer.length > 4 * 1024 * 1024) {
      return res.status(413).json({ ...M.study_documents_are_limited_to_4 });
    }
    const sha256 = crypto.createHash("sha256").update(file.buffer).digest("hex");
    const requestedLanguage = req.body?.ocrLanguage;
    const ocrLanguage: "eng" | "ara" | "eng+ara" =
      requestedLanguage === "ara" || requestedLanguage === "eng+ara" ? requestedLanguage : "eng";

    // Save the file and answer now. Reading the text happens in its own request
    // (POST /uploads/:id/extract), because a 22-slide PDF spent the whole
    // serverless budget here: the lecture was saved and the student still saw a
    // failure. The row carries the state so the page can always say where it is.
    const recordId = crypto.randomUUID();
    const originalPath = originalPathname(user.id, recordId, ext);
    const tooLargeToKeep = !blobConfigured() && file.buffer.length > DB_FILE_LIMIT;
    if (tooLargeToKeep) {
      return res.status(413).json({
        ...M.study_this_file_is_too_large,
      });
    }
    const originalKept = await keepOriginal(originalPath, file.buffer, file.mimetype || "application/octet-stream");
    if (!originalKept) {
      return res.status(503).json({ ...M.study_your_file_could_not_be });
    }

    const now = Temporal.Now.instant();
    try {
      await db.orm.public.File.create({
        id: recordId,
        originalName: path.basename(file.originalname).slice(0, 255),
        // Unique per row: the column is unique, and a shared empty placeholder
        // collided as soon as a second file was waiting to be read.
        storageKey: `upload-${recordId}`,
        mimeType: file.mimetype || "application/octet-stream",
        extension: ext,
        sizeBytes: BigInt(file.buffer.length),
        sha256,
        type: ext === ".pdf" ? "PDF" : [".txt", ".md"].includes(ext) ? "TXT" : "OTHER",
        status: "PROCESSING",
        processingError: null,
        uploadedAt: now,
        processedAt: null,
      });
      await db.orm.public.FileAccess.create({ fileId: recordId, userId: user.id });
    } catch (error) {
      console.error("study upload save failed", error instanceof Error ? error.message : "unknown error");
      return res.status(503).json({ ...M.study_the_file_arrived_but_could });
    }

    return res.status(202).json({
      upload: {
        id: recordId,
        originalName: path.basename(file.originalname).slice(0, 255),
        status: "PROCESSING",
        sizeBytes: file.buffer.length,
        extractedText: "",
        extractionMethod: "",
        extractionPending: true,
        hasText: false,
        figures: 0,
        figuresPending: false,
        originalKept: true,
        originalNoteCode: "SAVED",
        originalNote: "Your file is saved with your notes, and you can download it again from this page.",
        note: "Your file is saved. Reading its text now.",
      },
    });
  });
});

/**
 * Reads the text of a saved upload. One request of its own, so a long PDF never
 * has to finish inside the upload request. Safe to call again: a lecture that is
 * already read answers with its text instead of reading it twice.
 */
router.post("/uploads/:id/extract", async (req, res) => {
  const user = await userFor(req);
  if (!user) return res.status(401).json({ ...M.api_please_sign_in });
  const id = String(req.params.id || "");
  if (!safeId(id)) return res.status(400).json({ ...M.study_invalid_file_reference });
  try {
    const access = await db.orm.public.FileAccess.where({ fileId: id, userId: user.id }).first();
    if (!access) return res.status(404).json({ ...M.study_uploaded_file_not_found });
    const record = await db.orm.public.File.where({ id }).first();
    if (!record) return res.status(404).json({ ...M.study_uploaded_file_not_found });
    const existingNote = record.storageKey
      ? await db.orm.public.StudyNote.where({ id: String(record.storageKey), userId: user.id }).first()
      : null;
    const existingText = String(existingNote?.content ?? "");
    if (existingText.trim().length > 0) {
      return res.json({
        upload: {
          id: record.id,
          originalName: record.originalName,
          status: "READY",
          sizeBytes: Number(record.sizeBytes ?? 0),
          extractedText: existingText,
          extractionMethod: "saved",
          extractionPending: false,
          hasText: true,
          figures: 0,
          figuresPending: false,
          originalKept: true,
          originalNoteCode: "SAVED",
          originalNote: "Your file is saved with your notes, and you can download it again from this page.",
          note: "Extracted text is for study support; verify it against the original lecture.",
        },
      });
    }

    const ext = String(record.extension ?? "").toLowerCase();
    const requestedLanguage = req.body?.ocrLanguage;
    const ocrLanguage: "eng" | "ara" | "eng+ara" =
      requestedLanguage === "ara" || requestedLanguage === "eng+ara" ? requestedLanguage : "eng";
    const stored = await readOriginal(originalPathname(user.id, record.id, ext));
    if (!stored) {
      await db.orm.public.File.where({ id }).update({ status: "FAILED", processingError: "The original file is no longer in storage." }).catch(() => undefined);
      return res.status(410).json({ ...M.study_the_file_itself_is_no });
    }
    const chunks: Buffer[] = [];
    for await (const chunk of stored.stream as unknown as AsyncIterable<Uint8Array>) chunks.push(Buffer.from(chunk));
    const buffer = Buffer.concat(chunks);

    await db.orm.public.File.where({ id }).update({ status: "PROCESSING", processingError: null }).catch(() => undefined);

    let extracted: { text: string; method: string };
    try {
      // Reading a photo runs an OCR engine that can stall on a serverless host.
      // A hard ceiling turns an endless spinner into an answer the student can act on.
      extracted = await Promise.race([
        extractText(buffer, ext, ocrLanguage),
        new Promise<never>((_, reject) => {
          const limit = Number(process.env.STUDY_EXTRACT_TIMEOUT_MS) > 0 ? Number(process.env.STUDY_EXTRACT_TIMEOUT_MS) : 45_000;
          const timer = setTimeout(() => reject(new Error("text-extraction-timeout")), limit);
          if (typeof (timer as any).unref === "function") (timer as any).unref();
        }),
      ]);
    } catch (error) {
      console.error("study extract failed", { extension: ext, errorName: error instanceof Error ? error.name : "UnknownError" });
      const timedOut = error instanceof Error && error.message === "text-extraction-timeout";
      const busy = error instanceof Error && error.message === "photo-reading-busy";
      await db.orm.public.File.where({ id }).update({
        status: "FAILED",
        processingError: timedOut ? "Reading took too long." : error instanceof Error ? error.message.slice(0, 200) : "unknown error",
      }).catch(() => undefined);
      return res.status(422).json({
        retryable: timedOut,
        message: busy
          ? ext === ".pdf"
            ? "Reading this scanned PDF with the model has used up today's free allowance, so it is unavailable until tomorrow. A PDF with selectable text still reads normally."
            : "Photo reading has used up today's free allowance, so it is unavailable until tomorrow. A PDF or a text file still reads normally; try one of those instead."
          : error instanceof Error && error.message === "photo-reading-failed"
          ? "This photo could not be read. Check that the page is sharp and the whole page is in the frame, then try again, or upload the PDF."
          : error instanceof Error && error.message === "photo-reading-not-configured"
          ? "Photo reading is not set up on this site yet. Upload the PDF instead, or ask for it to be switched on."
          : timedOut
          ? "Reading this file took too long, so it was stopped. Your file is saved; try reading it again, and if it keeps stopping, upload a smaller PDF."
          : ext === ".pdf"
            ? "This PDF could not be read. Check that it opens normally and is not password-protected, then try again, or photograph the pages and upload the photo."
            : "The file is saved but its text could not be read. Try a clearer image or a supported text file.",
      });
    }

    const text = plainText(extracted.text).slice(0, 100_000);
    let noteId: string | null = null;
    if (text) {
      const note = await db.orm.public.StudyNote.create({
        userId: user.id,
        title: path.basename(record.originalName || "Uploaded material").slice(0, 200) || "Uploaded material",
        subject: "Uploaded material",
        content: text,
      });
      noteId = note.id;
    }
    if (text) {
      // The free window starts here: the first lecture that actually read.
      await startTrialClock(user.id).catch(() => undefined);
    }
    const noTextReason = "No text could be read from this file. If it is a scan, upload clearer page images.";
    await db.orm.public.File.where({ id }).update({
      storageKey: noteId ?? `upload-${record.id}`,
      status: text ? "READY" : "FAILED",
      processedAt: Temporal.Now.instant(),
      processingError: text ? null : noTextReason,
    }).catch(() => undefined);

    // A file that could not be read used to come back as a silent 200 with an
    // empty text: the row looked ready and unread at once, so nothing retried it
    // and the student was never told why. Say it failed, and say why.
    if (!text) {
      return res.status(422).json({ ...M.study_reading_this_file_did_not, message: noTextReason, retryable: true });
    }

    return res.json({
      upload: {
        id: record.id,
        originalName: record.originalName,
        status: "READY",
        sizeBytes: Number(record.sizeBytes ?? 0),
        extractedText: text,
        extractionMethod: extracted.method,
        extractionPending: false,
        hasText: Boolean(text),
        figures: 0,
        figuresPending: false,
        originalKept: true,
        originalNoteCode: "SAVED",
        originalNote: "Your file is saved with your notes, and you can download it again from this page.",
        note: text
          ? "Extracted text is for study support; verify it against the original lecture."
          : "No text could be read from this file. If it is a scan, upload clearer page images.",
      },
    });
  } catch (error) {
    console.error("study extract route failed", error instanceof Error ? error.message.slice(0, 300) : "unknown error");
    return res.status(503).json({ ...M.study_reading_this_file_did_not });
  }
});

/**
 * Page images for an uploaded PDF, a window of pages per request.
 *
 * The browser calls this in a loop after a successful upload, so a long lecture never
 * has to be finished inside one serverless invocation. Each call answers with the next
 * page to ask for, or done.
 */
router.post("/uploads/:id/figures", async (req, res) => {
  const user = await userFor(req);
  if (!user) return res.status(401).json({ ...M.api_please_sign_in });
  const id = String(req.params.id || "");
  if (!safeId(id)) return res.status(400).json({ ...M.study_invalid_file_reference });
  if (!blobConfigured()) return res.json({ saved: 0, done: true, reason: "storage-not-configured" });
  try {
    const access = await db.orm.public.FileAccess.where({ fileId: id, userId: user.id }).first();
    if (!access) return res.status(404).json({ ...M.study_uploaded_file_not_found });
    const record = await db.orm.public.File.where({ id }).first();
    if (!record) return res.status(404).json({ ...M.study_uploaded_file_not_found });
    const stored = await readOriginal(originalPathname(user.id, record.id, (record as any).extension || ""));
    if (!stored) return res.json({ saved: 0, done: true, reason: "original-not-kept" });
    const fromPage = Math.max(1, Math.floor(Number(req.body?.fromPage) || 1));
    const windowSize = 6;
    const bytes = Buffer.from(await new Response(stored.stream as any).arrayBuffer());
    const list = await extractFigures(bytes, { fromPage, toPage: fromPage + windowSize - 1, maxFigures: 24 });
    let saved = 0;
    for (const figure of list) {
      const storageKey = "recalldose/figures/" + user.id + "/" + record.id + "/p" + figure.page + "-" + figure.index + ".png";
      const existing = await db.orm.public.Figure.where({ storageKey }).first().catch(() => null);
      if (existing) continue;
      const kept = await keepOriginal(storageKey, figure.png, "image/png");
      if (!kept) continue;
      await db.orm.public.Figure.create({
        fileId: record.id,
        userId: user.id,
        page: figure.page,
        indexOnPage: figure.index,
        storageKey,
        width: figure.width,
        height: figure.height,
        bytes: figure.png.length,
        source: "OWN_MATERIAL",
        attributionRequired: false,
      });
      saved += 1;
    }
    const meta = list as unknown as { lastPage?: number; totalPages?: number };
    const lastPage = meta.lastPage ?? fromPage;
    const totalPages = meta.totalPages ?? lastPage;
    return res.json({ saved, done: lastPage >= totalPages, fromPage, lastPage, totalPages, nextPage: lastPage >= totalPages ? null : lastPage + 1 });
  } catch (error) {
    console.error("figure pass failed", error instanceof Error ? error.message : "unknown error");
    // A page that will not render is not a reason to keep the student waiting.
    return res.json({ saved: 0, done: false, retryable: true });
  }
});

/** The figures this student has, newest first, with the credit that belongs to each. */
router.get("/figures", async (req, res) => {
  const user = await userFor(req);
  if (!user) return res.status(401).json({ ...M.study_please_sign_in_to_see });
  const fileId = typeof req.query.fileId === "string" ? req.query.fileId : null;
  try {
    if (fileId) {
      const access = await db.orm.public.FileAccess.where({ fileId, userId: user.id }).first();
      if (!access) return res.status(404).json({ ...M.study_that_file_is_not_in });
    }
    const rows = await db.orm.public.Figure.where(fileId ? { userId: user.id, fileId } : { userId: user.id }).all();
    return res.json({
      figures: rows
        .sort((a, b) => a.page - b.page || a.indexOnPage - b.indexOnPage)
        .map((figure) => ({
          id: figure.id,
          fileId: figure.fileId,
          page: figure.page,
          width: figure.width,
          height: figure.height,
          url: "/api/study-tools/figures/" + figure.id + "/image",
          source: figure.source,
          attributionRequired: figure.attributionRequired,
          credit: figure.credit,
          creditUrl: figure.creditUrl,
          licence: figure.licence,
          licenceUrl: figure.licenceUrl,
          modified: figure.modified,
        })),
    });
  } catch (error) {
    console.error("list figures", error);
    return res.status(500).json({ ...M.study_could_not_load_your_figures });
  }
});

/** One figure, served only to the student whose material it came from. */
router.get("/figures/:figureId/image", async (req, res) => {
  const user = await userFor(req);
  if (!user) return res.status(401).json({ ...M.api_please_sign_in });
  const figure = await db.orm.public.Figure.where({ id: req.params.figureId, userId: user.id }).first();
  if (!figure) return res.status(404).json({ ...M.study_figure_not_found });
  const stored = await readOriginal(figure.storageKey);
  if (!stored) return res.status(404).json({ ...M.study_that_figure_is_no_longer });
  const bytes = Buffer.from(await new Response(stored.stream as ReadableStream).arrayBuffer());
  res.setHeader("Content-Type", "image/png");
  res.setHeader("Cache-Control", "private, max-age=86400");
  return res.send(bytes);
});

/**
 * The lecture a student owns, or null. The FileAccess row is the gate: another
 * student's file id answers exactly like a file that does not exist.
 */
async function lectureFor(userId: string, fileId: string) {
  const access = await db.orm.public.FileAccess.where({ fileId, userId }).first();
  if (!access) return null;
  const file = await db.orm.public.File.where({ id: fileId }).first();
  if (!file) return null;
  const note = await db.orm.public.StudyNote.where({ id: file.storageKey, userId }).first();
  const material = (note?.content ?? "").trim();
  return { file, material };
}

/**
 * What the student's profile says, what the uploaded material says about itself,
 * and whether the two disagree. The pages ask this before they generate anything,
 * so a third-year medicine lecture never gets explained to a second-year dentistry
 * student as if it were theirs.
 */
router.get("/lectures/:fileId/scope", async (req, res) => {
  const user = await userFor(req);
  if (!user) return res.status(401).json({ ...M.api_please_sign_in });
  const lecture = await lectureFor(user.id, req.params.fileId);
  if (!lecture) return res.status(404).json({ ...M.api_that_lecture_is_not_in });
  const profile = await studentScope(user.id);
  const material = materialScope(lecture.material, lecture.file.originalName ?? "");
  const verdict = scopeMismatch(profile, material);
  return res.json({
    profile,
    material,
    mismatch: verdict.mismatch,
    reason: verdict.reason,
  });
});

router.post("/lectures/:fileId/summary", async (req, res) => {
  const user = await userFor(req);
  if (!user) return res.status(401).json({ ...M.study_please_sign_in_to_summarise });
  const lecture = await lectureFor(user.id, req.params.fileId);
  if (!lecture) return res.status(404).json({ ...M.api_that_lecture_is_not_in });
  if (lecture.material.length < 200) {
    return res.status(400).json({ code: "SHORT_TEXT", message: "There is not enough readable text in this lecture to summarise. If it is a scan, upload clearer page images." });
  }
  const summaryLanguage: "ar" | "en" = req.body?.language === "en" ? "en" : "ar";
  const summaryKey = lectureKey(user.id, "lecture-summary", lecture.material, "", summaryLanguage);
  const storedSummary = await readGenerated<Record<string, unknown>>(summaryKey, user.id);
  if (storedSummary) {
    return res.json({ ...storedSummary, fileId: lecture.file.id, fileName: lecture.file.originalName, groundedIn: "your uploaded material only", cached: true });
  }
  if (refuse(res, await consumeAiUse(user.id))) return;
  try {
    const summary = await summariseLecture(lecture.material, await studentScope(user.id), summaryLanguage);
    await writeGenerated(summaryKey, user.id, "lecture-summary", summary);
    return res.json({ ...summary, fileId: lecture.file.id, fileName: lecture.file.originalName, groundedIn: "your uploaded material only", cached: false });
  } catch (error) {
    const reason = error instanceof Error ? error.message : "unknown error";
    console.error("lecture summary", reason);
    // Say which failure it was: out of allowance, not switched on, or slow.
    if (reason === "AI_QUOTA_EXHAUSTED") {
      return res.status(429).json({ ...M.study_the_free_ai_allowance_for_2, retryable: true, quotaExhausted: true });
    }
    if (reason === "AI_NOT_CONFIGURED") {
      return res.status(503).json({ ...M.study_writing_a_summary_is_not, retryable: false });
    }
    return res.status(502).json({ ...M.study_the_summary_did_not_come, retryable: true });
  }
});

router.post("/lectures/:fileId/questions", async (req, res) => {
  const user = await userFor(req);
  if (!user) return res.status(401).json({ ...M.study_please_sign_in_to_build });
  const lecture = await lectureFor(user.id, req.params.fileId);
  if (!lecture) return res.status(404).json({ ...M.api_that_lecture_is_not_in });
  if (lecture.material.length < 200) {
    return res.status(400).json({ code: "SHORT_TEXT", message: "There is not enough readable text in this lecture to build questions from." });
  }
  const count = Math.min(15, Math.max(4, Number(req.body?.count ?? 8)));
  const questionKey = lectureKey(user.id, "lecture-questions", lecture.material, String(count));
  const storedQuestions = await readGenerated<Record<string, unknown>>(questionKey, user.id);
  if (storedQuestions) {
    return res.json({ ...storedQuestions, fileId: lecture.file.id, fileName: lecture.file.originalName, groundedIn: "your uploaded material only", cached: true });
  }
  if (refuse(res, await consumeAiUse(user.id))) return;
  try {
    const result = await expectedQuestions(lecture.material, count, await studentScope(user.id));
    await writeGenerated(questionKey, user.id, "lecture-questions", result);
    return res.json({ ...result, fileId: lecture.file.id, fileName: lecture.file.originalName, groundedIn: "your uploaded material only", cached: false });
  } catch (error) {
    const reason = error instanceof Error ? error.message : "unknown error";
    console.error("lecture questions", reason);
    if (reason === "AI_QUOTA_EXHAUSTED") {
      return res.status(429).json({ ...M.study_the_free_ai_allowance_for, retryable: true, quotaExhausted: true });
    }
    if (reason === "AI_NOT_CONFIGURED") {
      return res.status(503).json({ ...M.study_writing_practice_questions_is_not, retryable: false });
    }
    return res.status(502).json({ ...M.study_the_question_writer_did_not, retryable: true });
  }
});

/** The text to read aloud. No model call and no cost: it is the student's own words. */
router.get("/lectures/:fileId/listen", async (req, res) => {
  const user = await userFor(req);
  if (!user) return res.status(401).json({ ...M.study_please_sign_in_to_listen });
  const lecture = await lectureFor(user.id, req.params.fileId);
  if (!lecture) return res.status(404).json({ ...M.api_that_lecture_is_not_in });
  return res.json({
    fileId: lecture.file.id,
    fileName: lecture.file.originalName,
    text: listeningText(lecture.material),
    source: "your uploaded material only",
  });
});

/** The lectures this student can summarise, question and listen to. */
router.get("/lectures", async (req, res) => {
  const user = await userFor(req);
  if (!user) return res.status(401).json({ ...M.study_please_sign_in_to_see_2 });
  const accesses = await db.orm.public.FileAccess.where({ userId: user.id }).all();
  const lectures = [];
  for (const access of accesses) {
    const file = await db.orm.public.File.where({ id: access.fileId }).first();
    if (!file) continue;
    const note = await db.orm.public.StudyNote.where({ id: file.storageKey, userId: user.id }).first();
    const status = String((file as any).status ?? "READY");
    lectures.push({
      fileId: file.id,
      name: file.originalName,
      readable: (note?.content ?? "").trim().length >= 200,
      characters: (note?.content ?? "").trim().length,
      uploadedAt: file.uploadedAt,
      status,
      reading: status === "PROCESSING",
    });
  }
  // One row per file: a re-upload of the same lecture must not become a second
  // row whose buttons are dead. Keep the copy whose text was read, then the one
  // with more characters, then the newest.
  const best: Map<string, (typeof lectures)[number]> = new Map();
  for (const row of lectures) {
    const key = String(row.name ?? "").trim().toLowerCase();
    const kept = best.get(key);
    if (!kept) { best.set(key, row); continue; }
    const takeRow = row.readable !== kept.readable
      ? row.readable
      : row.characters !== kept.characters
        ? row.characters > kept.characters
        : String(row.uploadedAt) > String(kept.uploadedAt);
    if (takeRow) best.set(key, row);
  }
  return res.json({ lectures: [...best.values()].sort((a, b) => String(b.uploadedAt).localeCompare(String(a.uploadedAt))) });
});

/**
 * The voice for one card's video. Not a model call, so it does not touch the
 * plan's AI allowance. The MP3 is made and stored before the URL is handed back,
 * and a failure comes back as a plain "silent video" answer rather than an error.
 */
router.post("/cards/:cardId/voice", async (req, res) => {
  const user = await userFor(req);
  if (!user) return res.status(401).json({ ...M.study_please_sign_in_to_make });
  const card = await db.orm.public.StudyCard.where({ id: req.params.cardId, userId: user.id }).first();
  if (!card) return res.status(404).json({ ...M.study_card_not_found });
  try {
    const teacher = await teacherForUser(user.id);
    const result = await voiceForCard(user.id, card.id, { front: card.front, mnemonic: card.mnemonic, back: card.back }, teacher);
    return res.json(result);
  } catch (error) {
    console.error("card voice", error instanceof Error ? error.message : "unknown error");
    return res.json({ available: false, reason: "The voice is unavailable right now. The card still makes a silent video." });
  }
});

/**
 * The student's teacher voice, and the set they can choose from.
 *
 * Nothing here synthesises anything: the list is a config file and the choice is
 * one column. The preview a student hears before choosing is their own device
 * speaking, so picking a voice costs no AI request.
 */
router.get("/teacher-voice", async (req, res) => {
  const user = await userFor(req);
  if (!user) return res.status(401).json({ ...M.api_please_sign_in });
  const current = await teacherForUser(user.id);
  return res.json({
    current: current.id,
    teachers: teachers().map((entry) => ({ id: entry.id, name: entry.name, nameEn: entry.nameEn })),
  });
});

/** Changes the teacher. Their next spoken word uses the new voice. */
router.put("/teacher-voice", async (req, res) => {
  const user = await userFor(req);
  if (!user) return res.status(401).json({ ...M.api_please_sign_in });
  const teacher = await setTeacherForUser(user.id, String(req.body?.teacherId ?? ""));
  if (!teacher) return res.status(400).json({ ...M.study_that_voice_is_not_one });
  return res.json({ current: teacher.id, teachers: teachers().map((entry) => ({ id: entry.id, name: entry.name, nameEn: entry.nameEn })) });
});

/** The cached voice, served only to the card's owner. */
router.get("/cards/:cardId/voice", async (req, res) => {
  const user = await userFor(req);
  if (!user) return res.status(401).json({ ...M.api_please_sign_in });
  const card = await db.orm.public.StudyCard.where({ id: req.params.cardId, userId: user.id }).first();
  if (!card) return res.status(404).json({ ...M.study_card_not_found });
  const stored = await readCardVoice(user.id, card.id, await teacherForUser(user.id));
  if (!stored) return res.status(404).json({ ...M.study_this_card_has_no_voice });
  const bytes = Buffer.from(await new Response(stored.stream as ReadableStream).arrayBuffer());
  res.setHeader("Content-Type", "audio/mpeg");
  res.setHeader("Cache-Control", "private, max-age=86400");
  return res.send(bytes);
});

export default router;
