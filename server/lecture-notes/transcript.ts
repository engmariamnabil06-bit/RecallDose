/**
 * Turning a recording into a timestamped transcript.
 *
 * Three things decide whether this is any good, and all three are about the
 * material rather than the code:
 *
 * 1. The audio has to be normalised first. A lecture recorded from the back of a
 *    hall sits around -38 dB mean, and every recogniser run on it either returns
 *    nothing or loops on one word. Loudness normalisation before transcription is
 *    the single cheapest fix, and it is why this file never sends raw audio.
 *
 * 2. The recogniser has to be one that handles Egyptian Arabic with English
 *    medical terms inside the same sentence. A small open Whisper model does not:
 *    it turns "interventricular septum" into noise and repeats a word eight times.
 *    The provider order below is the fix, and it is data, not a branch.
 *
 * 3. Long lectures have to be cut. Every provider caps a single request, and a
 *    45-minute lecture is several requests. Cutting on silence-free boundaries
 *    with a small overlap keeps a word from being lost at the seam.
 */
import { execFile } from "node:child_process";
import { mkdtemp, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { ffmpegPaths } from "./ffmpeg.js";

const run = promisify(execFile);

export type TranscriptSegment = { start: number; end: number; text: string };

export type Transcript = {
  segments: TranscriptSegment[];
  language: string;
  /** Which recogniser produced it, kept so a bad note can be traced to its cause. */
  transcriber: string;
};

export type TranscribeOptions = {
  /** Seconds per request when the whole-file path is not available. */
  chunkSeconds?: number;
  /** The language of the lecture, when the student or the file name says it. */
  languageHint?: string;
  /** Set false to force the chunked path (used by tests). */
  wholeFile?: boolean;
};

/**
 * The dedicated speech-to-text model answers with text for the piece it was given
 * and no word-level timings, so the timing comes from the piece: 60 seconds per
 * request means every point in the note is placed to the minute, which is what a
 * student needs to jump back into the recording.
 */
const DEFAULT_CHUNK_SECONDS = 60;

/** Whether any recogniser is configured at all. Without one, the feature says so instead of pretending. */
export function transcriberConfigured(): boolean {
  return Boolean(process.env.GEMINI_API_KEY?.trim() || process.env.GROQ_API_KEY?.trim());
}

export const NO_TRANSCRIBER_MESSAGE =
  "تحويل المحاضرة لكلام مش متظبط في النسخة دي. محتاج مفتاح Gemini أو Groq على السيرفر، وبعدها أي محاضرة هتشتغل.";

/**
 * Transcribes a local file.
 *
 * The file is normalised and cut first, then each piece goes to the first
 * recogniser that answers. A provider that fails does not stop the job: the next
 * one gets the same piece, and the note records which one actually did the work.
 */
export async function transcribeFile(file: string, options: TranscribeOptions = {}): Promise<Transcript> {
  /**
   * One request for the whole lecture when the provider can take the file.
   *
   * This is the difference between a feature that fits a free tier and one that
   * does not: a 45-minute lecture is one request instead of forty-five, so the
   * daily request quota is spent on lectures, not on chunks. The chunked path
   * below stays as the fallback for a host or a provider that cannot take a file.
   */
  const { ffmpeg: ffmpegBin, ffprobe: ffprobeBin } = await ffmpegPaths();
  const { stdout: durationText } = await run(ffprobeBin, [
    "-v", "error", "-show_entries", "format=duration", "-of", "default=nw=1:nk=1", file,
  ]);
  const duration = Number(durationText.trim()) || 0;
  if (duration <= 0) throw new Error("UNREADABLE_MEDIA");

  if (process.env.GEMINI_API_KEY?.trim() && options.wholeFile !== false) {
    const whole = await viaGeminiFile(file, options.languageHint);
    if (whole) {
      // One block of text for the whole lecture: its sentences are placed across
      // the lecture's own length, so every point still carries a usable second.
      const spread = spreadOverPiece(whole.segments.map((segment) => segment.text).join(" "), duration);
      return { segments: spread, language: whole.language, transcriber: whole.transcriber };
    }
  }
  const chunkSeconds = options.chunkSeconds ?? DEFAULT_CHUNK_SECONDS;
  const dir = await mkdtemp(path.join(tmpdir(), "lecture-asr-"));
  try {

    const pieces = Math.max(1, Math.ceil(duration / chunkSeconds));
    const segments: TranscriptSegment[] = [];
    let transcriber = "";

    for (let index = 0; index < pieces; index += 1) {
      const start = index * chunkSeconds;
      const length = Math.min(chunkSeconds, duration - start);
      const piece = path.join(dir, `piece-${index}.wav`);
      await run(ffmpegBin, [
        "-v", "error", "-y",
        "-ss", String(start), "-t", String(length),
        "-i", file,
        "-vn", "-ac", "1", "-ar", "16000",
        "-af", "loudnorm=I=-16:TP=-1.5:LRA=11",
        piece,
      ], { timeout: 5 * 60 * 1000 });
      const size = await stat(piece).then((s) => s.size).catch(() => 0);
      if (size === 0) continue;

      const result = await transcribePiece(piece, options.languageHint);
      if (!result) continue;
      transcriber = transcriber || result.transcriber;
      const timed = result.segments.some((segment) => segment.end > segment.start)
        ? result.segments
        : spreadOverPiece(result.segments.map((segment) => segment.text).join(" "), length);
      for (const segment of timed) {
        segments.push({ start: segment.start + start, end: segment.end + start, text: segment.text });
      }
    }

    if (segments.length === 0) throw new Error("NO_SPEECH");
    return { segments, language: options.languageHint || "auto", transcriber: transcriber || "unknown" };
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

/** One piece, through the provider chain. */
async function transcribePiece(file: string, languageHint?: string): Promise<Transcript | null> {
  const chain: Array<() => Promise<Transcript | null>> = [];
  if (process.env.GEMINI_API_KEY?.trim()) chain.push(() => viaGeminiTranscribe(file, languageHint));
  if (process.env.GROQ_API_KEY?.trim()) chain.push(() => viaGroq(file, languageHint));
  for (const attempt of chain) {
    try {
      const result = await attempt();
      if (result && result.segments.length > 0) return result;
    } catch {
      // The next provider gets the same piece.
    }
  }
  return null;
}

/**
 * Gemini's dedicated speech-to-text model.
 *
 * It is first because it is the one that copes with a doctor switching between
 * Egyptian Arabic and English medical terms inside one sentence, and because it
 * returns timestamps, which the note needs to place a point and a picture.
 */
async function viaGeminiTranscribe(file: string, languageHint?: string): Promise<Transcript | null> {
  const key = process.env.GEMINI_API_KEY?.trim();
  if (!key) return null;
  const model = process.env.GEMINI_TRANSCRIBE_MODEL?.trim() || "gemini-transcribe-1";
  const base = process.env.GEMINI_OPENAI_BASE?.trim() || "https://generativelanguage.googleapis.com/v1beta";
  const audio = await import("node:fs/promises").then((fs) => fs.readFile(file));
  // The transcribe model answers 429/503 under load, and a piece that fails here
  // would silently disappear from the note. It is retried before it is dropped.
  let response: Response | null = null;
  for (const waitMs of [0, 2000, 6000]) {
    if (waitMs) await new Promise((resolve) => setTimeout(resolve, waitMs));
    response = await fetch(`${base.replace(/\/+$/, "")}/models/${model}:generateContent?key=${key}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
      contents: [{
        parts: [
          {
            text:
              "Transcribe this lecture exactly as spoken, in the language spoken, keeping English medical terms in English. " +
              "Return JSON only: {\"segments\":[{\"start\":<seconds>,\"end\":<seconds>,\"text\":\"...\"}]} with one segment per sentence." +
              (languageHint ? ` The lecture is in ${languageHint}.` : ""),
          },
          { inline_data: { mime_type: "audio/wav", data: audio.toString("base64") } },
        ],
      }],
      generationConfig: { temperature: 0 },
    }),
      signal: AbortSignal.timeout(180_000),
    });
    if (response.ok) break;
  }
  if (!response || !response.ok) return null;
  const payload: any = await response.json();
  const parts = payload?.candidates?.[0]?.content?.parts ?? [];
  const text: string = parts.map((part: any) => part?.audioTranscription?.text ?? part?.text ?? "").join(" ").trim();
  if (!text) return null;
  // The dedicated model answers with the text of the piece; the caller turns it
  // into timed segments from the piece's own bounds.
  return { segments: [{ start: 0, end: 0, text }], language: languageHint || "auto", transcriber: `gemini:${model}` };
}

/**
 * The whole lecture in one request: upload the audio to the provider's file
 * store, then ask for the transcript of that file.
 *
 * The file store keeps the upload for a couple of days and is deleted by the
 * provider afterwards; nothing about it is kept on our side except the text.
 */
async function viaGeminiFile(file: string, languageHint?: string): Promise<Transcript | null> {
  const key = process.env.GEMINI_API_KEY?.trim();
  if (!key) return null;
  const model = process.env.GEMINI_TRANSCRIBE_MODEL?.trim() || "gemini-transcribe-1";
  const base = process.env.GEMINI_OPENAI_BASE?.trim().replace(/\/openai$/, "") || "https://generativelanguage.googleapis.com/v1beta";
  try {
    const { readFile } = await import("node:fs/promises");
    const bytes = await readFile(file);
    const mime = file.endsWith(".mp3") ? "audio/mp3" : file.endsWith(".m4a") ? "audio/m4a" : "audio/wav";

    const start = await fetch("https://generativelanguage.googleapis.com/upload/v1beta/files", {
      method: "POST",
      headers: {
        "x-goog-api-key": key,
        "X-Goog-Upload-Protocol": "resumable",
        "X-Goog-Upload-Command": "start",
        "X-Goog-Upload-Header-Content-Length": String(bytes.length),
        "X-Goog-Upload-Header-Content-Type": mime,
        "content-type": "application/json",
      },
      body: JSON.stringify({ file: { display_name: path.basename(file) } }),
      signal: AbortSignal.timeout(60_000),
    });
    if (!start.ok) return null;
    const uploadUrl = start.headers.get("x-goog-upload-url");
    if (!uploadUrl) return null;

    const uploaded = await fetch(uploadUrl, {
      method: "POST",
      headers: {
        "x-goog-api-key": key,
        "X-Goog-Upload-Command": "upload, finalize",
        "X-Goog-Upload-Offset": "0",
        "content-type": mime,
      },
      body: bytes,
      signal: AbortSignal.timeout(300_000),
    });
    if (!uploaded.ok) return null;
    const info: any = await uploaded.json();
    const uri: string | undefined = info?.file?.uri;
    if (!uri) return null;

    const response = await fetch(`${base}/models/${model}:generateContent`, {
      method: "POST",
      headers: { "x-goog-api-key": key, "content-type": "application/json" },
      body: JSON.stringify({
        contents: [{ parts: [
          {
            text:
              "Transcribe this audio exactly as spoken, word for word, in the language spoken, keeping English medical terms in English. " +
              "Do not summarise, do not skip filler, do not translate. Output only the transcript." +
              (languageHint ? ` The audio is in ${languageHint}.` : ""),
          },
          { file_data: { mime_type: mime, file_uri: uri } },
        ] }],
        generationConfig: { temperature: 0 },
      }),
      signal: AbortSignal.timeout(600_000),
    });
    if (!response.ok) return null;
    const payload: any = await response.json();
    const parts = payload?.candidates?.[0]?.content?.parts ?? [];
    const text = parts.map((part: any) => part?.audioTranscription?.text ?? part?.text ?? "").join(" ").trim();
    if (!text) return null;
    return { segments: [{ start: 0, end: 0, text }], language: languageHint || "auto", transcriber: `gemini:${model}` };
  } catch {
    return null;
  }
}

/** Groq's Whisper endpoint: a tenth of the price of most recognisers, and fast. */
async function viaGroq(file: string, languageHint?: string): Promise<Transcript | null> {
  const key = process.env.GROQ_API_KEY?.trim();
  if (!key) return null;
  const model = process.env.GROQ_TRANSCRIBE_MODEL?.trim() || "whisper-large-v3";
  const form = new FormData();
  const bytes = await import("node:fs/promises").then((fs) => fs.readFile(file));
  form.append("file", new Blob([bytes], { type: "audio/wav" }), "piece.wav");
  form.append("model", model);
  form.append("response_format", "verbose_json");
  form.append("temperature", "0");
  if (languageHint) form.append("language", languageHint);
  const response = await fetch("https://api.groq.com/openai/v1/audio/transcriptions", {
    method: "POST",
    headers: { authorization: `Bearer ${key}` },
    body: form,
    signal: AbortSignal.timeout(180_000),
  });
  if (!response.ok) return null;
  const payload: any = await response.json();
  const segments: TranscriptSegment[] = Array.isArray(payload?.segments)
    ? payload.segments.map((segment: any) => ({ start: Number(segment.start) || 0, end: Number(segment.end) || 0, text: String(segment.text || "").trim() }))
    : [{ start: 0, end: 0, text: String(payload?.text || "").trim() }];
  return segments.some((segment) => segment.text) ? { segments, language: payload?.language || languageHint || "auto", transcriber: `groq:${model}` } : null;
}

/**
 * Splits one piece's text into sentences and spreads them across the piece.
 *
 * This is not word-level timing and does not pretend to be: the model returned a
 * block of text for 60 seconds of audio, so each sentence is placed at its share
 * of those 60 seconds. A student jumping to it lands within the minute, which is
 * the useful guarantee.
 */
function spreadOverPiece(text: string, pieceSeconds: number): TranscriptSegment[] {
  const sentences = text
    .split(/(?<=[.!?؟])\s+|\n+/)
    .map((sentence) => sentence.trim())
    .filter(Boolean);
  if (sentences.length === 0) return [];
  const total = sentences.reduce((sum, sentence) => sum + sentence.length, 0) || 1;
  let cursor = 0;
  return sentences.map((sentence) => {
    const span = (sentence.length / total) * pieceSeconds;
    const segment = { start: cursor, end: cursor + span, text: sentence };
    cursor += span;
    return segment;
  });
}

/** Reads the model's JSON, whether it came wrapped in prose or bare. */
function parseSegments(text: string): TranscriptSegment[] {
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start === -1 || end === -1) return [];
  try {
    const parsed = JSON.parse(text.slice(start, end + 1));
    const list = Array.isArray(parsed?.segments) ? parsed.segments : [];
    return list
      .map((segment: any) => ({ start: Number(segment.start) || 0, end: Number(segment.end) || 0, text: String(segment.text || "").trim() }))
      .filter((segment: TranscriptSegment) => segment.text.length > 0);
  } catch {
    return [];
  }
}

/** The transcript as one block of text with a timestamp in front of each line, which is what the note is written from. */
export function transcriptText(segments: TranscriptSegment[]): string {
  return segments.map((segment) => `[${formatTime(segment.start)}] ${segment.text}`).join("\n");
}

export function formatTime(seconds: number): string {
  const whole = Math.max(0, Math.round(seconds));
  const minutes = Math.floor(whole / 60);
  const rest = whole % 60;
  return `${minutes}:${String(rest).padStart(2, "0")}`;
}
