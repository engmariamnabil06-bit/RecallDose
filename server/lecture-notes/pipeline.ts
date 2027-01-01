/**
 * One lecture, start to finish.
 *
 * The order matters and is not arbitrary:
 *   1. get the media onto a disk this process can read,
 *   2. transcribe it (the only step that costs money per minute),
 *   3. pull the pictures out of it (free, local, no model),
 *   4. write the note from the transcript,
 *   5. place the pictures in the note and save it.
 *
 * Transcription runs before the frames because a failed transcription is the
 * expensive failure: there is no point decoding three hours of video for a note
 * that will have no words in it. And the frames are extracted from the same file
 * the transcription used, so a picture's timestamp and a point's timestamp are on
 * one clock.
 *
 * This function is transport-agnostic on purpose. It is called by the API when
 * the host can do the work, by a worker when it cannot, and by the demo script
 * with a local file - all three get the same pipeline and the same output.
 */
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import crypto from "node:crypto";
import { extractFrames } from "./frames.js";
import { buildNote, captionFor } from "./note.js";
import { buildMap } from "./map.js";
import type { LectureMap } from "./types.js";
import { transcribeFile, transcriberConfigured, NO_TRANSCRIBER_MESSAGE, type TranscriptSegment } from "./transcript.js";
import { saveNote, setStatus, getLectureNote } from "./store.js";
import { recordAudioUse } from "./quota.js";
import type { LectureNote } from "./types.js";
import { keepOriginal, originalPathname } from "../study-tools/file-store.js";
import { audioFingerprint, readCachedTranscript, writeCachedTranscript } from "./cache.js";
import { ffmpegDiagnostics, ffmpegPaths } from "./ffmpeg.js";

export type PipelineDeps = {
  /** Where the media is on this host. */
  mediaPath: string;
  title: string;
  /** Keeps a frame and returns its storage key. */
  storeFigure?: (userId: string, at: number, bytes: Buffer, width: number, height: number) => Promise<string | null>;
  /** The model call that writes one pass of the note. */
  write?: (prompt: string) => Promise<string>;
  /** For the demo: a transcript that was produced elsewhere, so the run does not need an ASR key. */
  transcript?: { segments: TranscriptSegment[]; transcriber: string };
  /** Set by the caller that already fingerprinted the audio, so it is not decoded twice. */
  fingerprint?: string;
  /** A map built elsewhere (the demo), so a run does not need a second model call. */
  map?: LectureMap;
  /** Called after every stage so a long job can show where it is. */
  onStage?: (stage: "transcribing" | "structuring") => Promise<void>;
};

/** Runs the whole pipeline and returns the note without saving it, for the demo and for tests. */
export async function runPipeline(deps: PipelineDeps): Promise<LectureNote> {
  const { ffprobe: ffprobeBin } = await ffmpegPaths();
  const { stdout } = await import("node:child_process").then(({ execFile }) =>
    new Promise<{ stdout: string }>((resolve, reject) => {
      execFile(ffprobeBin, ["-v", "error", "-show_entries", "format=duration", "-of", "default=nw=1:nk=1", deps.mediaPath], (error, stdout) =>
        error ? reject(error) : resolve({ stdout }),
      );
    }),
  );
  const duration = Number(stdout.trim()) || 0;

  await deps.onStage?.("transcribing");
  /**
   * The shared cache comes before the transcriber, always. A recording somebody
   * else already uploaded is the same recording, and the second student should
   * get their note in seconds and spend none of their weekly minutes.
   */
  const fingerprint = deps.fingerprint ?? (await audioFingerprint(deps.mediaPath).catch(() => null))?.fingerprint ?? "";
  const cached = fingerprint ? await readCachedTranscript(fingerprint) : null;
  const transcript = deps.transcript ?? cached ?? (transcriberConfigured() ? await transcribeFile(deps.mediaPath) : null);
  if (!transcript) throw new Error(NO_TRANSCRIBER_MESSAGE);
  if (!cached && !deps.transcript && fingerprint) {
    await writeCachedTranscript(fingerprint, duration, { segments: transcript.segments, transcriber: transcript.transcriber });
  }

  const frames = await extractFrames(deps.mediaPath, { maxSeconds: duration, keep: 12 });
  await deps.onStage?.("structuring");

  const note = await buildNote({
    title: deps.title,
    segments: transcript.segments,
    frames,
    durationSeconds: duration,
    transcriber: transcript.transcriber,
    write: deps.write ?? geminiWriter,
    storeFigure: async (frame) => {
      const key = deps.storeFigure
        ? await deps.storeFigure("demo", frame.at, frame.image, frame.width, frame.height)
        : `demo/figure-${frame.at}.jpg`;
      return key ? { storageKey: key } : null;
    },
  });

  // Captions are written from the note's own text, after the pictures are placed.
  for (const section of note.sections) {
    for (const figure of section.figures) figure.caption = captionFor(section, figure.at);
  }
  /**
   * The map is built for every lecture, free, before anything else is kept: it is
   * the layer a student on the free plan actually gets, and a lecture without it
   * has nothing to show them.
   */
  const map = deps.map ?? (await buildMap({
    title: deps.title,
    segments: transcript.segments,
    durationSeconds: duration,
    write: deps.write ?? geminiWriter,
  }).catch(() => null));

  // Nothing is charged for a transcript that already existed.
  return { ...note, map: map ?? undefined, countedSeconds: cached ? 0 : Math.round(duration) };
}

/**
 * Saves the media to storage, transcribes, writes the note, and writes the result
 * back to the student's row. This is what a worker calls.
 */
export async function processLectureNote(userId: string, id: string, mediaPath: string, title: string): Promise<void> {
  try {
    await setStatus(userId, id, "transcribing");
    const note = await runPipeline({
      mediaPath,
      title,
      onStage: (stage) => setStatus(userId, id, stage),
      storeFigure: async (ownerId, at, bytes) => {
        const fileId = crypto.randomUUID();
        const key = originalPathname(ownerId === "demo" ? userId : ownerId, fileId, "jpg");
        const saved = await keepOriginal(key, bytes, "image/jpeg");
        return saved ? key : null;
      },
    });
    await saveNote(userId, id, note);
    await recordAudioUse(userId, id, note.countedSeconds ?? 0);
  } catch (error: any) {
    const raw = typeof error?.message === "string" ? error.message : "";
    // A job that dies on a missing media binary is a deployment problem, not the
    // student's, so the reason says which paths were looked at.
    const message = /^AI_/.test(raw)
      ? `موديل الذكاء مش متاح دلوقتي (${raw.slice(0, 40)}). المحاضرة محفوظة، وجرّبي تاني بعد شوية.`
      : /ENOENT/.test(raw)
      ? `أدوات الفيديو مش متاحة على السيرفر: ${(await ffmpegDiagnostics()).slice(0, 260)}`
      : raw && raw.length < 300
        ? raw
        : "حصلت مشكلة واحنا بنعمل المذكرة. جرّبي تاني.";
    await setStatus(userId, id, "failed", message);
  }
}

/** The student's page asks for this when it wants to know where the job got to. */
export async function lectureNoteStatus(userId: string, id: string) {
  return getLectureNote(userId, id);
}

/**
 * The model call that writes one pass of the note.
 *
 * Gemini, JSON mode, temperature low: the note is a transcription of what was
 * said, not a piece of writing with room for invention. The model is the deep one
 * when it is configured, because the difference between a summary and a note a
 * student revises from is mostly how well the model follows a long transcript.
 */
export async function geminiWriter(prompt: string): Promise<string> {
  const key = process.env.GEMINI_API_KEY?.trim();
  if (!key) throw new Error("AI_NOT_CONFIGURED");
  const base = process.env.GEMINI_OPENAI_BASE?.trim() || "https://generativelanguage.googleapis.com/v1beta";
  const models = writerModels();
  let lastError = new Error("AI_NOT_CONFIGURED");

  for (const model of models) {
    // Two tries per model: a 429 or a 503 from one model is often a moment, and
    // the next model in the list usually has its own quota.
    for (let attempt = 1; attempt <= 2; attempt += 1) {
      let response: Response;
      try {
        response = await fetch(`${base.replace(/\/+$/, "")}/models/${model}:generateContent?key=${key}`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            contents: [{ parts: [{ text: prompt }] }],
            generationConfig: { temperature: 0.15, responseMimeType: "application/json", maxOutputTokens: 8192 },
          }),
          signal: AbortSignal.timeout(90_000),
        });
      } catch (error: any) {
        lastError = new Error(`AI_${String(error?.name || "network")}: ${model}`);
        await new Promise((resolve) => setTimeout(resolve, attempt * 800));
        continue;
      }

      if (response.ok) {
        const payload: any = await response.json();
        const text = payload?.candidates?.[0]?.content?.parts?.map((part: any) => part.text).join("") ?? "";
        if (text.trim()) return text;
        lastError = new Error(`AI_empty: ${model}`);
        break;
      }

      lastError = new Error(`AI_${response.status}: ${model}`);
      // A model name the key cannot use will not improve by asking again, so the
      // loop moves on to the next model; a busy or throttled one gets one retry.
      if (response.status !== 429 && response.status < 500) break;
      await new Promise((resolve) => setTimeout(resolve, attempt * 800));
    }
  }

  throw lastError;
}

/**
 * The models the writer may use, in order: whatever the deployment configured
 * first, then the ones this project has quota on. A note is worth more than one
 * particular model name, and a model that is out of quota must not cost the
 * student their lecture.
 */
function writerModels(): string[] {
  const configured = [process.env.GEMINI_MODEL_DEEP, process.env.GEMINI_MODEL]
    .map((value) => value?.trim())
    .filter((value): value is string => Boolean(value));
  return [...new Set([...configured, "gemini-flash-lite-latest", "gemini-3.8-flash", "gemini-flash-latest"])];
}

/** Reads a stored file into memory, whichever storage the deployment uses. */
export async function storedMediaToBuffer(result: { stream: ReadableStream<Uint8Array> } | null): Promise<Buffer | null> {
  if (!result?.stream) return null;
  const reader = result.stream.getReader();
  const chunks: Uint8Array[] = [];
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    if (value) chunks.push(value);
  }
  return Buffer.concat(chunks.map((chunk) => Buffer.from(chunk)));
}

/** Writes bytes that came from storage to a temp file the pipeline can read. */
export async function materializeMedia(bytes: Buffer, extension = ".bin"): Promise<string> {
  const dir = await mkdtemp(path.join(tmpdir(), "lecture-src-"));
  const file = path.join(dir, `lecture${extension}`);
  await writeFile(file, bytes);
  return file;
}

/** Downloads a link the student pasted to a temp file, refusing anything that is not media. */
export async function downloadMedia(url: string, maxBytes: number): Promise<string> {
  const response = await fetch(url, { redirect: "follow", signal: AbortSignal.timeout(120_000) });
  if (!response.ok) throw new Error("LINK_UNREACHABLE");
  const type = response.headers.get("content-type") || "";
  if (type && !type.startsWith("audio/") && !type.startsWith("video/") && !type.includes("octet-stream") && !type.includes("mpegurl")) {
    throw new Error("LINK_NOT_MEDIA");
  }
  const length = Number(response.headers.get("content-length") || 0);
  if (length && length > maxBytes) throw new Error("LINK_TOO_LARGE");
  const bytes = Buffer.from(await response.arrayBuffer());
  if (bytes.length > maxBytes) throw new Error("LINK_TOO_LARGE");
  const dir = await mkdtemp(path.join(tmpdir(), "lecture-src-"));
  const file = path.join(dir, "lecture");
  await writeFile(file, bytes);
  // The caller owns the file; the directory is left in place for the process lifetime.
  void rm;
  return file;
}
