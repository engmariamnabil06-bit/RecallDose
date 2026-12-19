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

export function visionOcrAvailable(): boolean {
  return Boolean(process.env.GEMINI_API_KEY?.trim());
}

export type VisionResult = { text: string; model: string };

/**
 * Transcribe one page. Returns the text, or throws with a message a student can
 * act on. Never invents: if the image holds no readable text it says so.
 */
export async function readPhotoWithModel(image: Buffer, mimeType: string, language: "eng" | "ara" | "eng+ara"): Promise<VisionResult> {
  const key = process.env.GEMINI_API_KEY?.trim();
  if (!key) throw new Error("photo-reading-not-configured");
  const model = visionModel();
  const languageLine = language === "ara"
    ? "The page may be in Arabic, English or both. Transcribe each word in the language it is written in."
    : "The page may be in English or Arabic. Transcribe each word in the language it is written in.";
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
    signal: AbortSignal.timeout(40_000),
  });

  if (!response.ok) {
    const detail = await response.text().catch(() => "");
    console.error("vision ocr failed", response.status, detail.slice(0, 200));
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

/**
 * Read a whole PDF with the model. Used when neither local reader finds
 * selectable text, which is what a scanned lecture looks like, and also what a
 * host looks like when the local reader cannot load its own worker.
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
