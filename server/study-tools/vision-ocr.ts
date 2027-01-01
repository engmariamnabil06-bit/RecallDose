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

export async function readPhotoWithModel(image: Buffer, mimeType: string, language: "eng" | "ara" | "eng+ara"): Promise<VisionResult> {
  const key = process.env.GEMINI_API_KEY?.trim();
  const languageLine = language === "ara"
    ? "The page may be in Arabic, English or both. Transcribe each word in the language it is written in."
    : "The page may be in English or Arabic. Transcribe each word in the language it is written in.";
  if (!key) {
    if (groqVisionAvailable()) return readPhotoWithGroq(image, mimeType, languageLine);
    throw new Error("photo-reading-not-configured");
  }
  const model = visionModel();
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
    signal: AbortSignal.timeout(PHOTO_READ_TIMEOUT_MS),
  });

  if (!response.ok) {
    const detail = await response.text().catch(() => "");
    console.error("vision ocr failed", response.status, detail.slice(0, 200));
    // Gemini is out of quota or refusing: the free second engine reads the page.
    if (groqVisionAvailable()) {
      console.warn("Gemini could not read the photo; trying Groq vision.", response.status);
      return readPhotoWithGroq(image, mimeType, languageLine);
    }
    throw new Error(response.status === 429 ? "photo-reading-busy" : "photo-reading-failed");
  }
  const payload = await response.json().catch(() => ({})) as any;
  const parts = payload?.candidates?.[0]?.content?.parts;
  const text = Array.isArray(parts)
    ? parts.map((part: any) => (typeof part?.text === "string" ? part.text : "")).join("").trim()
    : "";
  if (!text || /^NO TEXT$/i.test(text)) return { text: "", model };
  return { text: text.slice(0, 100_000), model };
}

