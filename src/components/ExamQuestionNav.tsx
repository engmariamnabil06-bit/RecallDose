import { ChevronLeft, ChevronRight } from "lucide-react";
import { useLanguage } from "../lib/i18n";
import "./exam-question-nav.css";

type Props = {
  /** One entry per question, true when it already has an answer. */
  answered: boolean[];
  /** Zero-based index of the question the student is looking at. */
  current: number;
  onJump: (index: number) => void;
};

/**
 * A question list for an exam in progress: every question number is a button,
 * answered ones are filled and blank ones are outlined, and previous/next step
 * through the paper. Answers stay changeable until the exam is submitted.
 */
export default function ExamQuestionNav({ answered, current, onJump }: Props) {
  const { t, tn } = useLanguage();
  const total = answered.length;
  if (total < 2) return null;
  const done = answered.filter(Boolean).length;
  const blank = total - done;
  return (
    <div className="eq-nav" role="group" aria-label={tn("Question list: {done} of {total} answered", { done, total })}>
      <div className="eq-nav-head">
        <span className={blank ? "eq-nav-blank" : "eq-nav-done"}>{blank ? tn("{n} still blank", { n: blank }) : t("All answered")}</span>
      </div>
      <div className="eq-nav-row">
        <button type="button" className="eq-nav-step" onClick={() => onJump(Math.max(0, current - 1))} disabled={current <= 0} aria-label={t("Previous question")}>
          <ChevronLeft size={16} />
        </button>
        <div className="eq-nav-chips">
          {answered.map((isAnswered, index) => (
            <button
              key={index}
              type="button"
              className={`eq-chip ${isAnswered ? "is-answered" : ""} ${index === current ? "is-current" : ""}`}
              onClick={() => onJump(index)}
              aria-label={isAnswered ? tn("Question {n}, answered", { n: index + 1 }) : tn("Question {n}, still blank", { n: index + 1 })}
              aria-current={index === current ? "true" : undefined}
            >
              {index + 1}
            </button>
          ))}
        </div>
        <button type="button" className="eq-nav-step" onClick={() => onJump(Math.min(total - 1, current + 1))} disabled={current >= total - 1} aria-label={t("Next question")}>
          <ChevronRight size={16} />
        </button>
      </div>
    </div>
  );
}
