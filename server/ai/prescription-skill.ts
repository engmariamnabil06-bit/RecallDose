/**
 * Reading a drug and a prescription: the first skill in «نمّي مهاراتك».
 *
 * The skill has two halves, and they are grounded differently on purpose.
 *
 *  - The shorthand a prescription is written in (qd, bid, tid, prn, PO, IM, IV,
 *    and the Egyptian shorthand a doctor actually writes) is a fixed notation,
 *    not a fact about anybody's lecture. It is a constant table in this file so
 *    a meaning can never be invented, and the material is only scanned to mark
 *    which of those codes the student's own lecture uses.
 *  - Everything about a drug - what it is for, how much, what to warn about -
 *    comes from the student's uploaded material and nowhere else. Every line the
 *    model returns has to quote the material word for word, or it is dropped and
 *    the skill says the material does not cover it. A lecture that never warns
 *    about anything gets a "not covered" line, not a borrowed warning.
 *
 * Grading a student's reading is a model call with a deterministic fallback, so
 * the exercise still marks itself when no model key is configured.
 */
import { callGemini, sampleMaterial } from "./study-ai.js";
import { normalise } from "./material-citations.js";

export type SkillLanguage = "ar" | "en";

export type NotationGroup = "frequency" | "route" | "timing" | "form" | "duration";

export type NotationEntry = {
  code: string;
  group: NotationGroup;
  en: string;
  ar: string;
};

/**
 * The notation, as it is written on a real prescription.
 *
 * The Latin abbreviations are the ones Egyptian prescriptions and drug labels
 * carry. The Arabic entries are the local shorthand students meet on a clinic
 * pad; they are written the way a doctor writes them, and a student should treat
 * a code they have not seen before as a question for the pharmacist rather than
 * a guess.
 */
export const NOTATION: NotationEntry[] = [
  { code: "qd", group: "frequency", en: "once a day", ar: "مرة واحدة في اليوم" },
  { code: "bid", group: "frequency", en: "twice a day", ar: "مرتين في اليوم" },
  { code: "tid", group: "frequency", en: "three times a day", ar: "ثلاث مرات في اليوم" },
  { code: "qid", group: "frequency", en: "four times a day", ar: "أربع مرات في اليوم" },
  { code: "q8h", group: "frequency", en: "every 8 hours", ar: "كل ٨ ساعات" },
  { code: "q12h", group: "frequency", en: "every 12 hours", ar: "كل ١٢ ساعة" },
  { code: "prn", group: "frequency", en: "when needed", ar: "عند اللزوم" },
  { code: "stat", group: "frequency", en: "one dose now, at once", ar: "جرعة واحدة فورًا" },
  { code: "hs", group: "timing", en: "at bedtime", ar: "قبل النوم" },
  { code: "ac", group: "timing", en: "before food", ar: "قبل الأكل" },
  { code: "pc", group: "timing", en: "after food", ar: "بعد الأكل" },
  { code: "po", group: "route", en: "by mouth", ar: "عن طريق الفم" },
  { code: "im", group: "route", en: "into the muscle", ar: "في العضل" },
  { code: "iv", group: "route", en: "into the vein", ar: "في الوريد" },
  { code: "sc", group: "route", en: "under the skin", ar: "تحت الجلد" },
  { code: "pr", group: "route", en: "per rectum", ar: "عن طريق الشرج" },
  { code: "sl", group: "route", en: "under the tongue", ar: "تحت اللسان" },
  { code: "gtt", group: "form", en: "drops", ar: "نقط" },
  { code: "tab", group: "form", en: "tablet", ar: "قرص" },
  { code: "cap", group: "form", en: "capsule", ar: "كبسولة" },
  { code: "susp", group: "form", en: "suspension", ar: "معلّق" },
  { code: "ung", group: "form", en: "ointment", ar: "مرهم" },
  { code: "×7d", group: "duration", en: "for 7 days", ar: "لمدة ٧ أيام" },
  { code: "1×3", group: "frequency", en: "one tablet, three times a day", ar: "قرص واحد، ٣ مرات في اليوم" },
  { code: "ق.ا", group: "timing", en: "before food (قبل الأكل)", ar: "قبل الأكل" },
  { code: "ب.ا", group: "timing", en: "after food (بعد الأكل)", ar: "بعد الأكل" },
  { code: "ع.ل", group: "frequency", en: "when needed (عند اللزوم)", ar: "عند اللزوم" },
  { code: "حباية", group: "form", en: "tablet, as patients say it (حباية)", ar: "قرص" },
];

export const GROUP_TITLE: Record<NotationGroup, { en: string; ar: string }> = {
  frequency: { en: "How often", ar: "عدد المرات" },
  route: { en: "Route", ar: "طريقة الاستخدام" },
  timing: { en: "Around food and sleep", ar: "مع الأكل والنوم" },
  form: { en: "The form it comes in", ar: "شكل الدوا" },
  duration: { en: "For how long", ar: "المدة" },
};

/** The teaching blocks, in the order a student reads a prescription line. */
const PART_TITLE: Record<string, { en: string; ar: string }> = {
  generic: { en: "Generic name", ar: "الاسم العلمي" },
  brand: { en: "Brand name", ar: "الاسم التجاري" },
  dose: { en: "Dose and unit", ar: "الجرعة والوحدة" },
  frequency: { en: "How often", ar: "عدد المرات" },
  route: { en: "Route", ar: "طريقة الاستخدام" },
  duration: { en: "How long", ar: "المدة" },
  warnings: { en: "Warnings", ar: "التحذيرات" },
  interactions: { en: "Interactions worth knowing", ar: "التداخلات المهمة" },
};

export const PART_ORDER = Object.keys(PART_TITLE);

export function partTitle(key: string, language: SkillLanguage) {
  const entry = PART_TITLE[key];
  return entry ? entry[language] : key;
}

export type LessonPart = {
  key: string;
  title: string;
  what: string;
  example: string;
  quote?: string;
};

export type LessonComponent = {
  key: string;
  label: string;
  expected: string;
  quote?: string;
};

export type LessonLine = {
  text: string;
  drug: string;
  components: LessonComponent[];
  quote?: string;
};

export type LessonCheck = {
  id: string;
  prompt: string;
  expected: string;
  quote?: string;
};

export type PrescriptionLesson = {
  parts: LessonPart[];
  line: LessonLine | null;
  checks: LessonCheck[];
  notCovered: string[];
  model?: string;
};

/** Letters and digits only, so a quote survives punctuation and line breaks. */
function plain(text: string): string {
  return normalise(String(text ?? "")).replace(/[^\p{L}\p{N}]/gu, "");
}

/**
 * Whether the material really says this. A quote shorter than a dozen letters
 * proves nothing ("dose"), so it is refused rather than accepted as support.
 */
export function appearsIn(material: string, quote: string | undefined): boolean {
  const needle = plain(quote ?? "");
  if (needle.length < 12) return false;
  return plain(material).includes(needle);
}

function parseJson<T>(text: string): T | null {
  const cleaned = String(text ?? "").trim().replace(/^```(?:json)?/i, "").replace(/```$/, "").trim();
  const start = cleaned.indexOf("{");
  const end = cleaned.lastIndexOf("}");
  if (start < 0 || end <= start) return null;
  try {
    return JSON.parse(cleaned.slice(start, end + 1)) as T;
  } catch {
    return null;
  }
}

/** Which codes from the table the student's own material actually uses. */
export function notationFor(material: string) {
  const haystack = ` ${normalise(material)} `;
  const words = new Set(haystack.split(/[^\p{L}\p{N}.×]+/u).filter(Boolean));
  return NOTATION.map((entry) => {
    const code = normalise(entry.code);
    const latin = /^[a-z0-9.×]+$/.test(code);
    const inMaterial = latin
      ? words.has(code) || haystack.includes(` ${code} `) || haystack.includes(`${code}.`)
      : haystack.includes(code);
    return { ...entry, inMaterial };
  });
}

type RawLesson = {
  parts?: { key?: string; what?: string; example?: string; quote?: string }[];
  line?: { text?: string; drug?: string; quote?: string; components?: { key?: string; label?: string; expected?: string; quote?: string }[] };
  checks?: { prompt?: string; expected?: string; quote?: string }[];
  notCovered?: string[];
};

const LESSON_PROMPT_VERSION = "prescription-lesson-v4";

export function lessonCacheVersion() {
  return LESSON_PROMPT_VERSION;
}

/**
 * One lesson, built from one piece of the student's material.
 *
 * One call returns the whole lesson - the blocks, the example line and the
 * questions - because a student's free AI allowance is spent per request, and
 * three calls for one lesson is three times the cost of a lecture upload.
 */
export async function generatePrescriptionLesson(material: string, language: SkillLanguage) {
  const inArabic = language === "ar";
  const instruction = `Build one lesson that teaches a student to read a drug and a prescription, from the material below.

Return JSON only:
{
  "parts": [{"key": "generic|brand|dose|frequency|route|duration|warnings|interactions", "what": "one or two sentences on what this part is and why it matters", "example": "the example as it appears in this material, or empty when the material gives none", "quote": "the sentence from the material, copied word for word, that supports the example"}],
  "line": {"text": "one prescription line written from a drug this material names", "drug": "the drug's name exactly as the material writes it", "quote": "the sentence from the material that names this drug", "components": [{"key": "drug|dose|frequency|route|duration", "label": "what this piece is, in the student's language", "expected": "what it means in plain words", "quote": "the material sentence this comes from, or empty"}]},
  "checks": [{"prompt": "one question that asks the student what they would check or notice about this line", "expected": "the answer the material supports", "quote": "the material sentence it rests on"}],
  "notCovered": ["one short line for each thing a prescription usually says that this material does not cover, such as the warnings or the interactions"]
}

Rules, all mandatory:
- Every "quote" is copied from the material character for character. Never paraphrase inside a quote, never write a quote you cannot point to in the material.
- Never invent a dose, a unit, a frequency, a duration, a warning, a contraindication or an interaction. If the material does not say it, leave the field empty and put the gap in "notCovered".
- Only include a part whose example the material really supports. A part with no support in the material is left out and named in "notCovered".
- The prescription line reads the way a prescription reads: the drug with its strength and form, then every direction the material states for it - how many, how often, by which route, and for how long - so that reading it correctly means naming each piece. A line that carries only the drug and the dose teaches almost nothing.
- "components" carries one entry per piece the line actually shows, at least three of them, and each "expected" says in plain words what that piece means.
- The prescription line is a teaching line built from a drug this material names. Use only the drug, the dose and the directions the material states.
- "checks" is at most two questions, and each one must be answerable from the material.
- Write every sentence in ${inArabic ? "Arabic" : "English"}, keeping drug names and medical terms in Latin script exactly as the material writes them.
- Write for a student reading a prescription for the first time: short sentences, no filler, no jokes, no emoji.`;

  const result = await callGemini({
    surface: "question-generation",
    json: true,
    maxOutputTokens: 2600,
    instruction,
    material,
  });

  const raw = parseJson<RawLesson>(result.text);
  // A line that names the drug and nothing else gives the student nothing to
  // read, so one repair pass asks for the directions. The better of the two
  // answers is the one kept.
  if (lineLooksComplete(raw?.line?.text) && lineComponents(raw) >= 3) return { raw, model: result.model };
  try {
    const repair = await callGemini({
      surface: "question-generation",
      json: true,
      maxOutputTokens: 2600,
      instruction: `${instruction}\n\nYour previous answer was rejected: its prescription line did not carry the directions. Rewrite the line so it shows the drug with its strength and form, then how many, how often, by which route and for how long, exactly as the material states them, with one component for each piece.`,
      material,
    });
    const repaired = parseJson<RawLesson>(repair.text);
    if (lineComponents(repaired) > lineComponents(raw)) return { raw: repaired, model: repair.model };
  } catch {
    /* the first answer stands: a failed repair is not a failed lesson */
  }
  return { raw, model: result.model };
}

/**
 * Whether the line reads like a prescription: a dose, and at least two of the
 * directions a prescription gives. A line that says only the drug and the dose
 * leaves the student nothing to work out, which is what the exercise is for.
 */
function lineLooksComplete(text: string | undefined): boolean {
  const value = String(text ?? "");
  const hasDose = /\d+(?:\.\d+)?\s*(?:mg|mcg|g|ml|iu|units?|%)\b/i.test(value);
  const hasFrequency = /\b(?:qd|od|bid|bd|tid|tds|qid|qds|q\d+h|prn|stat|once|twice|three times|four times|daily)\b|×\s*\d|\d\s*×\s*\d/i.test(value);
  const hasRouteOrForm = /\b(?:po|p\.o\.|oral(?:ly)?|by mouth|iv|im|sc|s\.c\.|pr|sl|cap|caps|tab|tabs|susp|gtt|ung|after food|before food)\b|بعد الأكل|قبل الأكل/i.test(value);
  const hasDuration = /\bfor\s+\d+\s*(?:day|days|week|weeks|month|months)\b|\b\d+\s*(?:day|days|week|weeks|month|months)\b|×\s*\d+\s*d\b|لمدة/i.test(value);
  return hasDose && [hasFrequency, hasRouteOrForm, hasDuration].filter(Boolean).length >= 2;
}

function lineComponents(raw: RawLesson | null): number {
  const components = raw?.line?.components;
  if (!Array.isArray(components)) return 0;
  return components.filter((component) => String(component?.label ?? "").trim() && String(component?.expected ?? "").trim()).length;
}

/** The sentence in the material that names this drug, so the line can quote it. */
function sentenceWith(material: string, drug: string): string | undefined {
  const sentences = String(material ?? "").split(/(?<=[.!?؟])\s+|\n+/);
  // Not appearsIn(): a drug name is often shorter than the dozen letters that
  // helper demands before it accepts a quote as support.
  const hit = sentences.find((sentence) => sentence.toLowerCase().includes(drug.toLowerCase()));
  return hit ? hit.trim().slice(0, 300) : undefined;
}

/**
 * Whether the material names this drug. A drug name is often shorter than the
 * dozen letters `appearsIn` demands before it accepts a quote as support, so
 * the line's own drug is checked on its own rule: four letters, and present.
 */
function namesDrug(material: string, drug: string): boolean {
  const needle = plain(drug);
  return needle.length >= 4 && plain(material).includes(needle);
}

/**
 * A prescription line built from the student's own material, for when the model
 * does not supply one.
 *
 * It only writes what the material states: the drug's name, the dose written
 * next to it, and a direction only when the material carries that word in the
 * same sentence. Anything a prescription usually says that this material does
 * not is named in `notCovered` instead of being filled in, so the exercise can
 * never teach a schedule her lecture does not contain.
 */
export function builtLine(material: string, language: SkillLanguage): LessonLine | null {
  const match = String(material ?? "").match(/([A-Z][A-Za-z][A-Za-z-]{3,})\s*(?:\([^)]{0,40}\)\s*)?(\d+(?:\.\d+)?)\s*(mg|mcg|g|ml|IU|units?)\b/);
  if (!match) return null;
  const drug = match[1];
  const dose = `${match[2]} ${match[3]}`;
  const sentence = sentenceWith(material, drug);
  const around = sentence ?? "";
  const ar = language === "ar";
  const components: LessonComponent[] = [
    { key: "drug", label: ar ? "الدوا" : "Drug", expected: drug, quote: sentence },
    { key: "dose", label: ar ? "الجرعة" : "Dose", expected: dose, quote: sentence },
  ];
  const route = /\b(PO|p\.o\.|oral(?:ly)?|by mouth|IV|IM|SC|topical|rectal)\b/i.exec(around);
  const oralForm = /\b(cap|caps|capsule|capsules|tab|tabs|tablet|tablets|susp|suspension|syrup|gtt|drops)\b/i.exec(around);
  if (route) {
    const routeWord = route[1].toUpperCase() === "PO" || /p\.o\.|oral|mouth/i.test(route[1]) ? (ar ? "عن طريق الفم" : "by mouth") : route[1].toUpperCase();
    components.push({ key: "route", label: ar ? "طريقة الاستخدام" : "Route", expected: routeWord, quote: sentence });
  } else if (oralForm) {
    // A capsule or a tablet is taken by mouth: that is what the form means, and
    // the form is written in the material. No other route is ever assumed.
    components.push({ key: "route", label: ar ? "طريقة الاستخدام" : "Route", expected: ar ? "عن طريق الفم" : "by mouth", quote: sentence });
  }

  // How often, however the prescription writes it: a Latin abbreviation, "3
  // times daily", the 1x3 shorthand, or the Arabic word for times.
  const frequency = /\b(QD|OD|BD|BID|TDS|TID|QID|QDS|PRN|Q\d+H|once daily|once a day|twice daily|twice a day|three times a day|four times a day|\d+\s*times?\s*(?:a\s*day|daily|per\s*day)|×\s*\d+)\b/i.exec(around);
  const arabicFrequency = /([\u0660-\u0669\d]+)\s*مرات?/.exec(around);
  if (frequency || arabicFrequency) {
    const table: Record<string, { en: string; ar: string }> = {
      qd: { en: "once a day", ar: "مرة واحدة يوميًا" },
      od: { en: "once a day", ar: "مرة واحدة يوميًا" },
      bd: { en: "twice a day", ar: "مرتين يوميًا" },
      bid: { en: "twice a day", ar: "مرتين يوميًا" },
      tds: { en: "three times a day", ar: "٣ مرات يوميًا" },
      tid: { en: "three times a day", ar: "٣ مرات يوميًا" },
      qid: { en: "four times a day", ar: "٤ مرات يوميًا" },
      qds: { en: "four times a day", ar: "٤ مرات يوميًا" },
      prn: { en: "when needed", ar: "عند اللزوم" },
    };
    const spoken: Record<string, { en: string; ar: string }> = {
      "once daily": { en: "once a day", ar: "مرة واحدة يوميًا" },
      "once a day": { en: "once a day", ar: "مرة واحدة يوميًا" },
      "twice a day": { en: "twice a day", ar: "مرتين يوميًا" },
      "twice daily": { en: "twice a day", ar: "مرتين يوميًا" },
      "three times a day": { en: "three times a day", ar: "٣ مرات يوميًا" },
      "four times a day": { en: "four times a day", ar: "٤ مرات يوميًا" },
    };
    const counted: Record<number, { en: string; ar: string }> = {
      1: { en: "once a day", ar: "مرة واحدة يوميًا" },
      2: { en: "twice a day", ar: "مرتين يوميًا" },
      3: { en: "three times a day", ar: "٣ مرات يوميًا" },
      4: { en: "four times a day", ar: "٤ مرات يوميًا" },
    };
    const digits = arabicFrequency
      ? arabicFrequency[1].replace(/[\u0660-\u0669]/g, (digit) => String("٠١٢٣٤٥٦٧٨٩".indexOf(digit)))
      : (/(\d+)\s*times?/i.exec(frequency?.[0] ?? "") ?? /×\s*(\d+)/.exec(frequency?.[0] ?? ""))?.[1];
    const count = Number(digits ?? 0);
    const word = (frequency?.[1] ?? "").toLowerCase();
    const everyHours = /^q(\d+)h$/.exec(word);
    const expected = table[word]?.[language]
      || spoken[word]?.[language]
      || counted[count]?.[language]
      || (everyHours ? (ar ? `كل ${everyHours[1]} ساعات` : `every ${everyHours[1]} hours`) : "")
      || frequency?.[1]
      || arabicFrequency?.[0]
      || "";
    if (expected) components.push({ key: "frequency", label: ar ? "عدد المرات" : "How often", expected, quote: sentence });
  }

  // Before or after food, when the prescription says so.
  const timing = /(بعد الأكل|قبل الأكل|after food|before food|with food)/i.exec(around);
  if (timing) {
    const phrase = timing[1].toLowerCase();
    const timingWord = /بعد|after/.test(phrase)
      ? (ar ? "بعد الأكل" : "after food")
      : /قبل|before/.test(phrase)
        ? (ar ? "قبل الأكل" : "before food")
        : (ar ? "مع الأكل" : "with food");
    components.push({ key: "timing", label: ar ? "قبل الأكل ولا بعده" : "Around food", expected: timingWord, quote: sentence });
  }

  // For how long, in either language, or in the x7d shorthand.
  const numbered = /\b(\d{1,2})\s*(day|days|week|weeks|month|months)\b/i.exec(around)
    ?? /لمدة\s*([\u0660-\u0669\d]+)\s*(أيام|يوم|أسابيع|أسبوع|شهور|شهر)/.exec(around)
    ?? /×\s*(\d{1,2})\s*d\b/i.exec(around);
  // "لمدة شهر" gives the unit and leaves the count at one.
  const bare = numbered ? null : /لمدة\s*(يوم|أسبوع|شهر)/.exec(around);
  if (numbered || bare) {
    const count = String(numbered?.[1] ?? "1").replace(/[\u0660-\u0669]/g, (digit) => String("٠١٢٣٤٥٦٧٨٩".indexOf(digit)));
    const unit = String(numbered?.[2] ?? bare?.[1] ?? "day").toLowerCase();
    const unitWord = ar
      ? (/يوم|day/.test(unit) ? "أيام" : /أسبوع|week/.test(unit) ? "أسابيع" : "شهور")
      : (/day/.test(unit) ? "days" : /week/.test(unit) ? "weeks" : "months");
    components.push({
      key: "duration",
      label: ar ? "المدة" : "How long",
      expected: `${count} ${unitWord}`,
      quote: sentence,
    });
  }
  // The line reads like a prescription, and every piece of it is one the
  // material states. Nothing is added to make the line look complete.
  const pieces = components
    .filter((component) => component.key !== "drug" && component.key !== "dose")
    .map((component) => component.expected);
  const text = pieces.length
    ? `${drug} ${dose} — ${pieces.join(ar ? "، " : ", ")}`
    : `${drug} ${dose}`;
  return { text: text.slice(0, 300), drug, components, quote: sentence };
}

/**
 * The lesson as it is shown: quotes checked against the material, unsupported
 * blocks dropped and named, and the parts in reading order.
 */
export function readLesson(raw: RawLesson | null, material: string, language: SkillLanguage): PrescriptionLesson {
  const notCovered = new Set<string>();
  for (const line of raw?.notCovered ?? []) {
    const text = String(line ?? "").trim();
    if (text) notCovered.add(text);
  }

  const parts: LessonPart[] = [];
  const seen = new Set<string>();
  // A block the model offered twice - once with a quote and once without - is
  // not a gap in the material: the block is there. Only a key that never
  // arrived with a usable quote is named as not covered.
  const rejected = new Set<string>();
  for (const entry of raw?.parts ?? []) {
    const key = String(entry?.key ?? "").trim();
    if (!key || seen.has(key) || !PART_TITLE[key]) continue;
    const what = String(entry?.what ?? "").trim();
    const example = String(entry?.example ?? "").trim();
    const quote = String(entry?.quote ?? "").trim();
    if (!what) continue;
    if (!quote || !appearsIn(material, quote)) {
      // A quote that is not in the material is the one thing that cannot be
      // shown: it would teach a student a fact their own lecture does not carry.
      rejected.add(key);
      continue;
    }
    seen.add(key);
    parts.push({ key, title: partTitle(key, language), what, example, quote });
  }
  for (const key of rejected) if (!seen.has(key)) notCovered.add(partTitle(key, language));
  parts.sort((a, b) => PART_ORDER.indexOf(a.key) - PART_ORDER.indexOf(b.key));
  // The model sometimes lists a block in "notCovered" and supplies it as a part
  // in the same answer. A block that is on the page is not missing from the
  // material, so its own title is dropped from the gap list.
  const acceptedTitles = parts.map((part) => plain(part.title));
  for (const entry of [...notCovered]) {
    const value = plain(entry);
    if (!value) continue;
    const contradicts = acceptedTitles.some((title) => title && (value === title || (value.includes(title) && value.length <= title.length + 8)));
    if (contradicts) notCovered.delete(entry);
  }

  let line: LessonLine | null = null;
  const rawLine = raw?.line;
  if (rawLine && String(rawLine.text ?? "").trim()) {
    const text = String(rawLine.text).trim().slice(0, 300);
    const drug = String(rawLine.drug ?? "").trim().slice(0, 120);
    const components = (rawLine.components ?? [])
      .map((component) => ({
        key: String(component?.key ?? "").trim(),
        label: String(component?.label ?? "").trim(),
        expected: String(component?.expected ?? "").trim(),
        quote: String(component?.quote ?? "").trim() || undefined,
      }))
      .filter((component) => component.label && component.expected)
      .slice(0, 8);
    const quote = String(rawLine.quote ?? "").trim();
    // The line itself is a teaching line, but the drug it is built on has to be
    // in the material, or the exercise is about a drug the student never read.
    if (drug && namesDrug(material, drug) && components.length >= 2) {
      line = { text, drug, components, quote: quote && appearsIn(material, quote) ? quote : undefined };
    } else if (drug) {
      notCovered.add(language === "ar" ? "سطر روشتة كامل مبني على دوا من مادتك" : "a full prescription line built on a drug from your material");
    }
  }

  // No line from the model is the one case the exercise cannot be left empty:
  // the page promises a line to read, so the material supplies one instead.
  if (!line) {
    const built = builtLine(material, language);
    if (built) {
      line = built;
      // The line exists now, so the note that said it could not be built is no
      // longer true. It arrives from the model in either language.
      notCovered.delete("a full prescription line built on a drug from your material");
      notCovered.delete("سطر روشتة كامل مبني على دوا من مادتك");
      const have = new Set(built.components.map((component) => component.key));
      for (const key of ["frequency", "route", "duration"]) {
        if (!have.has(key)) notCovered.add(partTitle(key, language));
      }
    } else {
      notCovered.add(language === "ar" ? "سطر روشتة كامل مبني على دوا من مادتك" : "a full prescription line built on a drug from your material");
    }
  }

  const checks: LessonCheck[] = (raw?.checks ?? [])
    .map((check, index) => {
      const prompt = String(check?.prompt ?? "").trim();
      const expected = String(check?.expected ?? "").trim();
      const quote = String(check?.quote ?? "").trim();
      if (!prompt || !expected) return null;
      if (quote && !appearsIn(material, quote)) return null;
      return { id: `check-${index + 1}`, prompt, expected, quote: quote || undefined };
    })
    .filter((check): check is NonNullable<typeof check> => Boolean(check))
    .slice(0, 2);

  return { parts, line, checks, notCovered: [...notCovered] };
}

export type GradeVerdict = "correct" | "partial" | "incorrect";

export type GradeResult = {
  verdict: GradeVerdict;
  score: number;
  got: { label: string; note: string }[];
  missed: { label: string; note: string }[];
  feedback: string;
  notCovered: string[];
  engine: "model" | "coverage";
  model?: string;
};

type RawGrade = {
  verdict?: string;
  score?: number;
  got?: { label?: string; note?: string }[];
  missed?: { label?: string; note?: string }[];
  feedback?: string;
  notCovered?: string[];
};

const STOP = new Set([
  "the", "and", "for", "with", "that", "this", "from", "are", "was", "were", "has", "have", "had", "its",
  "which", "what", "when", "where", "who", "why", "how", "not", "but", "you", "your", "can", "could", "would",
  "should", "does", "did", "than", "then", "them", "they", "there", "their", "into", "also", "such", "most",
  "more", "less", "used", "use", "using", "one", "two", "three", "may", "must", "will", "about", "because",
  "other", "some", "any", "all", "both", "each", "same", "only", "very", "just",
  "من", "في", "على", "عن", "الى", "إلى", "التي", "الذي", "هو", "هي", "هذا", "هذه", "ذلك", "تلك", "كان",
  "مع", "او", "أو", "ثم", "لكن", "حتى", "كل", "بعض", "اي", "أي", "ما", "لا", "لم", "لن", "قد", "بعد", "قبل",
  "بين", "عند", "لان", "لأن", "كما", "هنا", "هناك", "نعم", "ان", "أن", "إن", "و", "ف", "ب", "ل", "هو",
]);

function tokens(text: string): string[] {
  return normalise(text)
    .split(/[^\p{L}\p{N}]+/u)
    .map((word) => (word.length > 4 && word.startsWith("ال") ? word.slice(2) : word))
    .filter((word) => word.length >= 3 && !STOP.has(word));
}

/** Does the student's sentence carry this expected phrase? Prefix match, because both languages inflect. */
function covers(answer: string, expected: string): boolean {
  const answerWords = tokens(answer);
  const expectedWords = tokens(expected);
  if (expectedWords.length === 0) return false;
  const hits = expectedWords.filter((word) =>
    answerWords.some((candidate) => candidate === word || (word.length >= 5 && candidate.startsWith(word.slice(0, 4)))),
  ).length;
  return hits / expectedWords.length >= 0.6;
}

/**
 * The marker that needs no model at all.
 *
 * It cannot tell a good paraphrase from a lucky one, so it is only the fallback;
 * but it is the reason the exercise still works when every free model is out.
 */
export function coverageGrade(input: {
  components: { label: string; expected: string }[];
  answer: string;
  language: SkillLanguage;
}): GradeResult {
  const got: { label: string; note: string }[] = [];
  const missed: { label: string; note: string }[] = [];
  for (const component of input.components) {
    if (covers(input.answer, component.expected)) got.push({ label: component.label, note: component.expected });
    else missed.push({ label: component.label, note: component.expected });
  }
  const total = Math.max(1, input.components.length);
  const score = Math.round((got.length / total) * 100);
  const verdict: GradeVerdict = score >= 85 ? "correct" : score >= 40 ? "partial" : "incorrect";
  const ar = input.language === "ar";
  const feedback = ar
    ? got.length === 0
      ? "مفيش جزء من السطر اتقرا صح. اقرا السطر تاني جزء جزء، وابدأ باسم الدوا والجرعة."
      : missed.length === 0
        ? "قراءة كاملة: كل أجزاء السطر اتقالت صح."
        : `ناقص ${missed.length} من ${total}. الأجزاء اللي فاتتك مكتوبة تحت.`
    : got.length === 0
      ? "None of the line was read correctly. Take it a piece at a time, starting with the drug and the dose."
      : missed.length === 0
        ? "A complete reading: every piece of the line is there."
        : `${missed.length} of ${total} pieces are missing. They are listed below.`;
  return { verdict, score, got, missed, feedback, notCovered: [], engine: "coverage" };
}

/** Marking one reading, against the material and the line it came from. */
export async function gradeReading(input: {
  material: string;
  line: string;
  components: { label: string; expected: string }[];
  answer: string;
  language: SkillLanguage;
}): Promise<GradeResult> {
  const inArabic = input.language === "ar";
  const componentList = input.components
    .map((component) => `- ${component.label}: ${component.expected}`)
    .join("\n");
  const instruction = `Mark one student's reading of a prescription line.

The line: ${input.line}

What the line means, piece by piece:
${componentList}

The student wrote: ${input.answer}

Return JSON only:
{"verdict": "correct|partial|incorrect", "score": 0-100, "got": [{"label": "the piece they read correctly", "note": "one short line on what they got"}], "missed": [{"label": "the piece they missed or got wrong", "note": "what it should have been, in one short line"}], "feedback": "two or three sentences to the student", "notCovered": ["anything they asked about that the material does not answer"]}

Rules:
- Mark only against the pieces listed above and the material. Do not add a dose, a warning or an interaction of your own; if the student asks about something the material does not cover, put it in "notCovered" instead of answering it.
- Every piece belongs in exactly one of "got" or "missed".
- The score is the share of the pieces read correctly, out of 100.
- "feedback" is written to the student in ${inArabic ? "Arabic" : "English"}: say what they read correctly first, then the one thing to look at next. No praise padding, no emoji.`;

  const result = await callGemini({
    surface: "wrong-answer-explanation",
    json: true,
    maxOutputTokens: 900,
    instruction,
    material: sampleMaterial(input.material, 6000),
  });
  const raw = parseJson<RawGrade>(result.text);
  if (!raw) return { ...coverageGrade(input), model: result.model };

  const got = (raw.got ?? [])
    .map((item) => ({ label: String(item?.label ?? "").trim(), note: String(item?.note ?? "").trim() }))
    .filter((item) => item.label);
  const missed = (raw.missed ?? [])
    .map((item) => ({ label: String(item?.label ?? "").trim(), note: String(item?.note ?? "").trim() }))
    .filter((item) => item.label);
  if (got.length + missed.length === 0) return { ...coverageGrade(input), model: result.model };

  const verdict: GradeVerdict = raw.verdict === "correct" || raw.verdict === "partial" || raw.verdict === "incorrect"
    ? raw.verdict
    : missed.length === 0 ? "correct" : got.length === 0 ? "incorrect" : "partial";
  const total = got.length + missed.length;
  const score = Number.isFinite(Number(raw.score))
    ? Math.max(0, Math.min(100, Math.round(Number(raw.score))))
    : Math.round((got.length / Math.max(1, total)) * 100);

  return {
    verdict,
    score,
    got,
    missed,
    feedback: String(raw.feedback ?? "").trim(),
    notCovered: (raw.notCovered ?? []).map((line) => String(line ?? "").trim()).filter(Boolean),
    engine: "model",
    model: result.model,
  };
}
