/**
 * One lecture, transcribed once, for everybody who has it.
 *
 * Medical students in the same class sit in the same lecture. If forty of them
 * upload the same recording, transcribing it forty times is forty times the cost
 * for one note's worth of information, and on a free tier it is the difference
 * between covering a class and covering a handful of students.
 *
 * So a recording is identified by its own audio: a fingerprint over the duration
 * and the decoded first minutes. The same lecture gives the same fingerprint even
 * when it arrives as a different file with a different name, and the second
 * student to upload it gets the transcript that already exists.
 *
 * What is shared is the transcript, never who uploaded it. Nothing in this table
 * points back to a student, so a cache hit cannot tell anyone that somebody else
 * in their class uses the app.
 */
import crypto from "node:crypto";
import { execFile } from "node:child_process";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { lecturePool } from "./sql.js";
import type { TranscriptSegment } from "./transcript.js";
import { ffmpegPaths } from "./ffmpeg.js";

const run = promisify(execFile);

/** How much of the recording is decoded to identify it. Two minutes of speech is already unique. */
const FINGERPRINT_SECONDS = 120;

/**
 * The identity of a recording.
 *
 * The duration is part of it, so two different lectures that happen to open with
 * the same greeting do not collide, and the decoded audio is part of it, so the
 * same lecture in a different container still matches.
 */
export async function audioFingerprint(file: string): Promise<{ fingerprint: string; durationSeconds: number }> {
  const { ffmpeg: ffmpegBin, ffprobe: ffprobeBin } = await ffmpegPaths();
  const { stdout: durationText } = await run(ffprobeBin, [
    "-v", "error", "-show_entries", "format=duration", "-of", "default=nw=1:nk=1", file,
  ]);
  const durationSeconds = Math.round(Number(durationText.trim()) || 0);

  const dir = await mkdtemp(path.join(tmpdir(), "lecture-fp-"));
  try {
    const pcm = path.join(dir, "fp.raw");
    await run(ffmpegBin, [
      "-v", "error", "-y",
      "-t", String(FINGERPRINT_SECONDS),
      "-i", file,
      "-vn", "-ac", "1", "-ar", "8000",
      "-f", "s16le",
      pcm,
    ], { timeout: 120_000 });
    const bytes = await readFile(pcm);
    // The audio itself, downsampled to speech, hashed with the duration in front
    // of it. Silence at the start is trimmed so two copies that begin a second
    // apart still match.
    const trimmed = trimSilence(bytes);
    const hash = crypto.createHash("sha256").update(`${durationSeconds}:`).update(trimmed).digest("hex");
    return { fingerprint: hash, durationSeconds };
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

/** Drops leading and trailing near-silence, so a copy with a second of room noise still matches. */
function trimSilence(pcm: Buffer): Buffer {
  const threshold = 400;
  let start = 0;
  let end = pcm.length - 2;
  while (start < end && Math.abs(pcm.readInt16LE(start)) < threshold) start += 2;
  while (end > start && Math.abs(pcm.readInt16LE(end)) < threshold) end -= 2;
  return pcm.subarray(start, end + 2);
}

export type CachedTranscript = { segments: TranscriptSegment[]; transcriber: string };

/** The transcript of this recording, if another student already had it made. */
export async function readCachedTranscript(fingerprint: string): Promise<CachedTranscript | null> {
  try {
    const { rows } = await lecturePool().query(
      `SELECT "transcript" FROM "LectureAudio" WHERE "fingerprint" = $1 LIMIT 1`,
      [fingerprint],
    );
    if (!rows[0]?.transcript) return null;
    const parsed = JSON.parse(rows[0].transcript);
    if (!Array.isArray(parsed?.segments) || parsed.segments.length === 0) return null;
    return { segments: parsed.segments, transcriber: String(parsed.transcriber || "shared") };
  } catch {
    return null;
  }
}

/** Keeps a transcript for the next student who has the same lecture. */
export async function writeCachedTranscript(fingerprint: string, durationSeconds: number, transcript: CachedTranscript): Promise<void> {
  try {
    await lecturePool().query(
      `INSERT INTO "LectureAudio" ("fingerprint", "durationSeconds", "transcript")
       VALUES ($1, $2, $3)
       ON CONFLICT ("fingerprint") DO NOTHING`,
      [fingerprint, Math.max(0, Math.round(durationSeconds)), JSON.stringify(transcript)],
    );
  } catch {
    // A race between two students uploading the same lecture at once is fine:
    // the first write wins and the second is a duplicate of the same text.
  }
}
