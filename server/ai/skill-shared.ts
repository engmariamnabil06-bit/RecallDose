/**
 * Shared pieces for the practical skills in «نمّي مهاراتك».
 *
 * Reading a prescription was the first skill and it keeps its own module; the
 * ECG strip and the lab report are the next two, and they need the same three
 * things: a way to tell whether a sentence really is in the student's material,
 * a way to parse a model's JSON answer, and a marker that needs no model at all
 * when the exercise is a fixed one with a known answer.
 */
export type SkillLanguage = "ar" | "en";

/** Letters and digits only, so a quote survives punctuation and line breaks. */
export function plain(text: string): string {
  return normalise(String(text ?? "")).replace(/[^\p{L}\p{N}]/gu, "");
}

export function normalise(text: string): string {
  return String(text ?? "")
    .toLowerCase()
    .replace(/[\u064B-\u0652\u0670\u0640]/g, "")
    .replace(/[أإآٱ]/g, "ا")
    .replace(/ى/g, "ي")
    .replace(/ة/g, "ه")
    .replace(/[\u200e\u200f\u202a-\u202e]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Whether the material really says this. A quote shorter than a dozen letters
 * proves nothing ("dose", "rate"), so it is refused rather than accepted as
 * support.
 */
export function appearsIn(material: string, quote: string | undefined): boolean {
  const needle = plain(quote ?? "");
  if (needle.length < 12) return false;
  return plain(material).includes(needle);
}

export function parseJson<T>(text: string): T | null {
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

/** Western digits, including the Arabic-Indic ones an Arabic answer is typed in. */
export function digitsOf(text: string): number | null {
  const western = String(text ?? "").replace(/[\u0660-\u0669]/g, (digit) => String("٠١٢٣٤٥٦٧٨٩".indexOf(digit)));
  const match = western.replace(/,/g, "").match(/-?\d+(?:\.\d+)?/);
  if (!match) return null;
  const value = Number(match[0]);
  return Number.isFinite(value) ? value : null;
}

/**
 * The marker for a fixed exercise: the answer is known before the student
 * writes, so nothing here is a model's opinion. Each item is marked on its own
 * and the score is the share that came out right.
 */
export type ItemKind = "number" | "choice" | "text" | "multi";

export type ExerciseItem = {
  key: string;
  kind: ItemKind;
  label: { en: string; ar: string };
  expected: { en: string; ar: string };
  /** number items: the value and how far off an answer may be */
  value?: number;
  tolerance?: number;
  /** choice items: the options and which one is right */
  options?: { id: string; en: string; ar: string }[];
  answer?: string;
  /** text items: phrases that count as having said it */
  accept: string[];
  why: { en: string; ar: string };
  source: string;
};

export type ItemMark = {
  key: string;
  label: string;
  correct: boolean;
  given: string;
  expected: string;
  why: string;
  source: string;
};

export function markItem(item: ExerciseItem, answer: string, language: SkillLanguage): ItemMark {
  const given = String(answer ?? "").trim().slice(0, 400);
  let correct = false;
  if (item.kind === "number") {
    const value = digitsOf(given);
    const tolerance = item.tolerance ?? 0;
    correct = value !== null && item.value !== undefined && Math.abs(value - item.value) <= tolerance;
  } else if (item.kind === "choice") {
    correct = Boolean(item.answer) && given === item.answer;
  } else if (item.kind === "multi") {
    // Every row that is out of range, and no row that is not: a set comparison,
    // so ticking one extra value is not a near miss.
    const want = new Set(String(item.answer ?? "").split(",").map((part) => part.trim()).filter(Boolean));
    const got = new Set(given.split(",").map((part) => part.trim()).filter(Boolean));
    correct = want.size > 0 && want.size === got.size && [...want].every((id) => got.has(id));
  } else {
    const haystack = normalise(given);
    correct = item.accept.some((phrase) => {
      const needle = normalise(phrase);
      return needle.length > 2 && haystack.includes(needle);
    });
  }
  return {
    key: item.key,
    label: item.label[language],
    correct,
    given,
    expected: item.expected[language],
    why: item.why[language],
    source: item.source,
  };
}

export function scoreMarks(marks: ItemMark[]) {
  const total = Math.max(1, marks.length);
  const right = marks.filter((mark) => mark.correct).length;
  const score = Math.round((right / total) * 100);
  const verdict: "correct" | "partial" | "incorrect" = score >= 85 ? "correct" : score >= 40 ? "partial" : "incorrect";
  return { score, verdict, right, total };
}

export function verdictFeedback(score: number, right: number, total: number, language: SkillLanguage): string {
  const ar = language === "ar";
  if (right === total) {
    return ar
      ? "قراءة كاملة: كل حاجة في الرسم اتقرت صح."
      : "A complete reading: every part of the strip was read correctly.";
  }
  if (right === 0) {
    return ar
      ? "ولا جزء طلع صح. ابدأ بالسرعة: عدّ الموجات في ٦ ثواني واضرب في ١٠، وبعدها شوف الإيقاع منتظم ولا لأ."
      : "Nothing came out right yet. Start with the rate: count the beats in six seconds and multiply by ten, then look at whether the rhythm is regular.";
  }
  return ar
    ? `${right} من ${total} صح. تحت مكتوب كل جزء غلط، وليه الإجابة الصح هي اللي فوق.`
    : `${right} of ${total} are right. Every part that is off is written below, with why the answer above is the right one.`;
}
