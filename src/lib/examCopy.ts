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
};

type Translate = (english: string) => string;
type TranslateWith = (english: string, vars: Record<string, string | number>) => string;

export function examTitle(exam: ExamLike | null | undefined, t: Translate): string {
  if (!exam) return "";
  if (exam.kind === "comprehensive") return t("Comprehensive practice exam");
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
  return exam.description || t("A focused practice exam based on the active question bank.");
}
