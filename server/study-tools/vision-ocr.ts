/**
 * Reading a photographed page with the model that already answers the tutor.
 *
 * The local OCR engine has to start a worker inside the request, and on the
 * serverless host that worker never came back, so a photo hung instead of
 * failing. The model reads the image directly: one request, a few seconds, and
 * a plain refusal when it cannot read the page.
 */
const API_BASE = process.env.GEMINI_API_BASE?.trim().replace(/\/+$/, "") || "https://generativelanguage.googleapis.com/v1beta/models";

function visionModel(): string {
  return process.env.GEMINI_VISION_MODEL?.trim()
    || process.env.GEMINI_MODEL_FAST?.trim()
    || process.env.GEMINI_MODEL?.trim()
    || "gemini-3.1-flash-lite";
}

/**
 * Groq's free tier has a multimodal model, so a photo can still be read when
 * Gemini's twenty-a-day quota is gone. Text-only models are not usable here.
 */
export const GROQ_VISION_MODEL = process.env.GROQ_VISION_MODEL?.trim() || "qwen/qwen3.8-27b";
const GROQ_VISION_URL = process.env.GROQ_API_BASE?.trim() || "https://api.groq.com/openai/v1/chat/completions";

export function groqVisionAvailable(): boolean {
  return Boolean(process.env.GROQ_API_KEY?.trim());
}

export function visionOcrAvailable(): boolean {
  return Boolean(process.env.GEMINI_API_KEY?.trim() || groqVisionAvailable());
}

export type VisionResult = { text: string; model: string };

/**
 * How long one photo read may take before the page is called unreadable.
 *
 * A legible page comes back in about five seconds, so this keeps headroom for a
 * slow network while a photo that cannot be read is refused in seconds instead
 * of holding the student at a spinner for most of a minute. PDFs keep their
 * longer budget: a whole document legitimately takes longer than one page.
 */
const PHOTO_READ_TIMEOUT_MS = 12_000;

/**
 * How long one model may take before the next one is tried.
 *
 * A working model answers a photographed page in two to five seconds, so a
 * model still silent after eight has stopped answering, and waiting longer only
 * keeps the student at a spinner.
 */
const PHOTO_ATTEMPT_TIMEOUT_MS = 8_000;

/**
 * The whole read, across every model, stays inside this budget.
 *
 * The route gives text extraction forty-five seconds, and a read that spends all
 * of it failing is worse than a clear refusal a student can act on.
 */
const PHOTO_TOTAL_BUDGET_MS = 22_000;

/**
 * Transcribe one page. Returns the text, or throws with a message a student can
 * act on. Never invents: if the image holds no readable text it says so.
 */
/**
 * Read a whole PDF with the model. Used when the local PDF reader fails or finds
 * no text layer, which is what happens to scanned lectures and to any environment
 * where the reader cannot load its own assets.
 */
export async function readPdfWithModel(pdf: Buffer, language: "eng" | "ara" | "eng+ara"): Promise<VisionResult> {
  const key = process.env.GEMINI_API_KEY?.trim();
  if (!key) throw new Error("photo-reading-not-configured");
  const model = visionModel();
  const languageLine = language === "ara"
    ? "The document may be in Arabic, English or both. Transcribe each word in the language it is written in."
    : "The document may be in English or Arabic. Transcribe each word in the language it is written in.";
  const response = await fetch(`${API_BASE}/${model}:generateContent?key=${encodeURIComponent(key)}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      contents: [{
        role: "user",
        parts: [
          {
            text: [
              "Transcribe this lecture document exactly as it is written, for a medical student's own study notes.",
              languageLine,
              "Keep the reading order and the page order, keep headings and lists on their own lines, and keep drug names, doses, numbers and units exactly as printed.",
              "Do not summarise, explain, translate, correct or add anything. Skip page numbers and footers. If a word is unreadable, write [unreadable] instead of guessing.",
              "If the document holds no readable text at all, reply with exactly: NO TEXT",
            ].join("\n"),
          },
          { inline_data: { mime_type: "application/pdf", data: pdf.toString("base64") } },
        ],
      }],
      generationConfig: { temperature: 0, maxOutputTokens: 8000 },
    }),
    signal: AbortSignal.timeout(45_000),
  });
  if (!response.ok) {
    const detail = await response.text().catch(() => "");
    console.error("pdf model read failed", response.status, detail.slice(0, 200));
    throw new Error(response.status === 429 ? "photo-reading-busy" : "photo-reading-failed");
  }
  const payload = await response.json().catch(() => ({})) as any;
  const parts = payload?.candidates?.[0]?.content?.parts;
  const text = Array.isArray(parts)
    ? parts.map((part: any) => (typeof part?.text === "string" ? part.text : "")).join("").trim()
    : "";
  if (!text || /^NO TEXT$/i.test(text)) return { text: "", model };
  return { text: text.slice(0, 200_000), model };
}

/**
 * Read one photographed page on Groq, used when Gemini is out of quota.
 *
 * Same transcription rules as the Gemini call: exact text, no summarising, and
 * NO TEXT when the page holds nothing readable.
 */
async function readPhotoWithGroq(image: Buffer, mimeType: string, languageLine: string): Promise<VisionResult> {
  const key = process.env.GROQ_API_KEY?.trim();
  if (!key) throw new Error("photo-reading-not-configured");
  const response = await fetch(GROQ_VISION_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
    body: JSON.stringify({
      model: GROQ_VISION_MODEL,
      temperature: 0,
      max_tokens: 4000,
      messages: [{
        role: "user",
        content: [
          {
            type: "text",
            text: [
              "Transcribe this photographed page exactly as it is written, for a medical student's own study notes.",
              languageLine,
              "Keep the reading order, keep headings and lists on their own lines, and keep drug names, doses, numbers and units exactly as printed.",
              "Do not summarise, explain, translate, correct or add anything. If a word is unreadable, write [unreadable] instead of guessing.",
              "If the image holds no readable text at all, reply with exactly: NO TEXT",
            ].join("\n"),
          },
          { type: "image_url", image_url: { url: `data:${mimeType};base64,${image.toString("base64")}` } },
        ],
      }],
    }),
    signal: AbortSignal.timeout(PHOTO_READ_TIMEOUT_MS),
  });
  if (!response.ok) {
    const detail = await response.text().catch(() => "");
    console.error("groq vision ocr failed", response.status, detail.slice(0, 200));
    throw new Error(response.status === 429 ? "photo-reading-busy" : "photo-reading-failed");
  }
  const payload = await response.json().catch(() => ({})) as any;
  const text = typeof payload?.choices?.[0]?.message?.content === "string"
    ? payload.choices[0].message.content.trim()
    : "";
  if (!text || /^NO TEXT$/i.test(text)) return { text: "", model: GROQ_VISION_MODEL };
  return { text: text.slice(0, 100_000), model: GROQ_VISION_MODEL };
}

/**
 * The pixel size of a photo, read from its own header.
 *
 * A page that is too small to hold readable text is refused before the model is
 * called, so a thumbnail or a downscaled screenshot fails in the same instant a
 * student presses the button instead of after a model round trip. Formats this
 * does not recognise are passed through: the model is the better judge there.
 */
function photoSize(image: Buffer): { width: number; height: number } | null {
  if (image.length > 24 && image.readUInt32BE(0) === 0x89504e47) {
    return { width: image.readUInt32BE(16), height: image.readUInt32BE(20) };
  }
  if (image.length > 4 && image[0] === 0xff && image[1] === 0xd8) {
    let offset = 2;
    while (offset + 9 < image.length) {
      if (image[offset] !== 0xff) { offset += 1; continue; }
      const marker = image[offset + 1];
      const length = image.readUInt16BE(offset + 2);
      const isFrame = marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc;
      if (isFrame) return { height: image.readUInt16BE(offset + 5), width: image.readUInt16BE(offset + 7) };
      offset += 2 + length;
    }
    return null;
  }
  if (image.length > 30 && image.toString("ascii", 0, 4) === "RIFF" && image.toString("ascii", 8, 12) === "WEBP") {
    const kind = image.toString("ascii", 12, 16);
    if (kind === "VP8X") return { width: 1 + image.readUIntLE(24, 3), height: 1 + image.readUIntLE(27, 3) };
    if (kind === "VP8 ") return { width: image.readUInt16LE(26) & 0x3fff, height: image.readUInt16LE(28) & 0x3fff };
    if (kind === "VP8L") {
      const bits = image.readUInt32LE(21);
      return { width: (bits & 0x3fff) + 1, height: ((bits >> 14) & 0x3fff) + 1 };
    }
  }
  return null;
}

/** Below this the page cannot hold a lecture's text at a readable size. */
const MIN_SHORT_EDGE = 500;
const MIN_LONG_EDGE = 800;

export async function readPhotoWithModel(image: Buffer, mimeType: string, language: "eng" | "ara" | "eng+ara"): Promise<VisionResult> {
  const size = photoSize(image);
  if (size && (Math.min(size.width, size.height) < MIN_SHORT_EDGE || Math.max(size.width, size.height) < MIN_LONG_EDGE)) {
    throw new Error("photo-reading-failed");
  }
  const key = process.env.GEMINI_API_KEY?.trim();
  const languageLine = language === "ara"
    ? "The page may be in Arabic, English or both. Transcribe each word in the language it is written in."
    : "The page may be in English or Arabic. Transcribe each word in the language it is written in.";
  if (!key) {
    if (groqVisionAvailable()) return readPhotoWithGroq(image, mimeType, languageLine);
    throw new Error("photo-reading-not-configured");
  }
  // Which model reads the photo.
  //
  // The vision default used to be one name, and when that model stopped
  // answering the page hung until its timeout and then said the photo could not
  // be read, even for a perfectly sharp page. The text surfaces kept working on
  // a different model the whole time. So the photo now tries the models the text
  // surfaces already use, in order, each with a short timeout of its own: a model
  // that does not answer costs a few seconds, not the whole request.
  //
  // The model the text surfaces report as their engine goes first, because that
  // is the one known to answer for this key; an operator's own choice still gets
  // its turn right behind it.
  const models = Array.from(new Set([
    "gemini-3.5-flash-lite",
    process.env.GEMINI_MODEL_FAST?.trim(),
    process.env.GEMINI_MODEL?.trim(),
    process.env.GEMINI_VISION_MODEL?.trim(),
    "gemini-3.1-flash-lite",
  ].filter((name): name is string => Boolean(name && name.trim()))));
  const startedAt = Date.now();
  const failures: string[] = [];
  for (const model of models) {
    if (Date.now() - startedAt > PHOTO_TOTAL_BUDGET_MS - 3_000) {
      failures.push(`${model}: skipped, out of time`);
      continue;
    }
    try {
      const response = await fetch(`${API_BASE}/${model}:generateContent?key=${encodeURIComponent(key)}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contents: [{
            role: "user",
            parts: [
              {
                text: [
                  "Transcribe this photographed page exactly as it is written, for a medical student's own study notes.",
                  languageLine,
                  "Keep the reading order, keep headings and lists on their own lines, and keep drug names, doses, numbers and units exactly as printed.",
                  "Do not summarise, explain, translate, correct or add anything. If a word is unreadable, write [unreadable] instead of guessing.",
                  "If the image holds no readable text at all, reply with exactly: NO TEXT",
                ].join("\n"),
              },
              { inline_data: { mime_type: mimeType, data: image.toString("base64") } },
            ],
          }],
          generationConfig: { temperature: 0, maxOutputTokens: 4000 },
        }),
        signal: AbortSignal.timeout(Math.max(3_000, Math.min(PHOTO_ATTEMPT_TIMEOUT_MS, PHOTO_TOTAL_BUDGET_MS - (Date.now() - startedAt)))),
      });
      if (!response.ok) {
        const detail = await response.text().catch(() => "");
        failures.push(`${model}: ${response.status} ${detail.slice(0, 80)}`);
        continue;
      }
      const payload = await response.json().catch(() => ({})) as any;
      const parts = payload?.candidates?.[0]?.content?.parts;
      const text = Array.isArray(parts)
        ? parts.map((part: any) => (typeof part?.text === "string" ? part.text : "")).join("").trim()
        : "";
      if (!text || /^NO TEXT$/i.test(text)) return { text: "", model };
      return { text: text.slice(0, 100_000), model };
    } catch (error) {
      failures.push(`${model}: ${error instanceof Error ? error.message : "failed"}`);
    }
  }

  console.error("vision ocr failed on every model", failures.join(" | "));
  if (groqVisionAvailable()) return readPhotoWithGroq(image, mimeType, languageLine);
  throw new Error("photo-reading-failed");
}

