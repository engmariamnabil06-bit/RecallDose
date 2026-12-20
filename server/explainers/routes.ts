/**
 * Explanation videos: one per curriculum topic, written from one lecture.
 *
 * Why a video lives on a topic rather than on a question or a student: the
 * student asked for the videos to be part of the subject, so a student opens a
 * subject, finds its topics, and a topic has its video. That also makes the
 * video the natural thing to offer after a wrong answer - the question knows
 * its topic, and the topic knows its video - without generating anything per
 * student, which would cost a model call per view and could not be checked by
 * anyone.
 *
 * What the client gets is the whole script: beats with their title, lines,
 * narration and the figure each one points at, plus the URL of that figure and
 * of the narration MP3. The page animates it; nothing is rendered on the
 * server, so watching costs nothing.
 */
import { Router, type Request } from "express";
import crypto from "node:crypto";
import { db } from "../db.js";
import { getSessionUser } from "../auth/sessionUser.js";
import { consumeAiUse, refuse } from "../plans/entitlements.js";
import { keepOriginal, readOriginalBytes } from "../study-tools/file-store.js";
import { beatAudio, explainerVoice } from "./audio.js";
import { ScriptError, writeScript } from "./script.js";
import { clampToPlate, planVisuals, type Visual } from "./visuals.js";
import { boardVoice, writeBoardVideo } from "./board.js";
import { assetExists, getAsset, putAsset } from "./assets.js";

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

const imagePathname = (videoId: string, index: number) => `recalldose/explainers/${videoId}/figure-${index}.png`;
const lineAudioPathname = (videoId: string, index: number) => `recalldose/explainers/${videoId}/line-${index}.mp3`;

type StoredBeat = {
  kind: "teaching" | "provenance";
  title: string;
  bullets: string[];
  narration: string;
  quote: string;
  image: number | null;
  imageIndex: number | null;
  focus: string;
  page: number | null;
  /** What the beat shows: a zoomed plate with callouts, steps, or a contrast. */
  visual: Visual | null;
};
type StoredScript = { title: string; beats: StoredBeat[] };

function readScript(video: { scriptJson: string }): StoredScript {
  try {
    const parsed = JSON.parse(video.scriptJson) as StoredScript;
    return { title: parsed.title || "", beats: Array.isArray(parsed.beats) ? parsed.beats : [] };
  } catch {
    return { title: "", beats: [] };
  }
}

/** Topic, subject and faculty names for a set of videos, without a query per row. */
async function namesFor(videos: any[]) {
  const [topics, subjects, faculties] = await Promise.all([
    db.orm.public.Topic.all(),
    db.orm.public.Subject.all(),
    db.orm.public.Faculty.all(),
  ]);
  const topicById = new Map<string, any>((topics as any[]).map((row) => [row.id, row]));
  const subjectById = new Map<string, any>((subjects as any[]).map((row) => [row.id, row]));
  const facultyById = new Map<string, any>((faculties as any[]).map((row) => [row.id, row]));
  return (video: any) => {
    const topic = topicById.get(video.topicId);
    const subject = topic ? subjectById.get(topic.subjectId) : undefined;
    const faculty = subject ? facultyById.get(subject.facultyId) : undefined;
    return {
      topic: topic ? { id: topic.id, name: topic.name } : null,
      subject: subject ? { id: subject.id, name: subject.name } : null,
      faculty: faculty ? { id: faculty.id, name: faculty.name } : null,
    };
  };
}

/** The curriculum tree, so the generate form can offer a real topic. */
router.get("/curriculum", async (req, res) => {
  const user = await userFor(req);
  if (!user) return res.status(401).json({ message: "Please sign in." });
  try {
    const [faculties, subjects, topics] = await Promise.all([
      db.orm.public.Faculty.all(),
      db.orm.public.Subject.all(),
      db.orm.public.Topic.all(),
    ]);
    const tree = (faculties as any[])
      .map((faculty) => ({
        id: faculty.id,
        name: faculty.name,
        subjects: (subjects as any[])
          .filter((subject) => subject.facultyId === faculty.id)
          .map((subject) => ({
            id: subject.id,
            name: subject.name,
            topics: (topics as any[])
              .filter((topic) => topic.subjectId === subject.id)
              .map((topic) => ({ id: topic.id, name: topic.name })),
          }))
          .filter((subject) => subject.topics.length > 0),
      }))
      .filter((faculty) => faculty.subjects.length > 0);
    return res.json({ faculties: tree });
  } catch (error) {
    console.error("explainer curriculum", error);
    return res.status(500).json({ message: "Could not load the curriculum." });
  }
});

/** Which topics already have a video, for the "watch the explanation" link. */
router.get("/topics", async (req, res) => {
  const user = await userFor(req);
  if (!user) return res.status(401).json({ message: "Please sign in." });
  try {
    // Only the videos this account made. A topic entry carries a video id, so an
    // unscoped list here would hand another student a route into their boards.
    const rows = ((await db.orm.public.ExplainerVideo.where({ status: "READY" }).all()) as any[])
      .filter((row) => row.createdByUserId === user.id);
    return res.json({
      topics: rows.map((row) => ({ topicId: row.topicId, videoId: row.id, title: row.title })),
    });
  } catch (error) {
    console.error("explainer topics", error);
    return res.status(500).json({ message: "Could not load the topic videos." });
  }
});

/** Every video, newest first, with the subject and topic it hangs on. */
router.get("/", async (req, res) => {
  const user = await userFor(req);
  if (!user) return res.status(401).json({ message: "Please sign in to see the explanation videos." });
  try {
    const rows = ((await db.orm.public.ExplainerVideo.all()) as any[])
      .filter((row) => row.createdByUserId === user.id)
      .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)))
      .slice(0, 100);
    const name = await namesFor(rows);
    return res.json({
      videos: rows.map((row) => {
        const script = readScript(row);
        return {
          id: row.id,
          title: row.title,
          status: row.status,
          beats: script.beats.length,
          withImages: script.beats.filter((beat) => beat.imageIndex).length,
          sourceLectureName: row.sourceLectureName,
          voice: row.voice,
          error: row.error,
          createdAt: row.createdAt,
          mine: true,
          ...name(row),
        };
      }),
    });
  } catch (error) {
    console.error("list explainers", error);
    return res.status(500).json({ message: "Could not load the explanation videos." });
  }
});

/**
 * The video this user owns, or null.
 *
 * A video made from a student's own lecture is theirs: its script, its voice and
 * its figures are the lecture's content in another shape. So every read - the
 * list, the player, the audio, the figures - is answered only for the person who
 * made it, and for anyone else the id answers exactly like an id that does not
 * exist. A deliberately shared catalogue, if it ever exists, is a separate thing
 * with its own flag, not the default this list falls back to.
 */
async function ownedVideo(userId: string, videoId: string) {
  const video = await db.orm.public.ExplainerVideo.where({ id: videoId }).first();
  if (!video) return null;
  return video.createdByUserId === userId ? video : null;
}

/**
 * Writes one video: the script first, then the figures it uses are copied into
 * the video's own folder so a student who never uploaded that lecture can still
 * see its plates. The copy is what makes a video shareable without sharing the
 * lecture it came from.
 */
router.post("/", async (req, res) => {
  const user = await userFor(req);
  if (!user) return res.status(401).json({ message: "Please sign in to build a video." });
  const fileId = typeof req.body?.fileId === "string" ? req.body.fileId : "";
  const topicId = typeof req.body?.topicId === "string" ? req.body.topicId : "";
  if (!fileId || !topicId) return res.status(400).json({ message: "Choose a lecture and a topic." });

  try {
    const access = await db.orm.public.FileAccess.where({ fileId, userId: user.id }).first();
    if (!access) return res.status(404).json({ message: "That lecture is not in your material." });
    const file = await db.orm.public.File.where({ id: fileId }).first();
    if (!file) return res.status(404).json({ message: "That lecture is not in your material." });
    const topic = await db.orm.public.Topic.where({ id: topicId }).first();
    if (!topic) return res.status(404).json({ message: "That topic is not in the curriculum." });
    const subject = await db.orm.public.Subject.where({ id: topic.subjectId }).first();
    const faculty = subject ? await db.orm.public.Faculty.where({ id: subject.facultyId }).first() : null;

    const note = file.storageKey ? await db.orm.public.StudyNote.where({ id: file.storageKey, userId: user.id }).first() : null;
    const material = String(note?.content ?? "").trim();
    if (material.length < 400) {
      return res.status(400).json({
        message: "There is not enough readable text in this lecture to write a video. A lecture with real text works better than a scan.",
      });
    }

    if (refuse(res, await consumeAiUse(user.id))) return;

    const figureRows = ((await db.orm.public.Figure.where({ fileId, userId: user.id }).all()) as any[])
      .sort((a, b) => a.page - b.page || a.indexOnPage - b.indexOnPage);
    const figures = figureRows.map((row, index) => ({ number: index + 1, page: row.page, width: row.width, height: row.height, row }));

    const script = await writeScript({
      material,
      topic: topic.name,
      subject: subject?.name ?? null,
      lectureName: file.originalName,
      figures: figures.map(({ number, page, width, height }) => ({ number, page, width, height })),
    });

    // What each beat shows. One multimodal call: the figures are sent as images
    // so the boxes land on the plate instead of being guessed.
    const figureBytes = await Promise.all(
      figures.map(async (figure) => ({ number: figure.number, page: figure.page, png: await readOriginalBytes(figure.row.storageKey) })),
    );
    const visuals = await planVisuals({
      beats: script.beats.map((beat) => ({ title: beat.title, narration: beat.narration, bullets: beat.bullets, image: beat.image })),
      figures: figureBytes.filter((item): item is { number: number; page: number; png: Buffer } => Boolean(item.png && item.png.length > 1000)),
    });

    const videoId = crypto.randomUUID();
    let storedImages = 0;
    const imageIndexByFigure = new Map<number, number>();
    const wanted = new Set<number>();
    for (const beat of script.beats) if (beat.image) wanted.add(beat.image);
    for (const visual of visuals) if (visual?.kind === "figure") wanted.add(visual.figure);
    for (const number of wanted) {
      const figure = figures.find((item) => item.number === number);
      if (!figure) continue;
      const bytes = await readOriginalBytes(figure.row.storageKey);
      if (!bytes) continue;
      const index = storedImages + 1;
      const kept = await putAsset(imagePathname(videoId, index), bytes, "image/png");
      if (!kept) continue;
      storedImages = index;
      imageIndexByFigure.set(number, index);
    }

    const beats: StoredBeat[] = script.beats.map((beat, position) => ({
      kind: beat.kind,
      title: beat.title,
      bullets: beat.bullets,
      narration: beat.narration,
      quote: beat.quote,
      image: beat.image,
      imageIndex: beat.image ? imageIndexByFigure.get(beat.image) ?? null : null,
      focus: beat.focus,
      page: beat.page,
      // A visual that points at a figure whose bytes did not reach the store is
      // dropped rather than left pointing at a missing image.
      visual: (() => {
        const planned = visuals[position] ?? null;
        // A beat that carries a plate shows that plate, always, with one box.
        const visual: Visual | null =
          beat.image && (!planned || planned.kind !== "figure")
            ? (() => {
                const zoom = { x: 0.15, y: 0.1, w: 0.7, h: 0.75 };
                return { kind: "figure" as const, figure: beat.image, zoom, callouts: [{ box: zoom, label: beat.title, side: "right" as const }] };
              })()
            : planned;
        if (!visual) return null;
        if (visual.kind !== "figure") return visual;
        const imageIndex = imageIndexByFigure.get(visual.figure);
        const figure = figures.find((item) => item.number === visual.figure);
        // The plate's own aspect is what keeps a marker where it was measured:
        // a picture cropped to a different shape moves every box on it.
        const plate = figure ? { w: figure.width, h: figure.height } : visual.plate;
        return imageIndex ? { ...visual, imageIndex, plate } : null;
      })(),
    }));

    const created = await db.orm.public.ExplainerVideo.create({
      id: videoId,
      topicId: topic.id,
      subjectId: subject?.id ?? null,
      facultyId: faculty?.id ?? null,
      title: script.title.slice(0, 200),
      language: "ar",
      status: "READY",
      scriptJson: JSON.stringify({ title: script.title, beats }),
      voice: explainerVoice(),
      sourceFileId: file.id,
      sourceLectureName: file.originalName,
      sourceCharacters: material.length,
      model: script.model,
      createdByUserId: user.id,
      views: 0,
    });

    return res.status(201).json({
      video: { id: created.id, title: created.title, beats: beats.length, images: storedImages, droppedBeats: script.droppedBeats },
      note: storedImages
        ? "The video is built. Figures from the lecture are shown where the narration points at them."
        : "The video is built from the lecture text. This lecture had no usable figures, so it is text slides only.",
    });
  } catch (error) {
    if (error instanceof ScriptError) {
      return res.status(422).json({ message: error.message, code: error.code });
    }
    console.error("build explainer", error instanceof Error ? error.message : "unknown error");
    return res.status(503).json({ message: "The video could not be written right now. Your lecture is untouched; try again in a minute.", retryable: true });
  }
});

/**
 * A board video: the blackboard shape, one lecture, one kind of board.
 *
 * Theory and clinical are separate videos on purpose: they answer different
 * questions (what is true, and how do you read a case) and a student revising
 * for a practical wants the second one on its own. The same lecture can produce
 * both, each grounded in the same text.
 */
router.post("/board", async (req, res) => {
  const user = await userFor(req);
  if (!user) return res.status(401).json({ message: "Please sign in to build a video." });
  const fileId = typeof req.body?.fileId === "string" ? req.body.fileId : "";
  const topicId = typeof req.body?.topicId === "string" ? req.body.topicId : "";
  const kind = req.body?.kind === "clinical" ? "clinical" : "theory";
  if (!fileId || !topicId) return res.status(400).json({ message: "Choose a lecture and a topic." });

  try {
    const access = await db.orm.public.FileAccess.where({ fileId, userId: user.id }).first();
    if (!access) return res.status(404).json({ message: "That lecture is not in your material." });
    const file = await db.orm.public.File.where({ id: fileId }).first();
    if (!file) return res.status(404).json({ message: "That lecture is not in your material." });
    const topic = await db.orm.public.Topic.where({ id: topicId }).first();
    if (!topic) return res.status(404).json({ message: "That topic is not in the curriculum." });
    const subject = await db.orm.public.Subject.where({ id: topic.subjectId }).first();
    const faculty = subject ? await db.orm.public.Faculty.where({ id: subject.facultyId }).first() : null;
    const note = file.storageKey ? await db.orm.public.StudyNote.where({ id: file.storageKey, userId: user.id }).first() : null;
    const material = String(note?.content ?? "").trim();
    if (material.length < 400) {
      return res.status(400).json({ message: "There is not enough readable text in this lecture to build a board." });
    }
    if (refuse(res, await consumeAiUse(user.id))) return;

    const videoId = crypto.randomUUID();
    const board = await writeBoardVideo({
      material,
      topic: topic.name,
      kind,
      lectureName: file.originalName,
      // Store, then read it back. A board is only finished when every line's
      // voice can be served, so the write is not trusted until the read returns
      // the same bytes; a line that cannot be read back is reported as unsaved
      // and the writer speaks it again or drops it.
      store: async (index, audio) => {
        const pathname = lineAudioPathname(videoId, index);
        for (let attempt = 0; attempt < 3; attempt += 1) {
          const kept = await putAsset(pathname, audio, "audio/mpeg");
          const back = kept ? await getAsset(pathname) : null;
          if (back && back.length === audio.length) return `/api/explainers/${videoId}/line/${index}/audio`;
          console.warn("board: narration did not read back", index, "attempt", attempt + 1);
        }
        return null;
      },
    });

    const created = await db.orm.public.ExplainerVideo.create({
      id: videoId,
      topicId: topic.id,
      subjectId: subject?.id ?? null,
      facultyId: faculty?.id ?? null,
      title: `${board.title}${kind === "clinical" ? " — التطبيق الإكلينيكي" : ""}`.slice(0, 200),
      language: "ar",
      status: "READY",
      scriptJson: JSON.stringify(board),
      voice: boardVoice(),
      sourceFileId: file.id,
      sourceLectureName: file.originalName,
      sourceCharacters: material.length,
      model: board.model,
      createdByUserId: user.id,
      views: 0,
    });

    const lines = board.boards.reduce((total, item) => total + item.lines.length, 0);
    // Last check before the video is offered: every line the player will ask
    // for has bytes behind it. A board that cannot answer its own audio is not
    // ready, so it is refused here rather than shipped half-voiced.
    for (let index = 0; index < lines; index += 1) {
      if (!(await assetExists(lineAudioPathname(videoId, index)))) {
        console.error("board: missing narration for line", index, "of", videoId);
        await db.orm.public.ExplainerVideo.where({ id: videoId }).delete();
        return res.status(503).json({ message: "The voice did not finish this board. Nothing was saved; try again in a minute." });
      }
    }
    return res.status(201).json({
      video: { id: created.id, title: created.title, kind, boards: board.boards.length, lines, dropped: board.dropped },
      note: board.dropped
        ? `${board.dropped} line(s) were dropped because their quote was not found in the lecture.`
        : "The board is built from the lecture, line by line.",
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    if (message === "BOARD_TOO_SHORT") {
      return res.status(422).json({ message: "Not enough grounded material for a board. A longer lecture works better." });
    }
    console.error("build board", message || "unknown error");
    return res.status(503).json({ message: "The board could not be written right now. Your lecture is untouched; try again in a minute." });
  }
});

/** The narration of one board line. */
router.get("/:videoId/line/:index/audio", async (req, res) => {
  const user = await userFor(req);
  if (!user) return res.status(401).json({ message: "Please sign in." });
  const video = await ownedVideo(user.id, req.params.videoId);
  if (!video) return res.status(404).json({ message: "Video not found." });
  const index = Number(req.params.index);
  if (!Number.isInteger(index) || index < 0) return res.status(400).json({ message: "Invalid line." });
  const bytes = await getAsset(lineAudioPathname(video.id, index));
  if (!bytes) return res.status(404).json({ message: "That line has no voice." });
  res.setHeader("Content-Type", "audio/mpeg");
  res.setHeader("Cache-Control", "private, max-age=86400");
  return res.send(bytes);
});

/** One video, with everything the player needs. */
router.get("/:videoId", async (req, res) => {
  const user = await userFor(req);
  if (!user) return res.status(401).json({ message: "Please sign in to watch." });
  try {
    const video = await ownedVideo(user.id, req.params.videoId);
    if (!video) return res.status(404).json({ message: "That video does not exist." });
    const script = readScript(video);
    // A board video keeps its script in the same column but in its own shape.
    let board: unknown = null;
    try {
      const parsed = JSON.parse(video.scriptJson) as { format?: string };
      if (parsed.format === "board") board = parsed;
    } catch {
      board = null;
    }
    const name = await namesFor([video]);
    const labels = name(video);
    db.orm.public.ExplainerVideo.where({ id: video.id }).update({ views: Number(video.views ?? 0) + 1 }).catch(() => undefined);
    return res.json({
      video: {
        id: video.id,
        title: video.title,
        status: video.status,
        language: video.language,
        voice: video.voice,
        model: video.model,
        error: video.error,
        sourceLectureName: video.sourceLectureName,
        sourceCharacters: video.sourceCharacters,
        createdAt: video.createdAt,
        views: Number(video.views ?? 0),
        mine: video.createdByUserId === user.id || user.role === "ADMIN",
        ...labels,
        board,
        beats: script.beats.map((beat: StoredBeat, index: number) => ({
          index,
          kind: beat.kind,
          title: beat.title,
          bullets: beat.bullets,
          narration: beat.narration,
          quote: beat.quote,
          focus: beat.focus,
          page: beat.page,
          imageUrl: beat.imageIndex ? `/api/explainers/${video.id}/image/${beat.imageIndex}` : null,
          visual: beat.visual
            ? {
                ...beat.visual,
                imageUrl:
                  beat.visual.kind === "figure"
                    ? `/api/explainers/${video.id}/image/${(beat.visual as Visual & { imageIndex?: number }).imageIndex ?? 1}`
                    : null,
              }
            : null,
          audioUrl: `/api/explainers/${video.id}/beat/${index}/audio`,
        })),
      },
    });
  } catch (error) {
    console.error("read explainer", error);
    return res.status(500).json({ message: "Could not load that video." });
  }
});

/** One figure of the video, served to any signed-in student. */
router.get("/:videoId/image/:index", async (req, res) => {
  const user = await userFor(req);
  if (!user) return res.status(401).json({ message: "Please sign in." });
  const video = await ownedVideo(user.id, req.params.videoId);
  if (!video) return res.status(404).json({ message: "Video not found." });
  const index = Number(req.params.index);
  if (!Number.isInteger(index) || index < 1) return res.status(400).json({ message: "Invalid figure." });
  const bytes = await getAsset(imagePathname(video.id, index));
  if (!bytes) return res.status(404).json({ message: "That figure is no longer stored." });
  res.setHeader("Content-Type", "image/png");
  res.setHeader("Cache-Control", "private, max-age=86400");
  return res.send(bytes);
});

/** The narration of one beat. Made on first listen, stored after that. */
router.get("/:videoId/beat/:index/audio", async (req, res) => {
  const user = await userFor(req);
  if (!user) return res.status(401).json({ message: "Please sign in." });
  const video = await ownedVideo(user.id, req.params.videoId);
  if (!video) return res.status(404).json({ message: "Video not found." });
  const index = Number(req.params.index);
  const script = readScript(video);
  const beat = Number.isInteger(index) ? script.beats[index] : undefined;
  if (!beat) return res.status(404).json({ message: "That beat does not exist." });
  const audio = await beatAudio(video.id, index, beat.narration);
  if (!audio) {
    return res.status(503).json({ message: "The voice is unavailable right now. The slides still play, and the words are on the screen." });
  }
  res.setHeader("Content-Type", "audio/mpeg");
  res.setHeader("Cache-Control", "private, max-age=86400");
  return res.send(audio);
});

/**
 * Re-plan one beat, without touching the rest of the video.
 *
 * The visual is the part that goes wrong: a frame in the wrong place, or a beat
 * the model answered with a step list when it had a plate to show. Re-running the
 * whole video for that would cost another script call and change words the
 * student may already have heard, so this re-plans the picture of one beat from
 * the figures the video already keeps.
 */
router.post("/:videoId/beats/:index/rerun", async (req, res) => {
  const user = await userFor(req);
  if (!user) return res.status(401).json({ message: "Please sign in." });
  const video = await db.orm.public.ExplainerVideo.where({ id: req.params.videoId }).first();
  if (!video) return res.status(404).json({ message: "Video not found." });
  // Someone else's video answers like one that does not exist, so an id cannot
  // be probed for existence either.
  if (video.createdByUserId !== user.id) {
    return res.status(404).json({ message: "Video not found." });
  }
  const script = readScript(video);
  const index = Number(req.params.index);
  const beat = Number.isInteger(index) ? script.beats[index] : undefined;
  if (!beat) return res.status(404).json({ message: "That beat does not exist." });
  if (refuse(res, await consumeAiUse(user.id))) return;

  try {
    const figures: { number: number; page: number; png: Buffer }[] = [];
    for (let number = 1; number <= 8; number += 1) {
      const png = await readOriginalBytes(imagePathname(video.id, number));
      if (png && png.length > 1000) figures.push({ number, page: beat.page ?? 0, png });
    }
    if (!figures.length) {
      return res.status(400).json({ message: "This video has no figures to re-plan a beat from." });
    }
    const [planned] = await planVisuals({
      beats: [{ title: beat.title, narration: beat.narration, bullets: beat.bullets, image: beat.image ?? 1 }],
      figures,
    });
    if (!planned) return res.status(422).json({ message: "The visual planner gave nothing usable for this beat. Try again in a minute." });
    const visual =
      planned.kind === "figure"
        ? { ...planned, imageIndex: planned.figure, plate: beat.visual?.kind === "figure" ? beat.visual.plate : undefined }
        : planned;
    script.beats[index] = { ...beat, visual };
    await db.orm.public.ExplainerVideo.where({ id: video.id }).update({ scriptJson: JSON.stringify(script) });
    return res.json({ beat: script.beats[index], note: "The beat was redrawn. The narration and the rest of the video are unchanged." });
  } catch (error) {
    console.error("rerun beat", error instanceof Error ? error.message : "unknown error");
    return res.status(503).json({ message: "Could not redraw this beat right now. Try again in a minute." });
  }
});

/** The creator or an admin can remove a video. */
router.delete("/:videoId", async (req, res) => {
  const user = await userFor(req);
  if (!user) return res.status(401).json({ message: "Please sign in." });
  const video = await db.orm.public.ExplainerVideo.where({ id: req.params.videoId }).first();
  if (!video) return res.status(404).json({ message: "Video not found." });
  if (video.createdByUserId !== user.id) {
    return res.status(404).json({ message: "Video not found." });
  }
  await db.orm.public.ExplainerVideo.where({ id: video.id }).delete();
  return res.json({ deleted: true });
});

export default router;
