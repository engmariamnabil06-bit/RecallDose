/**
 * The voice of one explanation video, one beat at a time.
 *
 * The narration is a real MP3 from the Edge read-aloud engine, not device
 * speech, for three reasons: the browser's own Arabic voice is missing on many
 * phones, it differs from device to device, and it cannot be captured, so a
 * video exported later would come out silent. The Egyptian voice
 * (ar-EG-SalmaNeural by default) sounds the same everywhere and the same audio
 * is what an MP4 export would mux in.
 *
 * A medical sentence is not one language. "الاسم العلمي هو الـ generic name" has
 * to be read as Arabic with the English term spoken in English, and the voice
 * engine will not do that on its own: asked to read the whole line in Arabic it
 * spells the Latin letters with Arabic sounds. The Edge endpoint also refuses
 * the two SSML features that would fix it - <lang> and <break> both abort the
 * request - so the sentence is split instead: every Latin run is synthesised by
 * an English voice, the Arabic around it by the Egyptian one, and the parts are
 * joined into one MP3. The frames are the same codec and rate, so joining them
 * is exact.
 *
 * It is made lazily and kept: the first person to hear a beat pays for it, and
 * every later view reads the stored file. Nothing here counts against the plan's
 * AI allowance, because it is not a model call.
 */
import { keepOriginal, readOriginalBytes } from "../study-tools/file-store.js";
import { ARABIC_VOICE, synthesise } from "../study-tools/voice.js";
import { readFileSync as readTts } from "node:fs";
const TTS = JSON.parse(readTts(new URL("../../config/tts.json", import.meta.url), "utf8"));

export const explainerVoice = () => ARABIC_VOICE;

/** The voice that says the English terms inside an Arabic sentence. */
export const explainerVoiceEnglish = () => process.env.EXPLAINER_VOICE_EN?.trim() || TTS.voiceEn;

export const beatAudioPathname = (videoId: string, index: number) => `recalldose/explainers/${videoId}/beat-${index}.mp3`;

export type VoiceSegment = { text: string; lang: "ar" | "en" };

/**
 * One narration line cut into the parts that need different voices.
 *
 * A run of Latin letters, digits and the punctuation that belongs to a term
 * ("mg", "500 mg", "film-coated", "ECG", "p.o.") is English. Everything between
 * those runs is Arabic. A term of one letter is left to the Arabic voice, which
 * reads a single letter more naturally than a second voice switching on for it.
 */
export function splitForVoices(text: string): VoiceSegment[] {
  const segments: VoiceSegment[] = [];
  const pattern = /[A-Za-z0-9][A-Za-z0-9%+\-/.]*(?:\s+[A-Za-z0-9][A-Za-z0-9%+\-/]*)*/g;
  let last = 0;
  for (const match of text.matchAll(pattern)) {
    const start = match.index ?? 0;
    const term = match[0].trim();
    if (term.replace(/[^A-Za-z0-9]/g, "").length < 2) continue;
    const before = text.slice(last, start).trim();
    if (before) segments.push({ text: before, lang: "ar" });
    segments.push({ text: term, lang: "en" });
    last = start + match[0].length;
  }
  const rest = text.slice(last).trim();
  if (rest) segments.push({ text: rest, lang: "ar" });
  return segments.length ? segments : [{ text: text.trim(), lang: "ar" }];
}

/** Joins the parts into one MP3. Same codec and rate, so the frames line up. */
async function synthesiseLine(text: string): Promise<Buffer> {
  const segments = splitForVoices(text);
  if (segments.length === 1) return synthesise(segments[0].text, segments[0].lang === "en" ? explainerVoiceEnglish() : explainerVoice());
  const parts: Buffer[] = [];
  for (const segment of segments) {
    if (!segment.text) continue;
    parts.push(await synthesise(segment.text, segment.lang === "en" ? explainerVoiceEnglish() : explainerVoice()));
  }
  return Buffer.concat(parts);
}

/** The beat's MP3: from the store when it is there, otherwise made and stored. */
export async function beatAudio(videoId: string, index: number, text: string): Promise<Buffer | null> {
  const pathname = beatAudioPathname(videoId, index);
  const stored = await readOriginalBytes(pathname);
  if (stored && stored.length > 1000) return stored;
  if (!text.trim()) return null;
  try {
    const audio = await synthesiseLine(text.slice(0, 1800));
    if (audio.length < 1000) return null;
    await keepOriginal(pathname, audio, "audio/mpeg");
    return audio;
  } catch (error) {
    console.warn("explainer narration failed", error instanceof Error ? error.message : "unknown error");
    return null;
  }
}
