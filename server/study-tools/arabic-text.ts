/**
 * Rebuilding Arabic text that a PDF reader hands back glyph by glyph.
 *
 * A PDF does not store words: it stores positioned glyphs. For an Arabic page
 * the reader returns those pieces in *visual* order (left to right) with the
 * letters in their shaped (presentation) forms, so a reader that joins every
 * piece with a space produces text where each word is split into single letters
 * and the words run backwards. That looks like Arabic for a moment and is
 * worthless to a model, which is why lecture questions came back empty on
 * Arabic material.
 *
 * Everything here is text surgery with no model and no guessing at meaning.
 */

const CONTROL = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u200B-\u200F\u202A-\u202E\u2066-\u2069\uFEFF]/g;
const ARABIC = /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF]/;

/** One piece the reader placed on the page. */
export type PlacedItem = { str: string; x: number; y: number; w: number; dir?: string };

export function stripControlCharacters(text: string): string {
  return text.replace(CONTROL, "");
}

/** Shaped glyphs (U+FExx/U+FBxx) map to their base letters under NFKC. */
export function toBaseLetters(text: string): string {
  return text.normalize("NFKC");
}

export function arabicRatio(text: string): number {
  const letters = text.replace(/[^\p{L}]/gu, "");
  if (!letters) return 0;
  let arabic = 0;
  for (const character of letters) if (ARABIC.test(character)) arabic += 1;
  return arabic / letters.length;
}

export function looksArabic(text: string): boolean {
  return arabicRatio(text) > 0.3;
}

/** Re-attach a mark that a reader left separated from its letter by a space. */
export function tidyArabicWords(text: string): string {
  return toBaseLetters(stripControlCharacters(text))
    .replace(/(\s)([\u064B-\u065F\u0670\u06D6-\u06ED])/g, "$2")
    .replace(/[ \t]{2,}/g, " ")
    .trim();
}

/**
 * Rebuild one line from its placed pieces.
 *
 * The pieces arrive left to right. On a right-to-left line that is the reverse
 * of reading order, so the sequence is reversed; a space goes in where the gap
 * between two neighbouring pieces is wider than `spaceGap`, or where either
 * piece is itself a space. Gaps inside a word are zero, which is what keeps the
 * letters of a word together.
 */
export function rebuildLine(items: PlacedItem[], spaceGap = 1.0): string {
  if (items.length === 0) return "";
  const visual = [...items].sort((a, b) => a.x - b.x);
  const sample = visual.map((item) => item.str).join("");
  const rightToLeft = arabicRatio(sample) > 0.3 || visual.filter((item) => item.dir === "rtl").length > visual.length / 2;
  const gapAfter = visual.map((item, index) => {
    const next = visual[index + 1];
    if (!next) return 0;
    return next.x - (item.x + item.w);
  });
  const order = visual.map((_, index) => index);
  if (rightToLeft) order.reverse();
  let out = "";
  order.forEach((visualIndex, position) => {
    const piece = visual[visualIndex];
    // A space piece that sits flush against its neighbours is inside a word
    // (Arabic marks are placed as separate pieces), so it is dropped.
    if (/^\s+$/.test(piece.str) && position > 0 && position < order.length - 1) {
      const left = visual[order[position - 1]];
      const right = visual[order[position + 1]];
      const flushLeft = Math.abs(piece.x - (left.x + left.w)) <= 0.5;
      const flushRight = Math.abs(right.x - (piece.x + piece.w)) <= 0.5;
      if (flushLeft && flushRight) return;
    }
    out += piece.str;
    if (position === order.length - 1) return;
    const nextVisualIndex = order[position + 1];
    // In visual order the next reading piece is the one to its left, so the
    // boundary gap belongs to that neighbour.
    const boundary = rightToLeft ? gapAfter[nextVisualIndex] : gapAfter[visualIndex];
    // Word breaks show up either as an explicit space piece or as a gap wider
    // than the spaces inside a word; letters inside a word sit flush, so a
    // flush boundary must not become a space.
    if (boundary > spaceGap && !/\s$/.test(out) && !/^\s/.test(visual[nextVisualIndex].str)) out += " ";
  });
  return out.replace(/[ \t]{2,}/g, " ").trim();
}

/** Rebuild a whole page: pieces are grouped into lines by their baseline. */
export function rebuildPage(items: PlacedItem[], spaceGap = 1.0): string {
  const lines: PlacedItem[][] = [];
  for (const item of items) {
    if (typeof item.str !== "string" || item.str.length === 0) continue;
    const current = lines[lines.length - 1];
    if (current && Math.abs(current[0].y - item.y) < 3) current.push(item);
    else lines.push([item]);
  }
  return lines.map((line) => rebuildLine(line, spaceGap)).filter((line) => line.length > 0).join("\n");
}
