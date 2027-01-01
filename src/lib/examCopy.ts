/**
 * One place decides what an exam is called and how it is described.
 *
 * The general paper that draws from the whole bank is stored with an English
 * title and paragraph like any other exam, so printing `exam.title` directly
 * leaks English onto the Arabic page. The server marks that paper with
 * `kind: "comprehensive"`; here - and only here - the page turns that into its
 * own copy. Every surface that prints an exam goes through these two functions,
 * so a new place cannot forget.
 */
type ExamLike = {
  kind?: string | null;
  title?: string | null;
  description?: string | null;
  questionCount?: number | null;
  /** The paper's own parts, when it came from the exam bank. */
  parts?: BankParts | null;
};

export type BankParts = {
  university?: string | null;
  year?: string | null;
  subject?: string | null;
  kind?: string | null;
  formatVerified?: boolean | null;
};

/**
 * A bank paper's name, written from its parts.
 *
 * The title is stored in English on the paper itself ("Cairo University · Year 2
 * · Histology · practice questions"), so printing it put English on the Arabic
 * page. The parts travel with the paper now and the name is composed here, once,
 * in whatever language the reader is in. Anything the bank does not know yet
 * (no subject, no year) is simply left out rather than shown as a gap.
 */
export function bankPaperTitle(parts: BankParts | null | undefined, t: Translate): string {
  if (!parts) return "";
  const kindLabel = parts.kind === "ai"
    ? t("Practice questions")
    : parts.kind === "teacher"
      ? t("Teacher-written paper")
      : parts.kind === "student"
        ? t("Student-written paper")
        : "";
  return [
    (parts.university || "").trim(),
    parts.year ? `${t("Year")} ${parts.year}` : "",
    (parts.subject || "").trim(),
    kindLabel,
  ].filter(Boolean).join(" · ");
}

type Translate = (english: string) => string;
type TranslateWith = (english: string, vars: Record<string, string | number>) => string;

export function examTitle(exam: ExamLike | null | undefined, t: Translate): string {
  if (!exam) return "";
  if (exam.kind === "comprehensive") return t("Comprehensive practice exam");
  const composed = bankPaperTitle(exam.parts, t);
  if (composed) return composed;
  return exam.title ?? "";
}

export function examDescription(
  exam: ExamLike | null | undefined,
  t: Translate,
  tn: TranslateWith
): string {
  if (!exam) return "";
  if (exam.kind === "comprehensive") {
    return tn(
      "A full paper drawn from every approved question in the bank, across the subjects you have added. Each attempt draws all {n}.",
      { n: exam.questionCount ?? 0 }
    );
  }
  if (exam.parts?.kind === "ai") {
    return t("Practice questions written for this subject and year. They are generated practice, not a past paper and not a copy of one.");
  }
  return exam.description || t("A focused practice exam based on the active question bank.");
}

/**
 * The provenance line under a paper's name, in the reader's language.
 *
 * It was composed on the server ("AI-generated practice · all universities ·
 * Histology · not an official paper") and printed as-is, so an Arabic page
 * carried an English sentence under an Arabic title. The same parts are already
 * on the payload; the sentence is written here instead.
 */
export function bankProvenanceLine(parts: BankParts | null | undefined, t: Translate): string {
  if (!parts) return "";
  const kind = parts.kind === "ai"
    ? t("AI-generated practice")
    : parts.kind === "teacher"
      ? t("Contributed by a teacher")
      : parts.kind === "student"
        ? t("Contributed by a student")
        : "";
  return [
    kind,
    (parts.university || "").trim() || t("All universities"),
    (parts.subject || "").trim(),
    parts.formatVerified ? t("Format verified") : t("not an official paper"),
  ].filter(Boolean).join(" · ");
}
