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
import { MsEdgeTTS, OUTPUT_FORMAT } from "msedge-tts";
import { speakTerms } from "../explainers/terms.js";
import { blobConfigured, keepOriginal, readOriginal } from "./file-store.js";

// One place names the voice: config/tts.json. Swapping provider or voice is an edit there.
const TTS = JSON.parse(readFileSync(new URL("../../config/tts.json", import.meta.url), "utf8"));
const VOICE = process.env.CARD_VOICE?.trim() || TTS.voiceAr;
const VOICE_EN = process.env.CARD_VOICE_EN?.trim() || TTS.voiceEn;

/**
 * The Egyptian Arabic voice, named once so an explanation video can report the
 * voice it was narrated with instead of guessing it from the text.
 */
export const ARABIC_VOICE = VOICE;

export const voicePathname = (userId: string, cardId: string) => `recalldose/voices/${userId}/${cardId}.mp3`;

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
export async function synthesise(raw: string, voiceOverride?: string): Promise<Buffer> {
  // the single choke point: whatever calls this, Latin terms are spoken the Egyptian way
  const text = speakTerms(raw);
  const tts = new MsEdgeTTS();
  const voice = voiceOverride || (isMostlyArabic(text) ? VOICE : VOICE_EN);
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

/**
 * One MP3 plus the time each word starts in it.
 *
 * The board writes a word when it is spoken, so it needs the engine's own word
 * boundaries rather than a guess from the text length. The engine reports them
 * in 100-nanosecond units, which is why they are divided by 10,000 here.
 */
export async function synthesiseWithWords(
  text: string,
  voiceOverride?: string,
): Promise<{ audio: Buffer; words: { text: string; offsetMs: number; durationMs: number }[]; durationMs: number }> {
  const tts = new MsEdgeTTS();
  const voice = voiceOverride || (isMostlyArabic(text) ? VOICE : VOICE_EN);
  await tts.setMetadata(voice, OUTPUT_FORMAT.AUDIO_24KHZ_48KBITRATE_MONO_MP3, { wordBoundaryEnabled: true });
  const { audioStream, metadataStream } = tts.toStream(text.slice(0, 1800));
  const chunks: Buffer[] = [];
  let metadata = "";
  const done = new Promise<void>((resolve, reject) => {
    audioStream.on("data", (chunk: Buffer) => chunks.push(Buffer.from(chunk)));
    audioStream.on("end", () => resolve());
    audioStream.on("error", (error: Error) => reject(error));
    metadataStream?.on("data", (chunk: Buffer) => { metadata += chunk.toString(); });
  });
  await done;
  tts.close();
  let audio = Buffer.concat(chunks);
  // The boundary metadata and the audio share one socket, and now and then the
  // socket closes before the audio arrives. A line with no audio is worse than a
  // line without exact timings, so it is re-synthesised plainly and the words
  // are placed by proportion instead.
  if (audio.length < 1000) {
    const plain = await synthesise(text, voice);
    const words = text.split(/\s+/).filter(Boolean).map((word, index, all) => ({
      text: word,
      offsetMs: Math.round((index / Math.max(1, all.length)) * (plain.length / 6000) * 1000),
      durationMs: 0,
    }));
    return { audio: plain, words, durationMs: Math.round((plain.length / 6000) * 1000) };
  }
  const words: { text: string; offsetMs: number; durationMs: number }[] = [];
  for (const match of metadata.matchAll(/"Type"\s*:\s*"WordBoundary"[^}]*?"Offset"\s*:\s*(\d+)[^}]*?"Duration"\s*:\s*(\d+)[^}]*?"Text"\s*:\s*"([^"]*)"/g)) {
    words.push({ text: match[3], offsetMs: Math.round(Number(match[1]) / 10_000), durationMs: Math.round(Number(match[2]) / 10_000) });
  }
  // 24 kHz 48 kbps mono: 6000 bytes per second.
  const durationMs = Math.round((audio.length / 6000) * 1000);
  return { audio, words, durationMs };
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
): Promise<VoiceResult> {
  const pathname = voicePathname(userId, cardId);
  const url = `/api/study-tools/cards/${cardId}/voice`;

  if (blobConfigured()) {
    const existing = await readOriginal(pathname);
    if (existing) return { available: true, url, cached: true, voice: VOICE };
  }

  const text = cardSpeech(input);
  if (!text) return { available: false, reason: "This card has no words to read." };

  let audio: Buffer;
  try {
    audio = await synthesise(text);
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
  return { available: true, url, cached: true, voice: isMostlyArabic(text) ? VOICE : VOICE_EN };
}

/** The cached MP3 for a card, or null when it has never been made. */
export async function readCardVoice(userId: string, cardId: string) {
  if (!blobConfigured()) return null;
  return readOriginal(voicePathname(userId, cardId));
}
