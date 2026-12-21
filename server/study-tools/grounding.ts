/**
 * Whether a quote from the lecture actually backs the claim printed next to it.
 *
 * The panel promises that every line is backed by the lecture. A quote that is
 * real but attached to a different claim looks checked and is not, which is
 * worse than showing nothing: a student revises a sentence the lecture does not
 * support. A summary line that fails this test is dropped and counted, the same
 * way an ungrounded line already is.
 */

const STOPWORDS = new Set([
  "the", "a", "an", "and", "or", "of", "to", "in", "on", "for", "with", "as", "at", "by", "from",
  "is", "are", "was", "were", "be", "been", "being", "that", "this", "these", "those", "it", "its",
  "their", "they", "them", "his", "her", "he", "she", "you", "your", "we", "our", "not", "no",
  "do", "does", "did", "can", "may", "must", "should", "will", "would", "than", "then", "so",
  "into", "over", "under", "about", "which", "who", "what", "when", "where", "how", "why",
]);

/**
 * A rough key for matching: the first five letters of a word. Enough to pair
 * "termination" with "terminates" and "delegation" with "delegate" without
 * carrying a stemmer around.
 */
function key(word: string): string {
  return word.toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 5);
}

/** The words in a claim that carry meaning, as stems. */
export function contentWords(text: string): string[] {
  return text
    .split(/\s+/)
    .map((word) => word.trim())
    .filter((word) => word.length > 2 && !STOPWORDS.has(word.toLowerCase()))
    .map(key)
    .filter((word) => word.length >= 3);
}

/**
 * True when the quote carries enough of the claim's meaning to be its evidence.
 *
 * At least two content words must be shared, and they must cover a quarter of
 * the claim. A broad sentence with one narrow quote fails; a sentence whose
 * quote restates it passes even when the wording differs.
 */
export function quoteSupportsClaim(claim: string, quote: string): boolean {
  const claimWords = [...new Set(contentWords(claim))];
  const quoteWords = new Set(contentWords(quote));
  if (claimWords.length === 0 || quoteWords.size === 0) return false;
  const shared = claimWords.filter((word) => quoteWords.has(word));
  return shared.length >= 2 && shared.length / claimWords.length >= 0.3;
}

/**
 * Whether a phrase the model wrote really appears in the student's material.
 *
 * Arabic marks are dropped on both sides before comparing, and whitespace is
 * flattened, because a PDF stores both differently from the way a model repeats
 * them. Used by the drug cards: a card whose lecture sentence is not in the
 * lecture is not shown, rather than shown with a warning.
 */
export function quoteAppearsIn(material: string, phrase: string): boolean {
  const flatten = (value: string) => value.replace(/[\u064B-\u0652]/g, "").replace(/\s+/g, " ").trim().toLowerCase();
  const needle = flatten(phrase);
  return needle.length >= 4 && flatten(material).includes(needle);
}
