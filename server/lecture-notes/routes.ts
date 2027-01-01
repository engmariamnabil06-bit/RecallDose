/**
 * The HTTP side of lecture notes: add a lecture, watch it, read it.
 *
 * Three decisions are visible here.
 *
 * 1. A link is checked before a job exists. A student who pastes a YouTube link
 *    gets the Arabic sentence that says why and what to do instead, immediately,
 *    instead of a job that dies two minutes later.
 *
 * 2. The work is a job with a status, because a lecture is minutes of processing.
 *    The route that starts it returns as soon as the row exists; the page polls
 *    the same row.
 *
 * 3. Nothing here is shared. Every query carries the signed-in student's id, so a
 *    lecture note is as private as the material it came from - which is the rule
 *    the product already holds for uploaded material.
 */
import { Readable } from "node:stream";
import { Router } from "express";
import multer from "multer";
import { getSessionUser } from "../auth/sessionUser.js";
import { consumeAiUse, refuse, uploadGate } from "../plans/entitlements.js";
import { MAX_LECTURE_BYTES, resolveLectureLink, uploadRefusalMessage } from "./source.js";
import { createLectureNote, deleteLectureNote, getLectureNote, listLectureNotes } from "./store.js";
import { audioAllowance, audioBudget } from "./quota.js";
import { downloadMedia, materializeMedia, processLectureNote, storedMediaToBuffer } from "./pipeline.js";
import { keepOriginal, originalPathname, readOriginal } from "../study-tools/file-store.js";
import { entitlementsFor, PLAN_LIMITS } from "../plans/entitlements.js";

const router = Router();

/**
 * Uploads stay in memory only long enough to reach storage. A lecture is a large
 * file, so the cap here is the same one the source rules use, and a file over it
 * is refused with a sentence rather than a stack trace.
 */
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_LECTURE_BYTES, files: 1 },
});

async function userFor(req: any) {
  const part = req.headers.cookie?.split(";").find((value: string) => value.trim().startsWith("session="));
  if (!part) return null;
  try {
    return await getSessionUser(decodeURIComponent(part.trim().slice("session=".length)));
  } catch {
    return null;
  }
}

/** Everything the student has turned into a note, newest first. */
router.get("/", async (req, res) => {
  const user = await userFor(req);
  if (!user) return res.status(401).json({ error: "لازم تسجلي دخول الأول." });
  const notes = await listLectureNotes(user.id);
  const budget = await audioBudget(user.id);
  res.json({
    budget,
    notes: notes.map((note) => ({
      id: note.id,
      title: note.title,
      status: note.status,
      sourceKind: note.sourceKind,
      createdAt: note.createdAt,
      sections: note.note?.sections.length ?? 0,
      figures: note.note?.sections.reduce((total, section) => total + section.figures.length, 0) ?? 0,
      countedMinutes: Math.round((note.note?.countedSeconds ?? 0) / 60),
    })),
  });
});

/**
 * One lecture: the map for everyone, the full note for the plans that include it.
 *
 * The map is the free layer on purpose. A student who cannot pay still gets
 * something worth opening - the whole lecture on one page - and the details,
 * terms and questions are what the paid plans add.
 */
router.get("/:id", async (req, res) => {
  const user = await userFor(req);
  if (!user) return res.status(401).json({ error: "لازم تسجلي دخول الأول." });
  const note = await getLectureNote(user.id, req.params.id);
  if (!note) return res.status(404).json({ error: "المذكرة دي مش موجودة." });

  const { plan } = await entitlementsFor(user.id);
  const fullNotes = PLAN_LIMITS[plan].fullNotes;
  const stored = note.note;
  res.json({
    id: note.id,
    title: note.title,
    status: note.status,
    error: note.errorMessage,
    plan,
    fullNotes,
    map: stored?.map ?? null,
    note: fullNotes ? stored : stored ? { ...stored, sections: [], questions: [], gaps: [], locked: true } : null,
  });
});

/** A link the student pasted. Refused here, in Arabic, when it cannot be fetched. */
router.post("/link", async (req, res) => {
  const user = await userFor(req);
  if (!user) return res.status(401).json({ error: "لازم تسجلي دخول الأول." });

  const gate = await uploadGate(user.id, 0);
  if (refuse(res, gate)) return;

  const resolved = resolveLectureLink(String(req.body?.url ?? ""));
  if (!resolved.ok) return res.status(422).json({ error: resolved.message, code: resolved.code });

  const allowance = await consumeAiUse(user.id);
  if (refuse(res, allowance)) return;

  const row = await createLectureNote({
    userId: user.id,
    title: String(req.body?.title ?? "").trim() || titleFromUrl(resolved.fetchUrl),
    sourceKind: "link",
    sourceLabel: resolved.fetchUrl,
  });
  res.status(201).json({ id: row.id, status: row.status, title: row.title });
});

/** A recording the student uploaded. */
router.post("/upload", upload.single("file"), async (req, res) => {
  const user = await userFor(req);
  if (!user) return res.status(401).json({ error: "لازم تسجلي دخول الأول." });
  const file = req.file;
  if (!file) return res.status(422).json({ error: "مفيش ملف وصل. جربي ترفعي المحاضرة تاني." });

  const refusal = uploadRefusalMessage(file.originalname, file.size);
  if (refusal) return res.status(422).json({ error: refusal });

  /**
   * The weekly minutes are checked before the file is accepted, so a student who
   * has run out is told now rather than after an upload that was never going to
   * be transcribed. A document is exempt: text needs no transcription.
   */
  const isDocument = /\.(pdf|pptx?|docx?|txt|md)$/i.test(file.originalname);
  if (!isDocument) {
    const budget = await audioBudget(user.id);
    if (budget.exhausted) {
      return res.status(402).json({
        error: `خلصت دقايق الصوت الجديدة بتاعتك الأسبوع ده (${budget.limitMinutes} دقيقة). بيتجددوا بعد ٧ أيام، والمحاضرات اللي عندنا بالفعل مش بتتحسب.`,
        budget,
      });
    }
  }

  const gate = await uploadGate(user.id, file.size);
  if (refuse(res, gate)) return;

  const allowance = await consumeAiUse(user.id);
  if (refuse(res, allowance)) return;

  /**
   * The bytes are kept before the row points at them: a row that names a file the
   * storage does not have would fail later, after the student has waited.
   */
  const extension = (file.originalname.match(/\.[^.]+$/)?.[0] ?? ".bin").toLowerCase();
  const pathname = originalPathname(user.id, `lecture-${Date.now()}`, extension);
  const kept = await keepOriginal(pathname, file.buffer, file.mimetype || "application/octet-stream");
  if (!kept) return res.status(503).json({ error: "مش قادرين نخزّن الملف دلوقتي. جربي تاني بعد شوية." });

  /**
   * The bytes are handed to the processing step through the job row's source
   * label. On a host with a worker this is a storage key; on the API host it is
   * the file the worker will fetch. Either way the student's page only needs the
   * job id.
   */
  const row = await createLectureNote({
    userId: user.id,
    title: String(req.body?.title ?? "").trim() || file.originalname.replace(/\.[^.]+$/, ""),
    sourceKind: "upload",
    sourceLabel: pathname,
  });
  res.status(201).json({ id: row.id, status: row.status, title: row.title, bytes: file.size });
});

/**
 * Runs a queued lecture.
 *
 * The upload and the processing are separate requests on purpose: a function has
 * a time limit and a lecture does not fit in it. The page calls this once, and
 * calls it again if it comes back still working; every call picks the job up
 * where the last one left it, because the transcript and the note are written to
 * the row as they are produced.
 */
router.post("/:id/run", async (req, res) => {
  const user = await userFor(req);
  if (!user) return res.status(401).json({ error: "لازم تسجلي دخول الأول." });
  const note = await getLectureNote(user.id, req.params.id);
  if (!note) return res.status(404).json({ error: "المذكرة دي مش موجودة." });
  if (note.status === "ready") return res.json({ status: "ready" });
  if (note.status === "failed") return res.status(409).json({ error: note.errorMessage ?? "المحاضرة دي فشلت قبل كده.", status: "failed" });

  const mediaPath = note.sourceKind === "link"
    ? await downloadMedia(note.sourceLabel, MAX_LECTURE_BYTES).catch(() => "")
    : await readOriginal(note.sourceLabel)
        .then(async (stored) => {
          const bytes = await storedMediaToBuffer(stored as any);
          return bytes ? materializeMedia(bytes) : "";
        })
        .catch(() => "");
  if (!mediaPath) return res.status(422).json({ error: "مش قادرين نوصل للتسجيل. ارفعيه كملف بدل اللينك." });

  // The work happens after the response so the request itself does not time out
  // on a long lecture; the page polls the same row for the result.
  res.status(202).json({ status: "started" });
  void processLectureNote(user.id, note.id, mediaPath, note.title).catch(() => undefined);
});

router.delete("/:id", async (req, res) => {
  const user = await userFor(req);
  if (!user) return res.status(401).json({ error: "لازم تسجلي دخول الأول." });
  await deleteLectureNote(user.id, req.params.id);
  res.json({ deleted: true });
});

/**
 * One captured frame, for the student who owns it.
 *
 * The key is checked against the note the student owns before anything is read,
 * so a guessed key cannot pull another student's picture.
 */
router.get("/figures/*key", async (req, res) => {
  const user = await userFor(req);
  if (!user) return res.status(401).json({ error: "لازم تسجلي دخول الأول." });
  // Express 5 takes a named wildcard as `*key` and hands back the segments it
  // matched as a list, so the storage key is those segments joined again. The
  // old `:key(*)` form is not valid in this version: it throws while the router
  // is built, which took the whole API down, not just this route.
  const matched = (req.params as unknown as { key?: string | string[] }).key;
  const key = Array.isArray(matched) ? matched.join("/") : String(matched ?? "");
  const owned = (await listLectureNotes(user.id, 100)).some((note) =>
    note.note?.sections.some((section) => section.figures.some((figure) => figure.storageKey === key)),
  );
  if (!owned) return res.status(404).json({ error: "الشكل ده مش موجود." });
  const file = await readOriginal(key);
  if (!file?.stream) return res.status(404).json({ error: "الشكل ده مش موجود." });
  res.setHeader("content-type", "image/jpeg");
  res.setHeader("cache-control", "private, max-age=86400");
  // `readOriginal` hands back the storage result, not the bytes: its `stream` is
  // the picture. Sending the object itself answered every figure with a JSON
  // envelope, which is why the page showed captions with empty frames.
  Readable.fromWeb(file.stream as Parameters<typeof Readable.fromWeb>[0]).pipe(res);
});

/** A readable title from a link, so the list does not show a URL. */
function titleFromUrl(url: string): string {
  try {
    const parsed = new URL(url);
    const last = decodeURIComponent(parsed.pathname.split("/").filter(Boolean).pop() ?? "");
    const name = last.replace(/\.[^.]+$/, "").replace(/[-_]+/g, " ").trim();
    return name || "محاضرة";
  } catch {
    return "محاضرة";
  }
}

export default router;
