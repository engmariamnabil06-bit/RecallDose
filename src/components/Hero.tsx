import { useEffect, useRef, useState, type CSSProperties } from "react";
import {
  Activity,
  ArrowRight,
  BrainCircuit,
  BookOpenCheck,
  Check,
  RotateCcw,
  Sparkles,
  Stethoscope,
} from "lucide-react";

import InstallApp from "./InstallApp";
import { useLanguage } from "../lib/i18n";
import "../styles/recall-dose-experience.css";

const questionOptions = [
  { id: "A", label: "β₁ adrenergic receptor", explanation: "β₁ receptors carry sympathetic stimulation and increase heart rate. They do not mediate the vagal slowing described here." },
  { id: "B", label: "M₂ muscarinic receptor", explanation: "Correct. Acetylcholine from vagal postganglionic fibres activates M₂ receptors in the sinoatrial node and slows pacemaker activity." },
  { id: "C", label: "M₃ muscarinic receptor", explanation: "M₃ receptors are better known for effects on smooth muscle and glands. The main inhibitory cardiac muscarinic receptor is M₂." },
  { id: "D", label: "Nicotinic receptor", explanation: "Nicotinic receptors are found at autonomic ganglia. The sinoatrial node responds to acetylcholine at postganglionic M₂ receptors." },
];

/**
 * The hero is translated like the rest of the page. The sample question keeps
 * the material's own words - the receptor names, the stem and the explanation
 * are content, not labels - so those lines carry dir="auto": the browser then
 * orders each Latin line from its own first letter and a full stop stays at the
 * end instead of jumping to the left of the sentence on the Arabic page.
 */
const Hero = () => {
  const { t } = useLanguage();
  const [selectedAnswer, setSelectedAnswer] = useState<string | null>(null);
  const progressRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const updateProgress = () => {
      const pageHeight = document.documentElement.scrollHeight - window.innerHeight;
      const progress = pageHeight > 0 ? Math.min(1, window.scrollY / pageHeight) : 0;
      progressRef.current?.style.setProperty("--scroll-progress", String(progress));
    };

    updateProgress();
    window.addEventListener("scroll", updateProgress, { passive: true });
    window.addEventListener("resize", updateProgress);

    return () => {
      window.removeEventListener("scroll", updateProgress);
      window.removeEventListener("resize", updateProgress);
    };
  }, []);

  const headline = t("Hey, future doctor.");
  const headlineWords = headline.split(" ");
  const answeredCorrectly = selectedAnswer === "B";
  const selectedOption = questionOptions.find((option) => option.id === selectedAnswer);

  return (
    <>
      <div className="rd-page-progress" ref={progressRef} aria-hidden="true" />
      <section className="hero hero-modern rd-hero" id="top">
        <div className="rd-hero-grid" aria-hidden="true" />
        <div className="rd-hero-glow rd-hero-glow-one" aria-hidden="true" />
        <div className="rd-hero-glow rd-hero-glow-two" aria-hidden="true" />

        <div className="hero-content hero-copy rd-hero-copy">
          <span className="hero-eyebrow rd-hero-eyebrow">
            <span className="eyebrow-pulse" />
            {t("YOUR DAILY DOSE OF MEDICAL RECALL")}
          </span>

          <h1 className="rd-hero-title">
            <span className="rd-title-overline">{t("A smarter way to learn medicine")}</span>
            <span className="rd-title-main" aria-label={headline}>
              {headlineWords.map((word, index) => (
                <span className="craft-word" aria-hidden="true" key={word + index}>
                  <span style={{ "--d": 220 + index * 110 } as CSSProperties}>
                    {word}
                    {index < headlineWords.length - 1 ? "\u00A0" : ""}
                  </span>
                </span>
              ))}
            </span>
          </h1>

          <p className="rd-hero-lead">
            {t("Learn with intention. Recall with confidence.")}
          </p>
          <p className="hero-subtext rd-hero-description">
            {t("Active recall, exam practice, progress and AI study tools in one place, built for medical and health-science students and used daily.")}
          </p>

          <div className="hero-actions rd-hero-actions">
            <a href="/register" className="primary-button rd-primary-button">
              {t("Start your journey")}
              <span className="craft-arrow" aria-hidden="true"><ArrowRight size={16} /></span>
            </a>
            <a href="#features" className="rd-secondary-button">
              {t("Explore the platform")}
            </a>
          </div>

          <div className="rd-hero-signin">
            {t("Already have an account?")} <a href="/login">{t("Log in")}</a>
          </div>

          <div className="rd-hero-pills" aria-label={t("RecallDose learning features")}>
            <span><BrainCircuit size={15} /> {t("Active recall")}</span>
            <span><Sparkles size={15} /> {t("AI-assisted study")}</span>
            <span><Activity size={15} /> {t("Progress insights")}</span>
          </div>

          <InstallApp />

          <div className="hero-trustline rd-hero-trustline">
            <span className="trust-dot" />
            {t("Built for curious minds in medicine")}
          </div>
        </div>

        <div className="hero-visual rd-hero-visual" aria-label={t("Interactive RecallDose sample question")}>
          <div className="rd-visual-orbit rd-visual-orbit-one" aria-hidden="true" />
          <div className="rd-visual-orbit rd-visual-orbit-two" aria-hidden="true" />
          <div className="rd-visual-spark rd-visual-spark-one" aria-hidden="true">✦</div>
          <div className="rd-visual-spark rd-visual-spark-two" aria-hidden="true">✧</div>

          <div className="rd-question-card">
            <div className="rd-question-topline">
              <div className="rd-question-brand" dir="auto">
                <span className="rd-question-brand-icon"><Stethoscope size={17} /></span>
                <span>RECALLDOSE <small>{t("LEARNING PREVIEW")}</small></span>
              </div>
              <span className="rd-question-step" dir="auto">{t("SAMPLE · 01")}</span>
            </div>

            <div className="rd-question-meta">
              <span dir="auto"><Activity size={13} /> PHYSIOLOGY</span>
              <span dir="auto">{t("ACTIVE RECALL")}</span>
            </div>

            <h2>{t("Quick recall check")}</h2>
            <p className="rd-question-prompt" dir="auto">
              When vagal activity increases, which receptor directly slows the
              sinoatrial node?
            </p>

            <div className="rd-question-options">
              {questionOptions.map((option) => {
                const isSelected = selectedAnswer === option.id;
                const optionClass = isSelected
                  ? option.id === "B" ? "is-correct" : "is-wrong"
                  : "";

                return (
                  <button
                    type="button"
                    key={option.id}
                    className={"rd-question-option " + optionClass}
                    onClick={() => setSelectedAnswer(option.id)}
                    aria-pressed={isSelected}
                  >
                    <span className="rd-option-letter">{option.id}</span>
                    <span dir="auto">{option.label}</span>
                    {isSelected && option.id === "B" && <Check size={17} />}
                  </button>
                );
              })}
            </div>

            {selectedAnswer && (
              <div
                className={"rd-question-feedback " + (answeredCorrectly ? "feedback-correct" : "feedback-review")}
                role="status"
                aria-live="polite"
              >
                <strong>{answeredCorrectly ? t("Exactly right. M₂ is the answer.") : t("Not quite. The best answer is B, M₂ muscarinic.")}</strong>
                <p dir="auto">{selectedOption?.explanation}</p>
              </div>
            )}

            <div className="rd-question-footer">
              <span><BookOpenCheck size={14} /> {t("Understand it. Then remember it.")}</span>
              <button
                type="button"
                onClick={() => setSelectedAnswer(null)}
                aria-label={t("Reset sample question")}
                title={t("Try again")}
              >
                <RotateCcw size={15} /> {t("Reset")}
              </button>
            </div>
          </div>

          <div className="rd-floating-note rd-floating-note-top">
            <span className="rd-floating-note-icon"><BrainCircuit size={17} /></span>
            <span><small>{t("SMART PRACTICE")}</small><strong>{t("Built around recall")}</strong></span>
          </div>
          <div className="rd-floating-note rd-floating-note-bottom">
            <span className="rd-floating-note-icon mauve"><Sparkles size={17} /></span>
            <span><small>{t("YOUR NEXT STEP")}</small><strong>{t("Learn · Practice · Improve")}</strong></span>
          </div>
        </div>

        <div className="rd-hero-bottom">
          <span className="rd-hero-bottom-label">{t("A learning journey that moves with you")}</span>
          <nav className="rd-stage-links" aria-label={t("Explore the learning journey")}>
            <a href="#how-it-works">01 <span>{t("How it works")}</span></a>
            <a href="#exams">02 <span>{t("Exam practice")}</span></a>
            <a href="#plans">03 <span>{t("Membership")}</span></a>
          </nav>
          <a href="#features" className="rd-scroll-cue">
            {t("SCROLL TO EXPLORE")} <span aria-hidden="true">↓</span>
          </a>
        </div>
      </section>
    </>
  );
};

export default Hero;
