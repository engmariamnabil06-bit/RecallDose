/**
 * Practical exam stations written from one lecture.
 *
 * She asked for practicals for every faculty, and for the AI to write them: no
 * hand-written bank. So a station is generated from the material a student or a
 * teacher uploaded, in the shape their own practical takes (faculties.ts), and
 * it is thrown away unless it is really grounded in that material.
 *
 * The guard is the same one the lecture questions use: a station survives only
 * when its quote is found in the lecture, word for word, and when the terms it
 * says a correct answer must contain are terms the lecture actually uses. A
 * station about something the lecture does not cover is the one failure a
 * student cannot see, so it is dropped here rather than shown with a warning.
 *
 * Each station also carries the checklist a marker would tick and the passage
 * the marking rests on, so an answer can be marked later without the lecture
 * being re-read and without anything being invented at marking time.
 */
import { callGemini } from "../ai/study-ai.js";
import { groundedSpan } from "../study-tools/lecture.js";
import { shapeFor, type FacultyShape } from "./faculties.js";
import { normalise, passageAround, words } from "./text.js";
import type { SealedStation } from "./token.js";

export type StationFigure = { id: string; page: number };

export type StationDraft = SealedStation & { figureId: string | null; figurePage: number | null };

export type WriteResult = {
  stations: StationDraft[];
  dropped: number;
  model: string;
  shape: FacultyShape;
};

function materialLanguage(text: string): "ar" | "en" {
  const arabic = (text.match(/[\u0600-\u06FF]/g) ?? []).length;
  const latin = (text.match(/[A-Za-z]/g) ?? []).length;
  return arabic > latin ? "ar" : "en";
}

function parseJson(text: string): Record<string, unknown> | null {
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start < 0 || end <= start) return null;
  try { return JSON.parse(text.slice(start, end + 1)) as Record<string, unknown>; } catch { return null; }
}

const asString = (value: unknown): string => (typeof value === "string" ? value.trim() : "");

export async function writeStations(input: {
  material: string;
  faculty: string;
  subject: string;
  topic: string;
  count: number;
  language: "ar" | "en";
  figures: StationFigure[];
}): Promise<WriteResult> {
  const shape = shapeFor(input.faculty);
  const language = materialLanguage(input.material);
  const figureList = input.figures.slice(0, 40);
  const figureLine = figureList.length
    ? `Figures from the student's own lecture are listed below as id and page. If a station is about what one of them shows, put its id in "figure"; otherwise leave "figure" empty. Never invent a figure id.
${figureList.map((figure) => `${figure.id} (page ${figure.page})`).join("\n")}`
    : `This lecture has no figures, so leave "figure" empty for every station.`;

  const result = await callGemini({
    surface: "osce-stations",
    json: true,
    maxOutputTokens: 5000,
    instruction: `Write ${input.count} practical exam stations (OSCE style) for a ${shape.en} student, from the STUDENT MATERIAL below and from nothing else.
${shape.instruction}
Return JSON only: {"stations":[{"kind":"","title":"","prompt":"","answer":"","mustInclude":[""],"checklist":[{"step":""}],"quote":"","figure":""}]}
How to write each field:
- "kind": one of ${shape.kinds.map((kind) => `"${kind.key}"`).join(", ")}. Never another kind.
- "title": two to four words naming what the station is about.
- "prompt": what the examiner says to the student, at most 40 words, asking for ONE thing.
- "answer": the model answer, one to three sentences, using only facts stated in the material.
- "mustInclude": two to four exact terms a correct answer has to contain, spelled as the material spells them.
- "checklist": three to six short steps a marker ticks off, in the order a marker checks them. Each step is one idea.
- "quote": the exact sentence from the material the station rests on, copied word for word.
- "figure": a figure id from the list, or "".
${figureLine}
Never write a station about anything the material does not cover. Never ask the student to carry out a technique with their hands: ask what they would do, in what order, or what they would look for. Never invent a drug, a dose, a value or a guideline the material does not state. Do not repeat the same question twice.
${language === "ar"
      ? "The material is in Arabic: write the station, the answer and the checklist in Arabic, keeping the medical terms in English where the material keeps them."
      : "The material is in English: write the station, the answer and the checklist in English. Do not translate into Arabic."}
${input.subject ? `The subject is ${input.subject}.` : ""}${input.topic ? ` The topic is ${input.topic}.` : ""}`,
    material: input.material,
  });

  const parsed = parseJson(result.text) ?? {};
  const rows = Array.isArray(parsed.stations) ? parsed.stations : [];
  const materialNormalised = normalise(input.material);
  const stations: StationDraft[] = [];
  let dropped = 0;
  const seen = new Set<string>();

  for (const row of rows) {
    if (!row || typeof row !== "object") { dropped += 1; continue; }
    const record = row as Record<string, unknown>;
    const kind = asString(record.kind);
    const title = asString(record.title);
    const prompt = asString(record.prompt);
    const answer = asString(record.answer);
    const quote = asString(record.quote);
    const allowedKind = shape.kinds.some((item) => item.key === kind);

    if (!prompt || !answer || !allowedKind) { dropped += 1; continue; }
    if (prompt.length < 12 || answer.length < 3) { dropped += 1; continue; }

    // The quote has to be in the lecture. What is kept is the verified span, not
    // the model's paraphrase of it.
    const span = groundedSpan(quote, input.material);
    if (!span) { dropped += 1; continue; }

    // The terms the answer must contain have to be the lecture's own terms.
    const mustInclude = (Array.isArray(record.mustInclude) ? record.mustInclude : [])
      .map((item) => asString(item))
      .filter((item) => item.length >= 2 && item.length <= 60)
      .filter((item) => {
        const needle = normalise(item);
        if (!needle) return false;
        if (materialNormalised.includes(needle)) return true;
        // A multi-word term is accepted when most of its words are in the lecture.
        const parts = words(item);
        if (parts.length < 2) return false;
        const present = parts.filter((part) => materialNormalised.includes(part)).length;
        return present >= Math.ceil(parts.length * 0.7);
      })
      .slice(0, 4);
    if (mustInclude.length === 0) { dropped += 1; continue; }

    const checklist = (Array.isArray(record.checklist) ? record.checklist : [])
      .map((item) => {
        if (typeof item === "string") return { step: item.trim(), weight: 1 };
        if (!item || typeof item !== "object") return null;
        const step = asString((item as Record<string, unknown>).step);
        return step ? { step, weight: 1 } : null;
      })
      .filter((item): item is { step: string; weight: number } => Boolean(item && item.step.length >= 3))
      .slice(0, 6);
    if (checklist.length < 2) { dropped += 1; continue; }

    const key = normalise(prompt).slice(0, 80);
    if (seen.has(key)) { dropped += 1; continue; }
    seen.add(key);

    const figureId = asString(record.figure);
    const figure = figureList.find((item) => item.id === figureId) ?? null;

    stations.push({
      kind,
      title: title || prompt.slice(0, 40),
      prompt,
      answer,
      mustInclude,
      checklist,
      quote: span,
      passage: passageAround(input.material, span),
      figureId: figure ? figure.id : null,
      figurePage: figure ? figure.page : null,
      faculty: shape.key,
      subject: input.subject,
      language,
    });
  }

  return { stations: stations.slice(0, input.count), dropped, model: result.model, shape };
}
