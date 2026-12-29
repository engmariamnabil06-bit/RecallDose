/**
 * The voice of one explanation video, one scene at a time.
 *
 * The narration is a real audio file, not device speech: the browser's Arabic
 * voice is missing on many phones, differs from device to device, and would make
 * the same video sound different for every student.
 *
 * Two engines, in order. The read-aloud engine (Edge) is free and does not
 * touch the model allowance, but it opens a socket that now and then closes
 * before the audio arrives, so every line is tried there first, twice, and a
 * line that comes back empty is not an error until the second engine has also
 * refused. The second engine is Gemini's own speech model: it costs a model
 * call, and it returns raw PCM, which is wrapped in a WAV header here so a
 * browser can play it without a converter.
 *
 * A medical sentence is not one language. "الاسم العلمي هو الـ afterload" has to
 * be read as Arabic with the English term spoken in English, and one voice asked
 * to read the whole line in Arabic spells the Latin letters with Arabic sounds.
 * So the line is cut into its Arabic and Latin runs and each run is read by the
 * voice for its own language. When that produces nothing, the line is tried
 * whole before either engine is given up on.
 *
 * Every line is stored once and read back on every later view, so watching a
 * video costs nothing after it is made.
 */
import { keepOriginal, originalExists, readOriginal } from "../study-tools/file-store.js";
import { synthesise } from "../study-tools/voice.js";

/** A folder per student, per lecture, per topic: nothing is guessable from another account. */
const folder = (userId: string, fileId: string, topicKey: string) =>
  `recalldose/explainers/${userId}/${fileId}/${topicKey}`;

export const scriptPathname = (userId: string, fileId: string, topicKey: string) =>
  `${folder(userId, fileId, topicKey)}/script.json`;

export const beatPathname = (userId: string, fileId: string, topicKey: string, index: number) =>
  `${folder(userId, fileId, topicKey)}/beat-${index}.mp3`;

export const indexPathname = (userId: string) => `recalldose/explainers/${userId}/index.json`;

/** One run of text and the language that should read it. */
export type VoiceSegment = { text: string; lang: "ar" | "en" };

/**
 * A line cut into the parts that need different voices.
 *
 * A run of Latin letters, digits and the punctuation that belongs to a term
 * ("afterload", "500 mg", "p.o.") is English. Everything between those runs is
 * Arabic. A single Latin letter is left to the Arabic voice, which reads one
 * letter more naturally than a second voice switching on for it.
 */
export function splitForVoices(text: string): VoiceSegment[] {
  const segments: VoiceSegment[] = [];
  const pattern = /[A-Za-z0-9][A-Za-z0-9%+\-/.]*(?:\s+[A-Za-z0-9][A-Za-z0-9%+\-/]*)*/g;
  let last = 0;
  for (const match of text.matchAll(pattern)) {
    const start = match.index ?? 0;
    const term = match[0];
    if (start > last) {
      const arabic = text.slice(last, start);
      if (arabic.trim()) segments.push({ text: arabic.trim(), lang: "ar" });
    }
    if (term.replace(/[^A-Za-z0-9]/g, "").length > 1) segments.push({ text: term.trim(), lang: "en" });
    else if (term.trim()) segments.push({ text: term.trim(), lang: "ar" });
    last = start + term.length;
  }
  if (last < text.length) {
    const tail = text.slice(last);
    if (tail.trim()) segments.push({ text: tail.trim(), lang: "ar" });
  }
  return segments.length ? segments : [{ text: text.trim(), lang: "ar" }];
}

/** The read-aloud engine, tried twice: its socket sometimes closes early. */
async function edgeLine(text: string): Promise<Buffer | null> {
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const audio = await synthesise(text);
      if (audio.length > 1000) return audio;
    } catch (error) {
      console.warn("explainer voice: edge attempt", attempt + 1, error instanceof Error ? error.message : "unknown error");
    }
  }
  return null;
}

/** Raw 24 kHz mono PCM wrapped in a WAV header, which every browser plays. */
export function wavFromPcm(pcm: Buffer, sampleRate = 24000, channels = 1, bits = 16): Buffer {
  const header = Buffer.alloc(44);
  header.write("RIFF", 0);
  header.writeUInt32LE(36 + pcm.length, 4);
  header.write("WAVE", 8);
  header.write("fmt ", 12);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(channels, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE((sampleRate * channels * bits) / 8, 28);
  header.writeUInt16LE((channels * bits) / 8, 32);
  header.writeUInt16LE(bits, 34);
  header.write("data", 36);
  header.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([header, pcm]);
}

/** The second engine: Gemini's speech model, returned as playable WAV. */
async function geminiLine(text: string): Promise<Buffer | null> {
  const key = process.env.GEMINI_API_KEY?.trim();
  if (!key) return null;
  const model = process.env.GEMINI_TTS_MODEL?.trim() || "gemini-2.5-flash-preview-tts";
  const voice = process.env.GEMINI_TTS_VOICE?.trim() || "Kore";
  try {
    const response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
      {
        method: "POST",
        signal: AbortSignal.timeout(25000),
        headers: { "Content-Type": "application/json", "x-goog-api-key": key },
        body: JSON.stringify({
          contents: [{ parts: [{ text: text.slice(0, 1800) }] }],
          generationConfig: {
            responseModalities: ["AUDIO"],
            speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: voice } } },
          },
        }),
      },
    );
    if (!response.ok) {
      console.warn("explainer voice: gemini tts", response.status);
      return null;
    }
    const data = (await response.json()) as any;
    const inline = data?.candidates?.[0]?.content?.parts?.[0]?.inlineData ?? data?.candidates?.[0]?.content?.parts?.[0]?.inline_data;
    if (!inline?.data) return null;
    const pcm = Buffer.from(inline.data, "base64");
    if (pcm.length < 1000) return null;
    return wavFromPcm(pcm);
  } catch (error) {
    console.warn("explainer voice: gemini tts failed", error instanceof Error ? error.message : "unknown error");
    return null;
  }
}

/**
 * One line as one audio file: the read-aloud engine first, the speech model when
 * that comes back empty. Nothing is stored here; the caller stores what it gets.
 */
export async function narrateLine(text: string): Promise<Buffer> {
  const trimmed = text.trim();
  if (!trimmed) throw new Error("EMPTY_LINE");

  const segments = splitForVoices(trimmed);
  const parts: Buffer[] = [];
  let edgeWorked = true;
  for (const segment of segments) {
    // The engine picks the voice from the text itself, so a Latin run goes to
    // the English voice and an Arabic run to the Egyptian one.
    const audio = await edgeLine(segment.text);
    if (!audio) {
      edgeWorked = false;
      break;
    }
    parts.push(audio);
  }
  if (edgeWorked && parts.length > 0) {
    const joined = Buffer.concat(parts);
    if (joined.length > 1000) return joined;
  }

  // A line split into pieces can fail on one piece; the whole line often reads
  // fine, so it is tried once before the other engine is paid for.
  const whole = await edgeLine(trimmed);
  if (whole) return whole;

  const spoken = await geminiLine(trimmed);
  if (spoken) return spoken;

  throw new Error("TTS_EMPTY");
}

/** The stored narration for one scene, if it has already been made. */
export async function storedBeat(userId: string, fileId: string, topicKey: string, index: number) {
  const pathname = beatPathname(userId, fileId, topicKey, index);
  if (!(await originalExists(pathname))) return null;
  return readOriginal(pathname);
}

/** Makes one scene's narration and stores it. Returns false when it could not be stored. */
export async function makeBeat(
  userId: string,
  fileId: string,
  topicKey: string,
  index: number,
  narration: string,
): Promise<boolean> {
  const audio = await narrateLine(narration);
  // The container has to match the bytes: the read-aloud engine answers in MP3,
  // the speech model in WAV, and a browser is told which one to expect.
  const isWav = audio.subarray(0, 4).toString("ascii") === "RIFF";
  return keepOriginal(beatPathname(userId, fileId, topicKey, index), audio, isWav ? "audio/wav" : "audio/mpeg");
}
