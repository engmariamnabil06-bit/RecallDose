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
 * It is made lazily and kept: the first person to hear a beat pays for it, and
 * every later view reads the stored file. Nothing here counts against the plan's
 * AI allowance, because it is not a model call.
 */
import { keepOriginal, readOriginalBytes } from "../study-tools/file-store.js";
import { ARABIC_VOICE, synthesise } from "../study-tools/voice.js";

export const explainerVoice = () => ARABIC_VOICE;

export const beatAudioPathname = (videoId: string, index: number) => `recalldose/explainers/${videoId}/beat-${index}.mp3`;

/** The beat's MP3: from the store when it is there, otherwise made and stored. */
export async function beatAudio(videoId: string, index: number, text: string): Promise<Buffer | null> {
  const pathname = beatAudioPathname(videoId, index);
  const stored = await readOriginalBytes(pathname);
  if (stored && stored.length > 1000) return stored;
  if (!text.trim()) return null;
  try {
    // The engine has a per-request limit; a beat is two sentences, so this only
    // guards against a malformed script.
    const audio = await synthesise(text.slice(0, 1800), explainerVoice());
    await keepOriginal(pathname, audio, "audio/mpeg");
    return audio;
  } catch (error) {
    console.warn("explainer narration failed", error instanceof Error ? error.message : "unknown error");
    return null;
  }
}
