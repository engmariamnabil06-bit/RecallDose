/**
 * The voice for a card's video.
 *
 * A card's video needs an audio file, not device speech: the Web Speech API
 * renders to the speaker and cannot be captured, so a canvas recording made
 * with it is silent. This module produces a real MP3 with the Edge read-aloud
 * engine, which needs no key and no account.
 *
 * Two rules, both from being burned by hosted endpoints before:
 *
 * 1. The MP3 is cached in the Blob store under the card's own id and is only
 *    offered to the browser after the store has accepted it. A cached voice is
 *    the insurance against the endpoint being rate-limited from a datacenter
 *    address; offering an uncached one would mean the second view fails.
 * 2. When the voice cannot be made, the caller is told plainly and the card
 *    still becomes a video, silent, with a line saying so. A missing voice must
 *    never turn into an error page.
 *
 * This is not a model call, so it does not count against the plan's AI
 * allowance.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { MsEdgeTTS, OUTPUT_FORMAT } from "msedge-tts";
import { blobConfigured, keepOriginal, readOriginal } from "./file-store.js";
import { teacherById, type Teacher } from "./teacher.js";

/**
 * The voice ids live in config/tts.json, next to the explainer's voice, so a
 * voice changes in one place. The env vars stay as an override for a deployment
 * that wants a different one without editing the file.
 */
function readTtsConfig(): { card?: { ar?: string; en?: string } } {
  const candidates = [
    path.join(process.cwd(), "config/tts.json"),
    fileURLToPath(new URL("../../../config/tts.json", import.meta.url)),
    fileURLToPath(new URL("../../config/tts.json", import.meta.url)),
  ];
  for (const candidate of candidates) {
    try {
      return JSON.parse(readFileSync(candidate, "utf8"));
    } catch {
      // try the next location
    }
  }
  return {};
}

const TTS = readTtsConfig();
const VOICE = process.env.CARD_VOICE?.trim() || TTS.card?.ar?.trim() || "ar-EG-SalmaNeural";
const VOICE_EN = process.env.CARD_VOICE_EN?.trim() || TTS.card?.en?.trim() || "en-GB-RyanNeural";

/** The resolved fallback voices, exposed so a check can confirm which file answered. */
export const cardVoices = { ar: VOICE, en: VOICE_EN };

/**
 * The voice that reads this text: the student's own teacher when they have one,
 * the configured fallback otherwise. Arabic text goes to the teacher's Arabic
 * voice and English to their English one, so it is the same person either way.
 */
function voiceFor(text: string, teacher?: Teacher | null): string {
  if (teacher) return isMostlyArabic(text) ? teacher.ar : teacher.en;
  return isMostlyArabic(text) ? VOICE : VOICE_EN;
}

/**
 * The cached MP3 is filed under the teacher as well as the card, so a student
 * who changes their teacher hears the new one straight away instead of the old
 * recording that is still sitting in the store.
 */
export const voicePathname = (userId: string, cardId: string, teacherId?: string | null) =>
  `recalldose/voices/${userId}/${cardId}${teacherId ? `-${teacherId}` : ""}.mp3`;

/** The text a card says out loud: the prompt, the line that makes it stick, the answer. */
export function cardSpeech(input: { front: string; mnemonic?: string | null; back: string }): string {
  return [input.front, input.mnemonic ?? "", input.back].map((part) => part.trim()).filter(Boolean).join(". ");
}

/** Whether the card's words are mostly Arabic, so the Egyptian voice reads them. */
export function isMostlyArabic(text: string): boolean {
  const arabic = (text.match(/[\u0600-\u06ff]/g) ?? []).length;
  const letters = (text.match(/[A-Za-z\u0600-\u06ff]/g) ?? []).length;
  return letters > 0 && arabic / letters > 0.4;
}

/** Synthesises one MP3. Throws when the engine refuses; the caller degrades. */
export async function synthesise(text: string, teacher?: Teacher | null): Promise<Buffer> {
  const tts = new MsEdgeTTS();
  const voice = voiceFor(text, teacher);
  await tts.setMetadata(voice, OUTPUT_FORMAT.AUDIO_24KHZ_48KBITRATE_MONO_MP3);
  const { audioStream } = tts.toStream(text.slice(0, 2000));
  const chunks: Buffer[] = [];
  await new Promise<void>((resolve, reject) => {
    audioStream.on("data", (chunk: Buffer) => chunks.push(Buffer.from(chunk)));
    audioStream.on("end", () => resolve());
    audioStream.on("error", (error: Error) => reject(error));
  });
  tts.close();
  const audio = Buffer.concat(chunks);
  if (audio.length < 1000) throw new Error("TTS_EMPTY");
  return audio;
}

export type VoiceResult =
  | { available: true; url: string; cached: true; voice: string }
  | { available: false; reason: string };

/**
 * The card's voice, cached. Order matters: synthesise, store, and only then
 * answer with a URL. A store that is not configured is a reason to say the
 * voice is unavailable, not to hand back a URL that will 404.
 */
export async function voiceForCard(
  userId: string,
  cardId: string,
  input: { front: string; mnemonic?: string | null; back: string },
  teacher?: Teacher | null,
): Promise<VoiceResult> {
  const pathname = voicePathname(userId, cardId, teacher?.id);
  const url = `/api/study-tools/cards/${cardId}/voice`;
  const text = cardSpeech(input);
  const voice = voiceFor(text, teacher);

  if (blobConfigured()) {
    const existing = await readOriginal(pathname);
    if (existing) return { available: true, url, cached: true, voice };
  }

  if (!text) return { available: false, reason: "This card has no words to read." };

  let audio: Buffer;
  try {
    audio = await synthesise(text, teacher);
  } catch (error) {
    console.warn("card voice synthesis failed", error instanceof Error ? error.message : "unknown error");
    return { available: false, reason: "The voice is unavailable right now. The card still makes a silent video." };
  }

  if (!blobConfigured()) {
    return { available: false, reason: "The voice store is not configured on this deployment, so the video is silent." };
  }
  const stored = await keepOriginal(pathname, audio, "audio/mpeg");
  if (!stored) {
    return { available: false, reason: "The voice could not be saved, so the video is silent." };
  }
  return { available: true, url, cached: true, voice };
}

/** The cached MP3 for a card, or null when it has never been made. */
export async function readCardVoice(userId: string, cardId: string, teacher?: Teacher | null) {
  if (!blobConfigured()) return null;
  return readOriginal(voicePathname(userId, cardId, teacher?.id));
}

/* ------------------------------------------------------------------ notes */

/**
 * A note read out loud, in parts.
 *
 * The same engine and the same voices as a card's video - this is the app's one
 * TTS path, not a second stack - with two differences that come from the text
 * being long and mixed:
 *
 * 1. A note is cut into parts of at most ~700 characters, on sentence
 *    boundaries. Each part is one MP3, cached under the note's own revision, so
 *    a commute plays a part it has already heard instantly, a changed note is
 *    re-made instead of serving stale audio, and one slow part never holds up
 *    the whole note.
 * 2. Each part chooses its voice from its own text. Notes are written in Arabic
 *    with English terms dropped in, so a part that is mostly Arabic is read by
 *    the Egyptian voice and a mostly-English part by the English one, instead of
 *    one voice mangling half the note.
 */
export type NoteSegment = {
  index: number;
  text: string;
  characters: number;
  arabic: boolean;
  voice: string;
  /** Rough read time at the default speed, for the player's own label. */
  seconds: number;
};

const SEGMENT_LIMIT = 700;

function splitSentences(paragraph: string): string[] {
  // Arabic and English sentence ends, kept with the sentence they close.
  return paragraph
    .split(/(?<=[.!?؟…])\s+/)
    .map((part) => part.trim())
    .filter(Boolean);
}

/** Cuts a note into the parts the player will fetch one at a time. */
export function planNoteSegments(text: string, teacher?: Teacher | null): NoteSegment[] {
  const paragraphs = String(text ?? "")
    .replace(/\r\n/g, "\n")
    .split(/\n{1,}/)
    .map((part) => part.trim())
    .filter(Boolean);

  const chunks: string[] = [];
  let current = "";
  const flush = () => {
    if (current.trim()) chunks.push(current.trim());
    current = "";
  };
  for (const paragraph of paragraphs) {
    for (const sentence of splitSentences(paragraph)) {
      // A single sentence longer than the limit is cut on a word boundary.
      if (sentence.length > SEGMENT_LIMIT) {
        flush();
        let rest = sentence;
        while (rest.length > SEGMENT_LIMIT) {
          const cut = rest.lastIndexOf(" ", SEGMENT_LIMIT);
          const at = cut > SEGMENT_LIMIT * 0.6 ? cut : SEGMENT_LIMIT;
          chunks.push(rest.slice(0, at).trim());
          rest = rest.slice(at).trim();
        }
        current = rest;
        continue;
      }
      if ((current ? `${current} ${sentence}` : sentence).length > SEGMENT_LIMIT) {
        flush();
        current = sentence;
      } else {
        current = current ? `${current} ${sentence}` : sentence;
      }
    }
    // A paragraph break is a natural pause, so it ends a part.
    flush();
  }
  flush();

  return chunks.map((chunk, index) => {
    const arabic = isMostlyArabic(chunk);
    return {
      index,
      text: chunk,
      characters: chunk.length,
      arabic,
      voice: voiceFor(chunk, teacher),
      // Read-aloud pace is roughly 14 characters a second at normal speed.
      seconds: Math.max(4, Math.round(chunk.length / 14)),
    };
  });
}

/** Where one part's MP3 lives. The revision makes an edited note a new file. */
export const noteAudioPathname = (userId: string, noteId: string, revision: string, index: number) =>
  `recalldose/voices/notes/${userId}/${noteId}-${revision}-${index}.mp3`;

/** A part already made, or null. */
export async function readNoteSegment(userId: string, noteId: string, revision: string, index: number) {
  if (!blobConfigured()) return null;
  return readOriginal(noteAudioPathname(userId, noteId, revision, index));
}

/**
 * One part's audio, made if it is not there yet.
 *
 * The bytes are returned even when the store is not configured: the student is
 * mid-commute, and a part that plays once is better than an error. Caching is
 * the improvement, not the requirement.
 */
export async function noteSegmentAudio(input: {
  userId: string; noteId: string; revision: string; index: number; text: string; teacher?: Teacher | null;
}): Promise<Buffer> {
  const cached = await readNoteSegment(input.userId, input.noteId, input.revision, input.index);
  if (cached) return Buffer.from(await new Response(cached.stream as ReadableStream).arrayBuffer());
  const audio = await synthesise(input.text, input.teacher);
  if (blobConfigured()) {
    await keepOriginal(noteAudioPathname(input.userId, input.noteId, input.revision, input.index), audio, "audio/mpeg").catch(() => undefined);
  }
  return audio;
}
