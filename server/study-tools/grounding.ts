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
 * The same list for Arabic. The interface is Arabic by default, so most claims
 * arrive in Arabic while the lecture they are checked against is in English,
 * and an Arabic claim has to be read on its own terms rather than thrown away.
 */
const ARABIC_STOPWORDS = new Set([
  "على", "علي", "عن", "مع", "الى", "إلى", "هذا", "هذه", "ذلك", "تلك", "التي", "الذي", "اللي",
  "هو", "هي", "هم", "هما", "احنا", "إحنا", "انا", "أنا", "انت", "أنت", "كان", "كانت", "يكون",
  "تكون", "كل", "بس", "لكن", "ثم", "او", "أو", "ايضا", "أيضا", "كمان", "يعني", "بعد", "قبل",
  "بين", "عند", "لما", "اذا", "إذا", "قد", "الا", "إلا", "حتى", "دي", "ده", "دا", "كده",
  "عشان", "علشان", "بالتالي", "زي", "مثل", "اكتر", "أكتر", "فيه", "فيها", "منه", "منها",
]);

/** Arabic marks and the tatweel are written on the word, not part of it. */
const ARABIC_MARKS = /[\u064B-\u065F\u0670\u06D6-\u06ED\u0640]/g;

/** The Arabic letters that are written several ways and mean the same letter. */
function unifyArabic(letters: string): string {
  return letters.replace(/[أإآٱ]/g, "ا").replace(/ى/g, "ي").replace(/ة/g, "ه");
}

/**
 * The Arabic article, dropped so "الالتهاب" and "التهاب" are one word. It is
 * dropped more than once because the word under the article can start with the
 * same two letters on its own.
 */
function stripArabicArticle(letters: string): string {
  let stem = letters;
  while (stem.startsWith("ال") && stem.length > 4) stem = stem.slice(2);
  return stem;
}

/**
 * A rough key for matching: the word on its own letters, shortened enough that
 * "termination" pairs with "terminates" and "delegation" with "delegate"
 * without carrying a stemmer around.
 *
 * Arabic is kept whole rather than cut to five letters: its words are shorter
 * and a cut lands inside the root, which turns one word into two.
 */
function key(word: string): string {
  const letters = unifyArabic(word.replace(ARABIC_MARKS, "").toLowerCase()).replace(/[^\p{L}\p{N}]/gu, "");
  if (!letters) return "";
  if (/[\u0600-\u06FF]/.test(letters)) return stripArabicArticle(letters);
  return letters.slice(0, 5);
}

/** The words in a claim that carry meaning, as stems. */
export function contentWords(text: string): string[] {
  return text
    .split(/\s+/)
    .map((word) => word.trim())
    .filter((word) => word.length > 2 && !STOPWORDS.has(word.toLowerCase()) && !ARABIC_STOPWORDS.has(word))
    .map(key)
    .filter((word) => word.length >= 3);
}

/** Which alphabet a set of words is written in, or null when none is left. */
function scriptOf(words: string[]): "ar" | "la" | null {
  let arabic = 0;
  let latin = 0;
  for (const word of words) {
    if (/[\u0600-\u06FF]/.test(word)) arabic += 1;
    else if (/[a-z]/i.test(word)) latin += 1;
  }
  if (arabic === 0 && latin === 0) return null;
  return arabic >= latin ? "ar" : "la";
}

/**
 * True when the quote is not attached to a sentence the lecture never made.
 *
 * The claim is the explanation the student reads, written in the student's own
 * language; the quote is the lecture sentence under it, in the lecture's own
 * language. Those are two different languages for most students on this site,
 * and the prompt asks the model to explain rather than to paste, so a test on
 * shared words can only judge the case where both sides are in one language.
 * Where it cannot judge, the evidence is the check that already ran before this
 * one: the quote is in the lecture, word for word.
 *
 * Where it can judge, it is a sanity check and not a gate. A claim that shares
 * not one content word with its quote is attached to the wrong sentence and is
 * dropped, so it can be repaired or left out; a claim that shares a word, even
 * a paraphrase of the sentence, passes. The earlier rule demanded two shared
 * words covering a third of the claim, which a paraphrase almost never has:
 * it emptied every summary instead of catching the odd wrong pairing.
 */
export function quoteSupportsClaim(claim: string, quote: string): boolean {
  const claimWords = [...new Set(contentWords(claim))];
  const quoteWords = [...new Set(contentWords(quote))];
  if (claimWords.length === 0 || quoteWords.length === 0) return true;
  if (scriptOf(claimWords) !== scriptOf(quoteWords)) return true;
  const inQuote = new Set(quoteWords);
  return claimWords.some((word) => inQuote.has(word));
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
