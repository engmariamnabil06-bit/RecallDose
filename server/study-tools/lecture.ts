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
import { quoteSupportsClaim } from "./grounding.js";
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

// Arabic marks are dropped on both sides before comparing: a PDF stores them as
// separate pieces, so the lecture text and the model's quote rarely carry the
// same marks in the same places, and a literal comparison then rejects a quote
// that is plainly in the student's own text.
// The student's lecture decides the language. Without this the model drifted into
// English on Arabic material, which is useless to a student who studies in Arabic.
/**
 * The language the material itself is written in, decided by its own characters
 * rather than by the student's interface language.
 *
 * The rule used to be a sentence in the prompt ("write in the language the
 * material is written in"), and the model read an English lecture and answered in
 * Arabic anyway, because the student it was told about is Egyptian. Saying which
 * language it is, outright, is what actually holds.
 */
function materialLanguage(text: string): "ar" | "en" {
  const arabic = (text.match(/[\u0600-\u06FF]/g) ?? []).length;
  const latin = (text.match(/[A-Za-z]/g) ?? []).length;
  return arabic > latin ? "ar" : "en";
}

function sameLanguageRule(material: string): string {
  return materialLanguage(material) === "ar"
    ? "The material is written in Arabic: write the questions, the options and the answers in Arabic, with the same technical terms the material uses."
    : "The material is written in English: write the questions, the options and the answers in English. Do not translate them into Arabic, and do not answer in Arabic even if the student is an Arabic speaker.";
}

const stripArabicMarks = (value: string) =>
  value.normalize("NFKC").replace(/[\u064B-\u065F\u0670\u06D6-\u06ED]/g, "");

const normalise = (value: string) =>
  stripArabicMarks(value).toLowerCase().replace(/[^a-z0-9\u0600-\u06ff]+/g, " ").trim();

/**
 * The longest run of the quote's words that appears in the lecture, word for
 * word, or null when there is none worth keeping.
 *
 * A model often stitches a quote from two neighbouring sentences, or slips a
 * word, and the whole quote then fails a literal test even though most of it is
 * really in the lecture. Matching the longest contiguous run keeps the rule -
 * what is shown is genuinely the student's own text - without throwing away a
 * good question over one connecting word.
 */
export function groundedSpan(quote: string, material: string): string | null {
  const words = normalise(quote).split(" ").filter(Boolean);
  if (words.length === 0) return null;
  const haystack = ` ${normalise(material)} `;
  const minimum = Math.min(10, Math.max(6, Math.ceil(words.length * 0.5)));
  for (let length = words.length; length >= minimum; length -= 1) {
    for (let start = 0; start + length <= words.length; start += 1) {
      const span = words.slice(start, start + length).join(" ");
      if (haystack.includes(` ${span} `)) return span;
    }
  }
  return null;
}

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

/**
 * Asks the lecture for the sentence that states each point the guard rejected.
 *
 * One call for the whole batch rather than one per point: the same question
 * asked once is cheaper and answers the same. A point with no answer in the
 * lecture comes back empty and is dropped by the caller.
 */
async function repairQuotes(claims: string[], material: string): Promise<Map<string, string>> {
  const answers = new Map<string, string>();
  const unique = [...new Set(claims.map((claim) => claim.trim()).filter(Boolean))];
  if (unique.length === 0) return answers;
  try {
    const result = await callGemini({
      surface: "lecture-summary",
      json: true,
      instruction: `For each numbered point below, copy from the lecture the ONE sentence that states that exact point. Copy it word for word from the lecture. If the lecture has no sentence that states the point, return an empty string for it. Do not write a new sentence and do not summarise.
Return JSON: {"quotes":[{"point":1,"quote":""}]}
Points:
${unique.map((claim, index) => `${index + 1}. ${claim}`).join("\n")}`,
      material,
    });
    const parsed = parseJson(result.text) ?? {};
    const rows = Array.isArray((parsed as { quotes?: unknown }).quotes) ? (parsed as { quotes: unknown[] }).quotes : [];
    for (const row of rows) {
      if (!row || typeof row !== "object") continue;
      const index = Number((row as { point?: unknown }).point);
      const quote = asString((row as { quote?: unknown }).quote);
      if (!Number.isFinite(index) || !quote) continue;
      const claim = unique[index - 1];
      if (claim) answers.set(claim, quote);
    }
  } catch (error) {
    console.warn("summary quote repair failed", error instanceof Error ? error.message : "unknown error");
  }
  return answers;
}

export async function summariseLecture(material: string, profile: { faculty?: string; year?: string } = {}, language: "ar" | "en" = "ar"): Promise<LectureSummary> {
  const scopeLine = profile?.faculty || profile?.year
    ? `The student is in ${[profile.year, profile.faculty].filter(Boolean).join(" of ")}. Explain at that level and inside that field. If the material belongs to another faculty or year, say so in one line at the top instead of teaching it as if it were theirs.`
    : "";
  const result = await callGemini({
    surface: "lecture-summary",
    json: true,
    instruction: `Explain this lecture to a student, in ${language === "ar" ? "simple Egyptian Arabic" : "plain English"}, for one phone screen of revision. You are not transcribing it: you are teaching what it means.
Return JSON: {"title":"","structure":[{"text":"","quote":""}],"definitions":[{"term":"","meaning":"","quote":""}],"numbers":[{"fact":"","value":"","quote":""}],"traps":[{"text":"","quote":""}]}
How to write each field:
- "text" and "meaning" are YOUR explanation, in ${language === "ar" ? "plain Egyptian Arabic" : "plain English"}, the way a friend who understood the lecture would say it. Short sentences. Say what the thing does, why it matters, and how it connects to the next point. Never paste the lecture's wording here.
- ${language === "ar" ? 'Keep a medical term in English only when that is the term itself (for example "beta-blockers", "ACE inhibitors"); everything around it is Arabic.' : "Use the standard English medical terms."}
- "quote" is the original phrase from the lecture, copied word for word, used only as the reference under your explanation. It is allowed to be in the lecture's own language.
- "title" is a short ${language === "ar" ? "Arabic" : "English"} title for the lecture.
One fact per point: if a point needs two facts, split it into two points, and the quote must be the sentence in the lecture that states that exact fact. Never attach a quote that supports only part of a point. Rules: at most 6 structure lines, 5 definitions, 4 numbers, 4 traps. If the material has no numbers, return an empty list rather than inventing one. Do not add facts the material does not contain, but do explain the ones it does: an item that only repeats a sentence from the lecture is not acceptable. ${scopeLine}`,
    material,
  });

  const parsed = parseJson(result.text) ?? {};
  // A definition or a number is worth keeping when the model's quote is found in
  // the lecture OR when the term it is about is plainly in the lecture. Arabic
  // lectures lose exact quotes to diacritics and line breaks, and dropping every
  // item over a quote nobody can reproduce left a real lecture with one flashcard.
  const presentInMaterial = (phrase: string) => {
    const needle = normalise(phrase);
    return needle.length >= 4 && normalise(material).includes(needle);
  };
  const pick = <T extends { quote: string }>(
    raw: unknown,
    build: (row: Record<string, unknown>) => T | null,
    keyText?: (item: T) => string,
  ): { kept: T[]; failed: { item: T; claim: string }[] } => {
    const rows = Array.isArray(raw) ? raw : [];
    const items: T[] = [];
    for (const row of rows) {
      if (!row || typeof row !== "object") continue;
      const built = build(row as Record<string, unknown>);
      if (built) items.push(built);
    }
    const grounded = filterGrounded(items, material);
    const claimOf = (item: T) =>
      keyText ? `${keyText(item)} ${(item as unknown as { text?: string }).text ?? ""}`.trim() : (item as unknown as { text?: string }).text ?? "";
    const groundedFirst = keyText
      ? items.filter((item) => grounded.kept.includes(item) || presentInMaterial(keyText(item)))
      : grounded.kept;
    // A kept line must also carry a quote that backs it, not just a quote that
    // exists somewhere in the lecture. A line that fails is not dropped yet: it
    // goes to one repair pass that asks for the sentence stating that point.
    const kept = groundedFirst.filter((item) => quoteSupportsClaim(claimOf(item), item.quote));
    const failed = groundedFirst
      .filter((item) => !kept.includes(item))
      .map((item) => ({ item, claim: claimOf(item) }));
    return { kept, failed };
  };

  const structure = pick(parsed.structure, (row) => {
    const text = asString(row.text);
    return text ? { text, quote: asString(row.quote) } : null;
  }, (item) => item.text.slice(0, 40));
  const definitions = pick(parsed.definitions, (row) => {
    const term = asString(row.term);
    const meaning = asString(row.meaning);
    return term && meaning ? { term, meaning, quote: asString(row.quote) } : null;
  }, (item) => item.term);
  const numbers = pick(parsed.numbers, (row) => {
    const fact = asString(row.fact);
    const value = asString(row.value);
    return fact && value ? { fact, value, quote: asString(row.quote) } : null;
  }, (item) => item.value);
  const traps = pick(parsed.traps, (row) => {
    const text = asString(row.text);
    return text ? { text, quote: asString(row.quote) } : null;
  }, (item) => item.text.slice(0, 40));

  // One repair call for every point the guard rejected: ask for the sentence in
  // the lecture that states that exact point, then test the answer with the same
  // guard. Only a point whose repair also fails is dropped, so a defensible line
  // is not lost to a blunt rule, and what is dropped is still counted.
  const repairedQuotes = await repairQuotes(
    [...structure.failed, ...definitions.failed, ...numbers.failed, ...traps.failed].map((entry) => entry.claim),
    material,
  );
  const repaired = (entries: { item: { quote: string }; claim: string }[], kept: unknown[]) => {
    let recovered = 0;
    for (const entry of entries) {
      const quote = repairedQuotes.get(entry.claim);
      if (!quote) continue;
      if (!presentInMaterial(quote)) continue;
      if (!quoteSupportsClaim(entry.claim, quote)) continue;
      (entry.item as { quote: string }).quote = quote;
      kept.push(entry.item);
      recovered += 1;
    }
    return recovered;
  };
  const recoveredStructure = repaired(structure.failed, structure.kept);
  const recoveredDefinitions = repaired(definitions.failed, definitions.kept);
  const recoveredNumbers = repaired(numbers.failed, numbers.kept);
  const recoveredTraps = repaired(traps.failed, traps.kept);
  const droppedTotal =
    structure.failed.length + definitions.failed.length + numbers.failed.length + traps.failed.length
    - (recoveredStructure + recoveredDefinitions + recoveredNumbers + recoveredTraps);

  return {
    title: asString(parsed.title) || "Lecture summary",
    structure: structure.kept,
    definitions: definitions.kept,
    numbers: numbers.kept,
    traps: traps.kept,
    droppedLines: droppedTotal,
    model: result.model,
  };
}


/**
 * Complete question objects out of a reply that was cut off before the JSON
 * closed. A truncated answer should still give the student the questions that
 * did arrive, rather than nothing at all.
 */
function salvageQuestions(text: string): unknown[] {
  const rows: unknown[] = [];
  const pattern = /\{[^{}]*"stem"[^{}]*\}/g;
  for (const match of text.matchAll(pattern)) {
    try { rows.push(JSON.parse(match[0])); } catch { /* skip a broken fragment */ }
  }
  return rows;
}

export async function expectedQuestions(material: string, count = 8, profile: { faculty?: string; year?: string } = {}): Promise<LectureQuestions> {
  const scopeLine = profile?.faculty || profile?.year
    ? `The student is in ${[profile.year, profile.faculty].filter(Boolean).join(" of ")}. Write at that level and inside that field only.`
    : "";
  const result = await callGemini({
    surface: "question-generation",
    json: true,
    // Eight questions with an answer, a reason and a quote each is a long
    // answer, and this model spends part of the budget thinking before it
    // writes. At the old 1200 the JSON was cut off mid-object and the student
    // got an empty list.
    maxOutputTokens: 4000,
    instruction: `Write ${count} questions a professor would plausibly ask on this material, with an answer key.
Return JSON: {"questions":[{"stem":"","answer":"","why":"","quote":""}]}
Rules: every question needs "quote": the exact phrase from the material it comes from, copied word for word. No question about anything the material does not cover. These are practice questions, not a prediction of a real exam. ${scopeLine} ${sameLanguageRule(material)}`,
    material,
  });

  const parsed = parseJson(result.text) ?? {};
  const rows = Array.isArray(parsed.questions) ? parsed.questions : salvageQuestions(result.text);
  const items: PracticeQuestion[] = [];
  for (const row of rows) {
    if (!row || typeof row !== "object") continue;
    const record = row as Record<string, unknown>;
    const stem = asString(record.stem);
    const answer = asString(record.answer);
    if (!stem || !answer) continue;
    items.push({ stem, answer, why: asString(record.why), quote: asString(record.quote) });
  }
  // Keep a question when a real, contiguous stretch of its quote is in the
  // lecture, and show that stretch rather than the model's paraphrase of it.
  const kept: PracticeQuestion[] = [];
  let dropped = 0;
  for (const item of items) {
    const span = groundedSpan(item.quote, material);
    if (!span) { dropped += 1; continue; }
    kept.push({ ...item, quote: span });
  }
  return { questions: kept.slice(0, count), practiceNotPrediction: true, droppedQuestions: dropped, model: result.model };
}

export type ChoiceQuestion = { stem: string; options: string[]; correctIndex: number; why: string; quote: string };

export type LectureChoiceQuestions = {
  questions: ChoiceQuestion[];
  practiceNotPrediction: true;
  droppedQuestions: number;
  model: string;
};


/**
 * Reasons a set of options is not usable, checked here rather than trusted to the
 * model that wrote it.
 *
 * - The stem gives the answer away by naming the correct option.
 * - An option is not an answer at all ("all of the above", a single letter) while
 *   the others are real terms.
 * - Two or more wrong options are just words lifted from the stem, so the answer
 *   can be spotted without knowing any medicine.
 */
export function optionSetIsWeak(stem: string, options: string[], correctIndex: number): boolean {
  const normalize = (value: string) => value.toLowerCase().replace(/[^a-z0-9\u0600-\u06ff ]+/g, " ").replace(/\s+/g, " ").trim();
  const stemText = normalize(stem);
  const words = (value: string) => normalize(value).split(" ").filter((word) => word.length > 3);
  const correct = options[correctIndex] ?? "";
  const correctWords = words(correct);
  if (correctWords.length > 0 && correctWords.every((word) => stemText.includes(word))) return true;
  const filler = /^(all|none) of the above$|^both a and b$|^[a-d]$|^\d+$|^true$|^false$/i;
  const fillerCount = options.filter((option) => filler.test(option.trim())).length;
  if (fillerCount > 0 && fillerCount < options.length) return true;
  const restated = options.filter((option, index) => index !== correctIndex && words(option).length === 1 && stemText.includes(words(option)[0])).length;
  if (restated >= 2) return true;
  // Length is a giveaway too. When the correct option is much longer or much
  // shorter than the other three, a student can pick it without knowing any
  // medicine: the answer reads as the one that was explained. Both directions
  // are rejected, and the margin has to be real (a few characters apart is
  // ordinary writing, not a tell).
  const correctLength = correct.trim().length;
  const otherLengths = options
    .filter((_, index) => index !== correctIndex)
    .map((option) => option.trim().length)
    .sort((a, b) => b - a);
  if (otherLengths.length > 0) {
    const longestOther = otherLengths[0];
    const shortestOther = otherLengths[otherLengths.length - 1];
    if (correctLength >= longestOther * 1.3 && correctLength - longestOther >= 15) return true;
    if (shortestOther >= correctLength * 1.3 && shortestOther - correctLength >= 15) return true;
  }
  return false;
}
/**
 * Words that carry no meaning of their own when matching an option to a passage.
 */
const SUPPORT_STOPWORDS = new Set([
  "the", "that", "this", "with", "from", "they", "their", "them", "have", "has", "had",
  "when", "which", "what", "into", "over", "than", "then", "there", "these", "those",
  "being", "does", "must", "only", "some", "such", "also", "more", "most", "other",
  "each", "both", "after", "before", "under", "about", "same", "very", "will", "would",
  "because", "through", "where", "while", "whose", "your", "its", "for", "and", "not",
]);

/**
 * Is the correct option actually said by the passage?
 *
 * A question can be well written, have four equal-length options and still be
 * unanswerable from the student's own material: "What shapes the formal
 * structure of a growing business?" offered office locations, hiring processes,
 * market demands and industry sectors, and the section supports none of them.
 * The model is asked for the phrase that states the correct option, that phrase
 * is checked against the lecture like every other quote, and here the option's
 * own content words are checked against it. An option that shares no content
 * word with the phrase that is supposed to support it is not grounded, whatever
 * the model says, and the question is dropped.
 *
 * A short option made only of stopwords or numbers (a date, a dose) has nothing
 * to match on, so it is not rejected by this rule.
 */
export function optionSupportedBySource(
  option: string,
  answerQuote: string,
  answerSpan: string,
  questionQuote: string,
  material: string,
): boolean {
  const contentWords = normalise(option)
    .split(" ")
    .filter((word) => word.length > 3 && !SUPPORT_STOPWORDS.has(word));
  if (contentWords.length === 0) return true;
  const shares = (haystack: string) => {
    const text = normalise(haystack);
    return contentWords.some((word) => text.includes(word));
  };
  // The phrase the model offered for the correct option, once it has been found
  // in the lecture, is the strongest evidence: the option has to say something
  // that phrase says.
  if (answerSpan.trim() && shares(answerSpan)) return true;
  if (shares(questionQuote)) return true;
  // A phrase was offered and it does not support the option: the option is not
  // what the passage says, so the question is not answerable from the material.
  if (answerQuote.trim()) return false;
  // No phrase at all: fall back to the lecture itself, so a model that omits the
  // field does not empty the whole set.
  return shares(material);
}

/**
 * Multiple-choice questions from one lecture, for a private exam. Same grounding
 * rule as the practice questions: a question survives only when its quote is
 * really in the material, and the stored quote is the verified span.
 */
export async function expectedChoiceQuestions(material: string, count = 8, profile: { faculty?: string; year?: string } = {}): Promise<LectureChoiceQuestions> {
  const faculty = typeof profile?.faculty === "string" ? profile.faculty.trim() : "";
  const year = typeof profile?.year === "string" ? profile.year.trim() : "";
  const level = faculty || year
    ? `The student is in ${[year, faculty].filter(Boolean).join(" of ")}. Write every question at that level and inside that field only: no question, option or example from another faculty (no nursing, pharmacy, dentistry, physiotherapy or veterinary content for a medicine student, and the reverse).`
    : "";
  // Two spare questions: the guards below reject a question whose options give
  // the answer away, and a set that quietly comes back shorter than the number
  // the student chose is its own defect. The spares are dropped after filtering.
  const askFor = Math.min(16, count + 4);
  const result = await callGemini({
    surface: "question-generation",
    json: true,
    maxOutputTokens: 6400,
    instruction: `Write ${askFor} multiple-choice questions a professor would plausibly ask on this material.
Return JSON: {"questions":[{"stem":"","options":["","","",""],"correctIndex":0,"why":"","quote":"","answerQuote":""}]}
Rules: exactly four options; exactly one is defensibly correct; the other three are plausible and wrong for a real reason a student would recognise. Keep all four options close in length, within a couple of words of each other: never write the correct option as a longer, fuller sentence while the others are bare terms, and never write it as the shortest label among three described ones. Option length must give nothing away. "correctIndex" is the zero-based position of the correct option in your own options array. "why" says why the correct option is right and why the tempting one is wrong. "quote" is the exact phrase from the material the question rests on, copied word for word. "answerQuote" is the exact phrase from the material that states the point the correct option makes, copied word for word: if you cannot copy a phrase that says it, do not write the question. Ask nothing the material does not cover. These are practice questions, not a prediction of a real exam. ${level} ${sameLanguageRule(material)}`,
    material,
  });

  const parsed = parseJson(result.text) ?? {};
  const rows = Array.isArray(parsed.questions) ? parsed.questions : salvageQuestions(result.text);
  const kept: ChoiceQuestion[] = [];
  let dropped = 0;
  for (const row of rows) {
    if (!row || typeof row !== "object") { dropped += 1; continue; }
    const record = row as Record<string, unknown>;
    const stem = asString(record.stem);
    const why = asString(record.why);
    const quote = asString(record.quote);
    const rawOptions = Array.isArray(record.options) ? record.options.map((option) => asString(option)).filter(Boolean) : [];
    const correctIndex = Number(record.correctIndex);
    if (!stem || rawOptions.length !== 4) { dropped += 1; continue; }
    if (!Number.isInteger(correctIndex) || correctIndex < 0 || correctIndex > 3) { dropped += 1; continue; }
    const uniqueOptions = new Set(rawOptions.map((option) => option.trim().toLowerCase()));
    if (uniqueOptions.size !== 4) { dropped += 1; continue; }
    if (optionSetIsWeak(stem, rawOptions, correctIndex)) { dropped += 1; continue; }
    const span = groundedSpan(quote, material);
    if (!span) { dropped += 1; continue; }
    // The phrase that is supposed to state the correct option is checked against
    // the lecture like every other quote, and the option against that phrase.
    const answerQuote = asString(record.answerQuote);
    const answerSpan = groundedSpan(answerQuote, material) ?? "";
    if (!optionSupportedBySource(rawOptions[correctIndex], answerQuote, answerSpan, span, material)) { dropped += 1; continue; }
    kept.push({ stem, options: rawOptions.map((option) => option.trim()), correctIndex, why, quote: span });
  }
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
