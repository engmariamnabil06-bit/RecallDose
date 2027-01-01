/**
 * Text handling for practical stations.
 *
 * The same rules the oral exam learned the hard way: a medical student answers
 * in Arabic while the lecture is in English, says "بروبرانولول" for propranolol,
 * and writes with diacritics that a PDF splits from the letters. Comparing raw
 * strings marks a right answer wrong, so every comparison here goes through the
 * normalised form, and words are compared on their stems rather than whole.
 */

const STOPWORDS = new Set([
  "the", "and", "for", "with", "that", "this", "from", "are", "was", "were", "has", "have", "had", "its", "it's",
  "which", "what", "when", "where", "who", "why", "how", "not", "but", "you", "your", "can", "could", "would",
  "should", "does", "did", "than", "then", "them", "they", "there", "their", "into", "also", "such", "most",
  "more", "less", "used", "use", "using", "one", "two", "three", "may", "must", "will", "about",
  "because", "other", "some", "any", "all", "both", "each", "same", "only", "very", "just", "answer", "option",
  "question", "correct", "following", "best", "step", "steps", "first", "next", "then",
  "من", "في", "على", "عن", "الى", "إلى", "التي", "الذي", "هو", "هي", "هذا", "هذه", "ذلك", "تلك", "كان", "كانت",
  "مع", "او", "أو", "ثم", "لكن", "حتى", "كل", "بعض", "اي", "أي", "ما", "لا", "لم", "لن", "قد", "بعد", "قبل",
  "بين", "عند", "لان", "لأن", "كما", "هنا", "هناك", "نعم", "ان", "أن", "إن", "و", "ف", "ب", "ل",
]);

const FILLERS = new Set([
  "امم", "اممم", "ايه", "يعني", "طيب", "مم", "اها", "كده", "بص", "بصي", "خلاص",
  "uh", "um", "erm", "hmm", "kinda", "sorta", "well", "okay", "yeah",
]);

/** Arabic-aware normalisation: strip diacritics, unify alef/ya/ta-marbuta, drop punctuation. */
export function normalise(text: string): string {
  return String(text ?? "")
    .toLowerCase()
    .replace(/[\u064B-\u0652\u0670\u0640]/g, "")
    .replace(/[أإآٱ]/g, "ا")
    .replace(/ى/g, "ي")
    .replace(/ة/g, "ه")
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

const ARABIC_TO_LATIN: Record<string, string> = {
  "ا": "a", "أ": "a", "إ": "a", "آ": "a", "ب": "b", "ت": "t", "ث": "t", "ج": "j", "ح": "h",
  "خ": "k", "د": "d", "ذ": "d", "ر": "r", "ز": "z", "س": "s", "ش": "x", "ص": "s", "ض": "d",
  "ط": "t", "ظ": "d", "ع": "a", "غ": "g", "ف": "f", "ق": "k", "ك": "k", "ل": "l", "م": "m",
  "ن": "n", "ه": "h", "و": "w", "ي": "y", "ى": "y", "ة": "h", "ء": "",
};

/**
 * Consonant skeleton of a word, with Arabic letters mapped to their usual Latin
 * equivalents, so a transliterated drug or muscle name meets its English
 * spelling halfway.
 */
function skeleton(word: string): string {
  let latin = "";
  for (const char of word) latin += ARABIC_TO_LATIN[char] ?? char;
  return latin
    .replace(/[pb]/g, "b")
    .replace(/[dt]/g, "t")
    .replace(/[kgq]/g, "k")
    .replace(/[sz]/g, "s")
    .replace(/[^a-z]/g, "")
    .replace(/[aeiouwy]/g, "");
}

/** Content words of a text: no stopwords, no fillers, no leading "ال". */
export function words(text: string): string[] {
  return normalise(text)
    .split(" ")
    .map((word) => (word.length > 4 && word.startsWith("ال") ? word.slice(2) : word))
    .filter((word) => word.length >= 3 && !STOPWORDS.has(word) && !FILLERS.has(word));
}

/** Arabic and English both inflect, so compare word beginnings rather than whole words. */
export function sameStem(a: string, b: string): boolean {
  if (a === b) return true;
  const shortest = Math.min(a.length, b.length);
  if (shortest < 4) return false;
  const stem = shortest >= 6 ? 5 : 4;
  if (a.slice(0, stem) === b.slice(0, stem)) return true;
  const sa = skeleton(a);
  const sb = skeleton(b);
  if (sa.length < 4 || sb.length < 4) return false;
  return sa === sb || (sa.length >= 5 && sb.length >= 5 && (sa.startsWith(sb.slice(0, 5)) || sb.startsWith(sa.slice(0, 5))));
}

export function coverage(keys: string[], spoken: string[]): { hit: number; matched: string[] } {
  const matched: string[] = [];
  let hit = 0;
  for (const key of keys) {
    if (spoken.some((word) => sameStem(word, key))) { hit += 1; matched.push(key); }
  }
  return { hit, matched };
}

/** Sentences of a document, on terminal punctuation and blank lines. */
export function splitSentences(text: string): string[] {
  return String(text ?? "")
    .split(/(?<=[.!?؟])\s+|\n{2,}/)
    .map((part) => part.replace(/\s+/g, " ").trim())
    .filter(Boolean);
}

/**
 * The passage a station rests on: the sentences around the quoted line, so the
 * grader and the student see the material's own words rather than a single
 * sentence lifted out of context. Falls back to the quote itself when the
 * lecture cannot be located (a page break, a broken PDF line).
 */
export function passageAround(material: string, span: string, limit = 1200): string {
  const target = normalise(span).split(" ").filter(Boolean).slice(0, 8).join(" ");
  const sentences = splitSentences(material);
  if (!target) return span.slice(0, limit);
  const index = sentences.findIndex((sentence) => normalise(sentence).includes(target));
  if (index < 0) return span.slice(0, limit);
  const narrow = sentences.slice(Math.max(0, index - 1), Math.min(sentences.length, index + 2)).join(" ");
  const passage = narrow.length < 260
    ? sentences.slice(Math.max(0, index - 2), Math.min(sentences.length, index + 3)).join(" ")
    : narrow;
  return passage.slice(0, limit);
}

/** A short, quotable line from the passage, used when the model's own quote is unusable. */
export function firstSentence(text: string, limit = 240): string {
  const first = splitSentences(text)[0] ?? String(text ?? "");
  return first.slice(0, limit);
}
