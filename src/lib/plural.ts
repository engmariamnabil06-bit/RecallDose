/**
 * Counting things in both languages, properly.
 *
 * English has two forms and Arabic has four, and the rule is not a suffix: one,
 * two, a few (3 to 10) and many (11 and up) each take a different word. A naive
 * "1 item / n items" ternary is right in English and wrong in Arabic, which is
 * how "1 عناصر" ends up on a student's page.
 */
export function arabicCount(n: number, forms: { one: string; two: string; few: string; many: string }): string {
  const count = Math.abs(Math.trunc(n));
  if (count === 1) return forms.one;
  if (count === 2) return forms.two;
  if (count >= 3 && count <= 10) return forms.few;
  return forms.many;
}

/** The word for a count, in the page's language. */
export function countWord(
  n: number,
  isArabic: boolean,
  forms: { enOne: string; enOther: string; ar: { one: string; two: string; few: string; many: string } },
): string {
  if (isArabic) return arabicCount(n, forms.ar);
  return Math.abs(Math.trunc(n)) === 1 ? forms.enOne : forms.enOther;
}
