import { useLanguage } from "../lib/i18n";
import "./drug-card.css";

/**
 * The study card shape: one drug, understood.
 *
 * Blocks, top to bottom: what the drug is and the one idea behind it; the exam
 * point; a memory hook that is labelled as a memory aid and not as a lecture fact;
 * one exam-style question with its answer and the reason; and the sentence from the
 * student's own material that the whole card rests on.
 *
 * The honesty is structural, not a footnote: the hook sits in its own block with its
 * own badge, and the evidence sits in its own block, so a student can always tell
 * what came from the lecture and what was written to help them remember it.
 */
export type DrugCardDetail = {
  name: string;
  className?: string;
  coreIdea?: string;
  examPoint?: { label?: string; line: string };
  memoryHook?: { text: string; note?: string };
  question?: {
    stem: string;
    options: string[];
    correctIndex: number;
    explanation?: string;
  };
  evidence?: string;
  source?: string;
};

export default function DrugCard({ detail, revealAnswer = true }: { detail: DrugCardDetail; revealAnswer?: boolean }) {
  const { t, isArabic } = useLanguage();
  const { name, className, coreIdea, examPoint, memoryHook, question, evidence, source } = detail;
  return (
    <article className="dc-card">
      <header className="dc-head">
        <h2>{name}</h2>
        {className ? <span className="dc-class">{className}</span> : null}
        {coreIdea ? <p className="dc-idea">{coreIdea}</p> : null}
      </header>

      {examPoint ? (
        <section className="dc-block dc-exam">
          <span className="dc-block-title">{examPoint.label ?? t("The exam point")}</span>
          <p>{examPoint.line}</p>
        </section>
      ) : null}

      {memoryHook ? (
        <section className="dc-block dc-hook">
          <span className="dc-badge">{t("A memory aid from the AI, not from the lecture")}</span>
          <p className="dc-hook-text">{memoryHook.text}</p>
          <small>{memoryHook.note ?? t("A memory aid only. It is not a fact from the lecture.")}</small>
        </section>
      ) : null}

      {question ? (
        <section className="dc-block dc-question">
          <div className="dc-question-head">
            <span className="dc-block-title">{t("A question like the one in the exam")}</span>
            {revealAnswer ? <span className="dc-badge dc-badge-answer">{t("Answer shown below")}</span> : null}
          </div>
          <p className="dc-stem">{question.stem}</p>
          <ol className="dc-options">
            {question.options.map((option, index) => {
              const correct = revealAnswer && index === question.correctIndex;
              return (
                <li key={`${index}-${option.slice(0, 12)}`} className={correct ? "is-correct" : ""}>
                  {/* The lettering follows the page: Arabic letters on an Arabic card, Latin
                      letters on an English one. An Arabic letter beside English options is
                      the same defect as an English word on an Arabic page. */}
                  <span className="dc-option-letter">{(isArabic ? ["أ", "ب", "ج", "د"] : ["A", "B", "C", "D"])[index] ?? index + 1}</span>
                  <span>{option}</span>
                  {correct ? <b className="dc-tick" aria-label={t("correct")}>✓</b> : null}
                </li>
              );
            })}
          </ol>
          {revealAnswer && question.explanation ? (
            <p className="dc-why"><strong>{t("Why:")}</strong> {question.explanation}</p>
          ) : null}
        </section>
      ) : null}

      {evidence ? (
        <section className="dc-evidence">
          <span className="dc-evidence-label">{t("From the lecture")}{source ? ` · ${source}` : ""}</span>
          <p>{evidence}</p>
        </section>
      ) : null}
    </article>
  );
}
