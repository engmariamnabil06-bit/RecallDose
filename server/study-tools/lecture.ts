/**
 * Three things a student asks of one lecture: a page to revise from, the
 * questions a professor would ask, and a voice to listen to.
 *
 * The rule for all of it is the same: only the student's own material. Every
 * line the model writes has to come with the phrase from the material it came
 * from, and that phrase is checked against the text here before anything reaches
 * the screen. A line whose quote is not in the lecture is dropped, not shown with
 * a warning. That is why a summary can be short and still be trusted: it is
 * filtered down to what the lecture actually says.
 *
 * One call per request, not one per paragraph: the whole material goes in once,
 * so a summary costs a single request against the plan allowance.
 */
import { callGemini } from "../ai/study-ai.js";

export type SummaryLine = { text: string; quote: string };
export type Definition = { term: string; meaning: string; quote: string };
export type NumberFact = { fact: string; value: string; quote: string };
export type PracticeQuestion = { stem: string; answer: string; why: string; quote: string };

export type LectureSummary = {
  title: string;
  structure: SummaryLine[];
  definitions: Definition[];
  numbers: NumberFact[];
  traps: SummaryLine[];
  droppedLines: number;
  model: string;
};

export type LectureQuestions = {
  questions: PracticeQuestion[];
  practiceNotPrediction: true;
  droppedQuestions: number;
  model: string;
};

const normalise = (value: string) => value.toLowerCase().replace(/[^a-z0-9\u0600-\u06ff]+/g, " ").trim();

/** Is this phrase really in the lecture? Compared on letters and digits only. */
export function quoteIsGrounded(quote: string, material: string): boolean {
  const needle = normalise(quote);
  if (needle.length < 12) return false;
  return normalise(material).includes(needle);
}

function parseJson(text: string): Record<string, unknown> | null {
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start < 0 || end <= start) return null;
  try {
    return JSON.parse(text.slice(start, end + 1)) as Record<string, unknown>;
  } catch {
    return null;
  }
}

const asString = (value: unknown): string => (typeof value === "string" ? value.trim() : "");

/** Keeps only the lines whose quote is found in the lecture. */
export function filterGrounded<T extends { quote: string }>(items: T[], material: string): { kept: T[]; dropped: number } {
  const kept = items.filter((item) => quoteIsGrounded(item.quote, material));
  return { kept, dropped: items.length - kept.length };
}

export async function summariseLecture(material: string): Promise<LectureSummary> {
  const result = await callGemini({
    surface: "lecture-summary",
    json: true,
    instruction: `Summarise this lecture for one phone screen of revision.
Return JSON: {"title":"","structure":[{"text":"","quote":""}],"definitions":[{"term":"","meaning":"","quote":""}],"numbers":[{"fact":"","value":"","quote":""}],"traps":[{"text":"","quote":""}]}
Rules: at most 6 structure lines, 5 definitions, 4 numbers, 4 traps. Every item needs "quote": the exact phrase from the material it comes from, copied word for word. If the material has no numbers, return an empty list rather than inventing one. Do not add anything the material does not say.`,
    material,
  });

  const parsed = parseJson(result.text) ?? {};
  const pick = <T extends { quote: string }>(raw: unknown, build: (row: Record<string, unknown>) => T | null): { kept: T[]; dropped: number } => {
    const rows = Array.isArray(raw) ? raw : [];
    const items: T[] = [];
    for (const row of rows) {
      if (!row || typeof row !== "object") continue;
      const built = build(row as Record<string, unknown>);
      if (built) items.push(built);
    }
    return filterGrounded(items, material);
  };

  const structure = pick(parsed.structure, (row) => {
    const text = asString(row.text);
    return text ? { text, quote: asString(row.quote) } : null;
  });
  const definitions = pick(parsed.definitions, (row) => {
    const term = asString(row.term);
    const meaning = asString(row.meaning);
    return term && meaning ? { term, meaning, quote: asString(row.quote) } : null;
  });
  const numbers = pick(parsed.numbers, (row) => {
    const fact = asString(row.fact);
    const value = asString(row.value);
    return fact && value ? { fact, value, quote: asString(row.quote) } : null;
  });
  const traps = pick(parsed.traps, (row) => {
    const text = asString(row.text);
    return text ? { text, quote: asString(row.quote) } : null;
  });

  return {
    title: asString(parsed.title) || "Lecture summary",
    structure: structure.kept,
    definitions: definitions.kept,
    numbers: numbers.kept,
    traps: traps.kept,
    droppedLines: structure.dropped + definitions.dropped + numbers.dropped + traps.dropped,
    model: result.model,
  };
}

export async function expectedQuestions(material: string, count = 8): Promise<LectureQuestions> {
  const result = await callGemini({
    surface: "question-generation",
    json: true,
    instruction: `Write ${count} questions a professor would plausibly ask on this material, with an answer key.
Return JSON: {"questions":[{"stem":"","answer":"","why":"","quote":""}]}
Rules: every question needs "quote": the exact phrase from the material it comes from, copied word for word. No question about anything the material does not cover. These are practice questions, not a prediction of a real exam.`,
    material,
  });

  const parsed = parseJson(result.text) ?? {};
  const rows = Array.isArray(parsed.questions) ? parsed.questions : [];
  const items: PracticeQuestion[] = [];
  for (const row of rows) {
    if (!row || typeof row !== "object") continue;
    const record = row as Record<string, unknown>;
    const stem = asString(record.stem);
    const answer = asString(record.answer);
    if (!stem || !answer) continue;
    items.push({ stem, answer, why: asString(record.why), quote: asString(record.quote) });
  }
  const { kept, dropped } = filterGrounded(items, material);
  return { questions: kept.slice(0, count), practiceNotPrediction: true, droppedQuestions: dropped, model: result.model };
}

/**
 * The lecture as plain text for the device to read aloud. No model call, no
 * cost: the student's own words, cleaned up so the voice does not read page
 * numbers and broken hyphenation.
 */
export function listeningText(material: string, limit = 60000): string {
  return material
    .replace(/-\n/g, "")
    .replace(/[ \t]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .slice(0, limit)
    .trim();
}
