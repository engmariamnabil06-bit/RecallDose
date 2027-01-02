/**
 * The past-exam bank: what it stores and what it refuses to claim.
 *
 * The papers students hunt for ("امتحانات السنين") are somebody's copyrighted
 * work, so this bank never copies one. A paper in here is a set of questions
 * somebody typed themselves - a student writing up what they remember of a
 * sitting, a teacher who wrote the paper, or the AI writing practice for a
 * subject - and every single question says which of those it is.
 *
 * Two rules run through the whole module:
 *
 * 1. Provenance is per question, not per page. A student reading a stem can
 *    always see where it came from, in the same place, without hunting.
 * 2. A faculty's paper format is only ever stated when somebody verified it.
 *    Until then the paper carries no timing, no structure and no claim: the
 *    page says the format is not verified instead of inventing one.
 *
 * Storage uses the tables that already exist - a bank paper is an Exam row and
 * its questions are Question rows - so nothing here needs a database migration
 * on a live deployment.
 */
import pg from "pg";
import { db } from "../db.js";
import { normalizeFaculty, normalizeYear } from "../scoping.js";

export type BankKind = "student" | "teacher" | "ai";

export type BankMeta = {
  kind: BankKind;
  /** Which sitting the contributor was writing up, when they said. */
  sourceYear?: string | null;
  /** Who contributed it, in their own words, e.g. "a 3rd-year student". */
  contributorLabel?: string | null;
  contributorId?: string | null;
  /**
   * True only when the paper's structure was confirmed by someone who knows it
   * - the teacher who set it, or the faculty's own published guide. False means
   * the bank knows nothing about this faculty's format and says so.
   */
  formatVerified: boolean;
  /** What was verified, in plain words. Empty unless formatVerified. */
  formatNote?: string | null;
  /** A paper with no answer key cannot be auto-scored; the student self-marks. */
  hasAnswerKey?: boolean;
};

const MARKER = /\[\[bank:(\{[\s\S]*?\})\]\]\s*$/;

/** The machine part of a paper's description, or null when it is not a bank paper. */
export function readBankMeta(exam: { description?: unknown } | null | undefined): BankMeta | null {
  const description = String(exam?.description ?? "");
  const match = description.match(MARKER);
  if (!match) return null;
  try {
    const parsed = JSON.parse(match[1]) as BankMeta;
    if (parsed?.kind !== "student" && parsed?.kind !== "teacher" && parsed?.kind !== "ai") return null;
    return { ...parsed, formatVerified: Boolean(parsed.formatVerified) };
  } catch {
    return null;
  }
}

/** The description a student reads: the sentence, without the machine marker. */
export function humanDescription(description: unknown): string {
  return String(description ?? "").replace(MARKER, "").trim();
}

function encodeDescription(sentence: string, meta: BankMeta): string {
  return `${sentence.trim()}\n\n[[bank:${JSON.stringify(meta)}]]`;
}

/** Where a question came from, in one line, for the row it is rendered in. */
export function provenanceLabel(meta: BankMeta | null, university: string, subject: string): string {
  if (!meta) return "Source not recorded";
  const who =
    meta.kind === "teacher" ? "Contributed by a teacher"
    : meta.kind === "student" ? `Contributed by ${meta.contributorLabel?.trim() || "a student"}`
    : "AI-generated practice";
  const sitting = meta.sourceYear ? ` · ${meta.sourceYear} sitting` : "";
  // A paper with no university is written for every faculty, so the line says
  // that rather than leaving a gap where a university name would be.
  const place = university.trim() || "all universities";
  const subjectPart = subject ? ` · ${subject}` : "";
  const notOfficial = meta.kind === "ai" ? " · not an official paper" : "";
  return `${who} · ${place}${sitting}${subjectPart}${notOfficial}`;
}

/** The machine token stored beside the label, so a consumer never parses prose. */
export function provenanceToken(meta: BankMeta): string {
  return `bank:${meta.kind}`;
}

export function kindFromToken(reference: unknown): BankKind | null {
  const text = String(reference ?? "");
  if (!text.startsWith("bank:")) return null;
  const kind = text.slice("bank:".length);
  return kind === "student" || kind === "teacher" || kind === "ai" ? kind : null;
}

export type BankPaperRow = {
  id: string;
  title: string;
  university: string;
  /**
   * The faculty the paper belongs to; blank means every faculty. The bank keeps
   * the university in Exam.faculty, so the faculty audience lives in Exam.block,
   * a column the bank does not otherwise use.
   */
  faculty: string;
  year: string;
  subject: string;
  provenance: BankMeta;
  description: string;
  questionCount: number;
  durationMinutes: number | null;
  contributedAt: string;
  contributorId: string | null;
};


let bankPool: pg.Pool | null = null;

/** One pool per process, opened on first use, the same shape the lecture notes use. */
function pool(): pg.Pool {
  if (bankPool) return bankPool;
  const connectionString = process.env.DATABASE_URL || process.env.POSTGRES_URL || "";
  if (!connectionString) throw new Error("DATABASE_URL is not set");
  bankPool = new pg.Pool({ connectionString, max: 3, idleTimeoutMillis: 10_000, connectionTimeoutMillis: 15_000 });
  return bankPool;
}

/**
 * How many live questions each paper holds, in one query.
 *
 * The bank shows every published paper, so counting per paper and then per
 * question made one page load wait on hundreds of round trips - ten seconds on
 * a good day. This asks the database once for all of them.
 */
export async function approvedQuestionCounts(examIds: string[]): Promise<Map<string, number>> {
  if (!examIds.length) return new Map();
  const result = await pool().query(
    `SELECT eq."examId" AS "examId", count(*)::int AS "count"
       FROM "ExamQuestion" eq
       JOIN "Question" q ON q."id" = eq."questionId"
      WHERE eq."examId" = ANY($1::text[])
        AND q."isActive" IS NOT FALSE
        AND q."reviewStatus" = 'APPROVED'
      GROUP BY eq."examId"`,
    [examIds],
  );
  return new Map(result.rows.map((row: any) => [String(row.examId), Number(row.count)]));
}

/** Every published bank paper, newest first, with its live question count. */
export async function publishedPapers(): Promise<BankPaperRow[]> {
  const exams = (await db.orm.public.Exam.where({ status: "PUBLISHED" }).all()) as any[];
  if (!exams.length) return [];
  const counts = await approvedQuestionCounts(exams.map((exam) => String(exam.id)));
  const rows: BankPaperRow[] = [];
  for (const exam of exams) {
    const meta = readBankMeta(exam);
    if (!meta) continue;
    const questionCount = counts.get(String(exam.id)) ?? 0;
    if (!questionCount) continue;
    rows.push({
      id: exam.id,
      title: exam.title,
      university: String(exam.faculty ?? ""),
      faculty: String(exam.block ?? ""),
      year: String(exam.year ?? ""),
      subject: String(exam.subject ?? ""),
      provenance: meta,
      description: humanDescription(exam.description),
      questionCount,
      // Only a verified format may carry a timing. An unverified paper is not
      // given one, because the number would be a guess dressed as a fact.
      durationMinutes: meta.formatVerified ? (exam.durationMinutes ?? null) : null,
      contributedAt: new Date(String(exam.createdAt)).toISOString(),
      contributorId: meta.contributorId ?? null,
    });
  }
  return rows.sort((a, b) => b.contributedAt.localeCompare(a.contributedAt));
}

/**
 * The papers a student may see: the ones written for their own faculty and
 * year, plus the shared basics that name neither. A paper for another faculty
 * is not theirs to sit, which is why this runs before the pickers are built.
 */
export function scopePapersForStudent<T extends { faculty: string; year: string }>(
  papers: T[],
  scope: { faculty: string; year: string; isAdmin?: boolean },
): T[] {
  if (scope.isAdmin) return papers;
  const faculty = normalizeFaculty(scope.faculty);
  const year = normalizeYear(scope.year);
  return papers.filter((paper) => {
    const paperFaculty = normalizeFaculty(paper.faculty);
    const paperYear = normalizeYear(paper.year);
    if (paperFaculty && paperFaculty !== faculty) return false;
    if (paperYear && paperYear !== year) return false;
    return true;
  });
}

export type BankFilters = { university?: string; year?: string; subject?: string };

export function filterPapers(papers: BankPaperRow[], filters: BankFilters): BankPaperRow[] {
  const university = String(filters.university ?? "").trim().toLowerCase();
  const year = String(filters.year ?? "").trim();
  const subject = String(filters.subject ?? "").trim().toLowerCase();
  return papers.filter((paper) =>
    // Blank university means the paper was written for every faculty, so it is
    // available to every choice instead of being duplicated once per faculty.
    (!university || !paper.university.trim() || paper.university.toLowerCase() === university) &&
    (!year || paper.year === year) &&
    (!subject || paper.subject.toLowerCase() === subject));
}

/** What the three dropdowns offer, built from papers that actually exist. */
export function buildTaxonomy(papers: BankPaperRow[]) {
  const universities = new Map<string, { name: string; paperCount: number; questionCount: number; years: Set<string>; subjects: Set<string> }>();
  for (const paper of papers) {
    const key = paper.university.trim() || "All universities";
    const entry = universities.get(key) ?? { name: key, paperCount: 0, questionCount: 0, years: new Set<string>(), subjects: new Set<string>() };
    entry.paperCount += 1;
    entry.questionCount += paper.questionCount;
    if (paper.year) entry.years.add(paper.year);
    if (paper.subject) entry.subjects.add(paper.subject);
    universities.set(key, entry);
  }
  return [...universities.values()]
    .map((entry) => ({
      name: entry.name,
      paperCount: entry.paperCount,
      questionCount: entry.questionCount,
      years: [...entry.years].sort(),
      subjects: [...entry.subjects].sort(),
    }))
    .sort((a, b) => b.questionCount - a.questionCount || a.name.localeCompare(b.name));
}

export type ContributionQuestion = {
  stem: string;
  options: string[];
  correctIndex: number;
  explanation?: string | null;
  topic?: string | null;
};

export type Contribution = {
  university: string;
  year: string;
  subject: string;
  title?: string | null;
  sourceYear?: string | null;
  kind: Extract<BankKind, "student" | "teacher">;
  contributorLabel?: string | null;
  formatVerified?: boolean;
  formatNote?: string | null;
  hasAnswerKey: boolean;
  questions: ContributionQuestion[];
};

export const MAX_CONTRIBUTION_QUESTIONS = 60;
export const MAX_GENERATED_QUESTIONS = 10;

export type ValidationResult = { ok: true; value: Contribution } | { ok: false; problem: string };

function clean(value: unknown, limit: number): string {
  return String(value ?? "").trim().slice(0, limit);
}

/**
 * Checks a contribution before anything is written.
 *
 * The refusal messages name the actual problem, because a contributor who
 * cannot tell why their paper was rejected will not try again.
 */
export function validateContribution(body: any): ValidationResult {
  const university = clean(body?.university, 120);
  const year = clean(body?.year, 8);
  const subject = clean(body?.subject, 80);
  const kind = body?.kind === "teacher" ? "teacher" : "student";
  if (!university) return { ok: false, problem: "Choose the university this paper belongs to." };
  if (!/^[1-6]$/.test(year)) return { ok: false, problem: "Choose the year this paper is for." };
  if (!subject) return { ok: false, problem: "Name the subject this paper is for." };

  const raw = Array.isArray(body?.questions) ? body.questions : [];
  if (!raw.length) return { ok: false, problem: "Add at least one question." };
  if (raw.length > MAX_CONTRIBUTION_QUESTIONS) {
    return { ok: false, problem: `A contribution can hold at most ${MAX_CONTRIBUTION_QUESTIONS} questions.` };
  }

  const questions: ContributionQuestion[] = [];
  for (const [index, item] of raw.entries()) {
    const stem = clean(item?.stem, 2000);
    if (!stem) return { ok: false, problem: `Question ${index + 1} has no text.` };
    const options = (Array.isArray(item?.options) ? item.options : []).map((option: unknown) => clean(option, 600)).filter(Boolean);
    if (options.length < 2) return { ok: false, problem: `Question ${index + 1} needs at least two options.` };
    if (options.length > 6) return { ok: false, problem: `Question ${index + 1} has more than six options.` };
    const correctIndex = Number(item?.correctIndex);
    if (!Number.isInteger(correctIndex) || correctIndex < 0 || correctIndex >= options.length) {
      return { ok: false, problem: `Question ${index + 1} needs one option marked as the answer.` };
    }
    questions.push({
      stem,
      options,
      correctIndex,
      explanation: clean(item?.explanation, 4000) || null,
      topic: clean(item?.topic, 120) || null,
    });
  }

  const formatVerified = Boolean(body?.formatVerified);
  const formatNote = clean(body?.formatNote, 400);
  if (formatVerified && !formatNote) {
    return { ok: false, problem: "Say what was verified about the format, or leave it unverified." };
  }

  return {
    ok: true,
    value: {
      university,
      year,
      subject,
      title: clean(body?.title, 160) || null,
      sourceYear: clean(body?.sourceYear, 16) || null,
      kind,
      contributorLabel: clean(body?.contributorLabel, 80) || null,
      formatVerified,
      formatNote: formatVerified ? formatNote : null,
      hasAnswerKey: body?.hasAnswerKey !== false,
      questions,
    },
  };
}
