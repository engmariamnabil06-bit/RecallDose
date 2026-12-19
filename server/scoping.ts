/**
 * Faculty and year scoping.
 *
 * A student sets a faculty and a year when they sign up, and only sees exams
 * written for them. Stored values are free text, so "3", "3rd Year" and
 * "third year" all have to mean the same year, and "Medicine" has to match
 * "medicine". An exam or question with no faculty or year applies to everyone.
 */
export function normalizeFaculty(value: unknown): string {
  return String(value ?? "").trim().toLowerCase().replace(/\s+/g, " ");
}

const YEAR_WORDS: Record<string, string> = {
  first: "1", second: "2", third: "3", fourth: "4", fifth: "5", sixth: "6", final: "6", intern: "6",
};

export function normalizeYear(value: unknown): string {
  const text = String(value ?? "").trim().toLowerCase();
  if (!text) return "";
  const digit = text.match(/[1-6]/);
  if (digit) return digit[0];
  for (const [word, number] of Object.entries(YEAR_WORDS)) {
    if (text.includes(word)) return number;
  }
  return text;
}

export function matchesFaculty(scope: unknown, student: unknown): boolean {
  const wanted = normalizeFaculty(scope);
  if (!wanted) return true;
  return wanted === normalizeFaculty(student);
}

export function matchesYear(scope: unknown, student: unknown): boolean {
  const wanted = normalizeYear(scope);
  if (!wanted) return true;
  return wanted === normalizeYear(student);
}

export function matchesStudent(scope: { faculty?: unknown; year?: unknown }, student: { faculty?: unknown; year?: unknown }): boolean {
  return matchesFaculty(scope.faculty, student.faculty) && matchesYear(scope.year, student.year);
}
