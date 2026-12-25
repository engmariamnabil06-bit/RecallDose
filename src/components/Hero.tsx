import { useEffect, useRef, useState } from "react";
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
import "../styles/recall-dose-experience.css";

const headline = "Hey, future doctor.";

const questionOptions = [
  { id: "A", label: "β₁ adrenergic receptor", explanation: "β₁ receptors carry sympathetic stimulation and increase heart rate. They do not mediate the vagal slowing described here." },
  { id: "B", label: "M₂ muscarinic receptor", explanation: "Correct. Acetylcholine from vagal postganglionic fibres activates M₂ receptors in the sinoatrial node and slows pacemaker activity." },
  { id: "C", label: "M₃ muscarinic receptor", explanation: "M₃ receptors are better known for effects on smooth muscle and glands. The main inhibitory cardiac muscarinic receptor is M₂." },
  { id: "D", label: "Nicotinic receptor", explanation: "Nicotinic receptors are found at autonomic ganglia. The sinoatrial node responds to acetylcholine at postganglionic M₂ receptors." },
];

const Hero = () => {
  const [typedHeadline, setTypedHeadline] = useState("");
  const [selectedAnswer, setSelectedAnswer] = useState<string | null>(null);
  const progressRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setTypedHeadline(headline);
      return;
    }

    let position = 0;
    const timer = window.setInterval(() => {
      position += 1;
      setTypedHeadline(headline.slice(0, position));
      if (position >= headline.length) window.clearInterval(timer);
    }, 62);

    return () => window.clearInterval(timer);
  }, []);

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
            YOUR DAILY DOSE OF MEDICAL RECALL
          </span>

          <h1 className="rd-hero-title">
            <span className="rd-title-overline">A smarter way to learn medicine</span>
            <span className="rd-title-main">
              {typedHeadline}
              <span className="typewriter-caret" aria-hidden="true" />
            </span>
          </h1>

          <p className="rd-hero-lead">
            Learn with intention. Recall with confidence.
          </p>
          <p className="hero-subtext rd-hero-description">
            One connected learning space for medical and health-science students —
            bringing active recall, exam practice, progress insights and AI-assisted
            study tools into your daily routine.
          </p>

          <div className="hero-actions rd-hero-actions">
            <a href="/register" className="primary-button rd-primary-button">
              Start your journey <ArrowRight size={18} />
            </a>
            <a href="#features" className="rd-secondary-button">
              Explore the platform
            </a>
          </div>

          <div className="rd-hero-signin">
            Already have an account? <a href="/login">Log in</a>
          </div>

          <div className="rd-hero-pills" aria-label="RecallDose learning features">
            <span><BrainCircuit size={15} /> Active recall</span>
            <span><Sparkles size={15} /> AI-assisted study</span>
            <span><Activity size={15} /> Progress insights</span>
          </div>

          <InstallApp />

          <div className="hero-trustline rd-hero-trustline">
            <span className="trust-dot" />
            Built for curious minds in medicine
          </div>
        </div>

        <div className="hero-visual rd-hero-visual" aria-label="Interactive RecallDose sample question">
          <div className="rd-visual-orbit rd-visual-orbit-one" aria-hidden="true" />
          <div className="rd-visual-orbit rd-visual-orbit-two" aria-hidden="true" />
          <div className="rd-visual-spark rd-visual-spark-one" aria-hidden="true">✦</div>
          <div className="rd-visual-spark rd-visual-spark-two" aria-hidden="true">✧</div>

          <div className="rd-question-card">
            <div className="rd-question-topline">
              <div className="rd-question-brand">
                <span className="rd-question-brand-icon"><Stethoscope size={17} /></span>
                <span>RECALLDOSE <small>LEARNING PREVIEW</small></span>
              </div>
              <span className="rd-question-step">SAMPLE · 01</span>
            </div>

            <div className="rd-question-meta">
              <span><Activity size={13} /> PHYSIOLOGY</span>
              <span>ACTIVE RECALL</span>
            </div>

            <h2>Quick recall check</h2>
            <p className="rd-question-prompt">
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
                    <span>{option.label}</span>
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
                <strong>{answeredCorrectly ? "Exactly right — M₂ is the answer." : "Not quite — the best answer is B, M₂ muscarinic."}</strong>
                <p>{selectedOption?.explanation}</p>
              </div>
            )}

            <div className="rd-question-footer">
              <span><BookOpenCheck size={14} /> Understand it. Then remember it.</span>
              <button
                type="button"
                onClick={() => setSelectedAnswer(null)}
                aria-label="Reset sample question"
                title="Try again"
              >
                <RotateCcw size={15} /> Reset
              </button>
            </div>
          </div>

          <div className="rd-floating-note rd-floating-note-top">
            <span className="rd-floating-note-icon"><BrainCircuit size={17} /></span>
            <span><small>SMART PRACTICE</small><strong>Built around recall</strong></span>
          </div>
          <div className="rd-floating-note rd-floating-note-bottom">
            <span className="rd-floating-note-icon mauve"><Sparkles size={17} /></span>
            <span><small>YOUR NEXT STEP</small><strong>Learn · Practice · Improve</strong></span>
          </div>
        </div>

        <div className="rd-hero-bottom">
          <span className="rd-hero-bottom-label">A learning journey that moves with you</span>
          <nav className="rd-stage-links" aria-label="Explore the learning journey">
            <a href="#how-it-works">01 <span>How it works</span></a>
            <a href="#exams">02 <span>Exam practice</span></a>
            <a href="#plans">03 <span>Membership</span></a>
          </nav>
          <a href="#features" className="rd-scroll-cue">
            SCROLL TO EXPLORE <span aria-hidden="true">↓</span>
          </a>
        </div>
      </section>
    </>
  );
};

export default Hero;
