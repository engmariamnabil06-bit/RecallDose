import { PROFILE_COLUMNS } from "./db-columns.js";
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

/** The faculty and year the student set on their profile, read fresh every time. */
export async function studentScope(userId: string): Promise<{ faculty: string; year: string }> {
  const { db } = await import("./db.js");
  const profile = await db.orm.public.Profile.select(...PROFILE_COLUMNS).where({ userId }).first().catch(() => null);
  return { faculty: String((profile as any)?.faculty ?? ""), year: String((profile as any)?.year ?? "") };
}

const FACULTY_WORDS: Array<{ faculty: string; patterns: RegExp }> = [
  { faculty: "Medicine", patterns: /medicine|medical student|طب بشر|البشري|human medicine/i },
  { faculty: "Dentistry", patterns: /dentistry|dental|oral anatomy|teeth|طب أسنان|أسنان|اسنان/i },
  { faculty: "Pharmacy", patterns: /pharmacy|pharmaceutic|صيدلة|صيدلي/i },
  { faculty: "Nursing", patterns: /nursing|تمريض/i },
  { faculty: "Physiotherapy", patterns: /physiotherap|physical therapy|علاج طبيعي/i },
  { faculty: "Veterinary Medicine", patterns: /veterinary|بيطري/i },
  { faculty: "Medical Laboratory", patterns: /medical laboratory|clinical chemistry|مختبرات|تحاليل/i },
];

/**
 * What a piece of uploaded material says about itself.
 *
 * Only claims the text makes out loud count: a year written on the slide, a
 * faculty named in the title. Silence is not evidence, so a lecture that says
 * nothing about either matches everyone and nothing is warned about.
 */
export function materialScope(material: string, title = ""): { faculty: string | null; year: string | null; evidence: string[] } {
  const text = `${title}\n${material}`.slice(0, 40_000);
  const evidence: string[] = [];
  let faculty: string | null = null;
  for (const entry of FACULTY_WORDS) {
    if (entry.patterns.test(text)) {
      faculty = entry.faculty;
      evidence.push(entry.faculty);
      break;
    }
  }
  const yearMatch = text.match(/\b(1st|2nd|3rd|4th|5th|6th|first|second|third|fourth|fifth|sixth)\s*(year|level)\b/i)
    ?? text.match(/\b(year|level)\s*([1-6])\b/i)
    ?? text.match(/سنة\s*(أولى|ثانية|ثالثة|رابعة|خامسة|سادسة)/);
  let year: string | null = null;
  if (yearMatch) {
    const raw = yearMatch[0].toLowerCase();
    const map: Record<string, string> = { first: "1", second: "2", third: "3", fourth: "4", fifth: "5", sixth: "6", "أولى": "1", "ثانية": "2", "ثالثة": "3", "رابعة": "4", "خامسة": "5", "سادسة": "6" };
    const digit = raw.match(/[1-6]/)?.[0];
    const word = Object.keys(map).find((key) => raw.includes(key));
    year = digit ?? (word ? map[word] : null);
    if (year) evidence.push(`year ${year}`);
  }
  return { faculty, year, evidence };
}

/** Whether uploaded material belongs to the student's own faculty and year. */
export function scopeMismatch(
  profile: { faculty: string; year: string },
  material: { faculty: string | null; year: string | null; evidence: string[] },
): { mismatch: boolean; reason: string } {
  const problems: string[] = [];
  if (material.faculty && profile.faculty && normalizeFaculty(material.faculty) !== normalizeFaculty(profile.faculty)) {
    problems.push(`the material is ${material.faculty} and your profile is ${profile.faculty}`);
  }
  if (material.year && profile.year && normalizeYear(material.year) !== normalizeYear(profile.year)) {
    problems.push(`the material is year ${material.year} and your profile is year ${normalizeYear(profile.year)}`);
  }
  return { mismatch: problems.length > 0, reason: problems.join("; ") };
}
