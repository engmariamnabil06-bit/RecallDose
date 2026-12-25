import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import {
  ArrowRight,
  BookOpen,
  BrainCircuit,
  Check,
  FileText,
  GraduationCap,
  Lightbulb,
  ScanText,
  Target,
} from "lucide-react";

const journeySteps = [
  {
    number: "01",
    label: "Bring your material",
    kicker: "START WITH YOUR LECTURE",
    title: "Your course material becomes a place to begin.",
    description: "Upload supported lecture files, review the extracted text, then keep your notes and study material together instead of scattering them across apps.",
    links: [
      { label: "Upload & OCR", href: "/upload-ocr" },
      { label: "Study workspace", href: "/study-tools" },
    ],
  },
  {
    number: "02",
    label: "Learn & practise",
    kicker: "TURN READING INTO RECALL",
    title: "Move from understanding to active practice.",
    description: "Use specialist medical AI study modes, lecture-grounded questions, oral-exam practice and exam-style question sets to work with the material—not just reread it.",
    links: [
      { label: "Medical AI Tutor", href: "/ai-tutor" },
      { label: "Lecture AI", href: "/advanced-tutor" },
      { label: "Exam practice", href: "/exams" },
    ],
  },
  {
    number: "03",
    label: "Review what matters",
    kicker: "MAKE EACH SESSION COUNT",
    title: "Your mistakes help shape what comes next.",
    description: "Use Recall Twin, Mistake Bank, weak-spot insights and review scheduling to return to topics that need more attention and keep your progress visible.",
    links: [
      { label: "Recall Twin", href: "/dr-recall" },
      { label: "Mistake Bank", href: "/mistakes" },
      { label: "Review schedule", href: "/review-schedule" },
    ],
  },
];

const JourneyPreview = ({ activeStep }: { activeStep: number }) => {
  if (activeStep === 0) {
    return (
      <div className="rd-preview-window rd-preview-upload">
        <div className="rd-preview-window-bar"><span /><span /><span /><b>YOUR STUDY MATERIAL</b></div>
        <div className="rd-preview-upload-body">
          <div className="rd-preview-file-icon"><FileText size={25} /></div>
          <div className="rd-preview-file-copy">
            <strong>Cardiovascular physiology.pdf</strong>
            <small>Lecture document · Ready to review</small>
          </div>
          <span className="rd-preview-check"><Check size={15} /> READY</span>
        </div>
        <div className="rd-preview-extract">
          <div className="rd-preview-extract-head"><ScanText size={16} /> TEXT EXTRACTION</div>
          <span className="rd-preview-line long" /><span className="rd-preview-line" /><span className="rd-preview-line medium" />
          <span className="rd-preview-line short" />
        </div>
        <div className="rd-preview-chip-row"><span>PDF</span><span>Lecture notes</span><span>Study workspace</span></div>
        <div className="rd-preview-bottom"><BookOpen size={15} /> Your source material stays at the centre of the workflow.</div>
      </div>
    );
  }

  if (activeStep === 1) {
    return (
      <div className="rd-preview-window rd-preview-ai">
        <div className="rd-preview-window-bar"><span /><span /><span /><b>MEDICAL AI STUDY</b></div>
        <div className="rd-preview-ai-context"><span className="rd-preview-ai-avatar"><BrainCircuit size={17} /></span><div><strong>Study assistant</strong><small>Working with your study context</small></div><span className="rd-preview-ai-status">READY</span></div>
        <div className="rd-preview-prompt">Explain why vagal activity slows the sinoatrial node.</div>
        <div className="rd-preview-answer">
          <span className="rd-preview-answer-kicker"><Lightbulb size={14} /> STEP-BY-STEP EXPLANATION</span>
          <p>Trace the signal from the vagus nerve to the cardiac pacemaker, then check your understanding with a fresh question.</p>
          <div className="rd-preview-answer-tags"><span>Understand</span><span>Apply</span><span>Recall</span></div>
        </div>
        <div className="rd-preview-compose"><span>Ask about your topic…</span><span><ArrowRight size={14} /></span></div>
      </div>
    );
  }

  return (
    <div className="rd-preview-window rd-preview-review">
      <div className="rd-preview-window-bar"><span /><span /><span /><b>YOUR NEXT REVIEW</b></div>
      <div className="rd-preview-review-head"><div><small>RECALL INSIGHTS</small><strong>Focus your next session</strong></div><span className="rd-preview-review-icon"><Target size={19} /></span></div>
      <div className="rd-preview-review-row"><span><i className="lavender" /> Renal physiology</span><b>Review again</b></div>
      <div className="rd-preview-review-row"><span><i className="mauve" /> Pharmacology</span><b>Practice</b></div>
      <div className="rd-preview-review-row"><span><i className="soft" /> Anatomy</span><b>Keep it fresh</b></div>
      <div className="rd-preview-review-foot"><GraduationCap size={15} /> Mistakes, weak spots and review activity stay connected.</div>
    </div>
  );
};

const LearningJourney = () => {
  const sectionRef = useRef<HTMLElement>(null);
  const stepRefs = useRef<Array<HTMLElement | null>>([]);
  const [activeStep, setActiveStep] = useState(0);

  useEffect(() => {
    const section = sectionRef.current;
    if (!section) return;

    const observer = new IntersectionObserver((entries) => {
      const visible = entries
        .filter((entry) => entry.isIntersecting)
        .sort((a, b) => b.intersectionRatio - a.intersectionRatio)[0];

      if (visible) {
        const index = Number((visible.target as HTMLElement).dataset.stepIndex);
        if (Number.isInteger(index)) setActiveStep(index);
      }
    }, {
      rootMargin: "-28% 0px -38% 0px",
      threshold: [0.1, 0.3, 0.55, 0.8],
    });

    stepRefs.current.forEach((step) => {
      if (step) observer.observe(step);
    });

    return () => observer.disconnect();
  }, []);

  const jumpToStep = (index: number) => {
    const step = stepRefs.current[index];
    if (!step) return;
    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    step.scrollIntoView({ behavior: reduceMotion ? "auto" : "smooth", block: "center" });
  };

  return (
    <section className="rd-journey-section" id="how-it-works" ref={sectionRef}>
      <div className="rd-journey-inner">
        <div className="rd-journey-heading">
          <span className="rd-section-kicker"><Target size={14} /> A STUDY FLOW THAT CONNECTS</span>
          <h2>
            Not another pile of notes.
            <span className="rd-gradient-ink"> A clearer way forward.</span>
          </h2>
          <p>
            Move through a simple cycle: bring in what you study, practise what you
            understand, and return to what still needs work.
          </p>
        </div>

        <div className="rd-journey-layout">
          <aside className="rd-journey-sticky">
            <div className="rd-journey-sticky-top">
              <span>YOUR LEARNING PATH</span>
              <strong>Follow the flow</strong>
            </div>
            <div className="rd-journey-nav" role="tablist" aria-label="Learning journey stages">
              {journeySteps.map((step, index) => (
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeStep === index}
                  className={activeStep === index ? "is-active" : ""}
                  key={step.number}
                  onClick={() => jumpToStep(index)}
                >
                  <span>{step.number}</span>
                  <b>{step.label}</b>
                  <i aria-hidden="true" />
                </button>
              ))}
            </div>
            <div className="rd-journey-sticky-foot">
              <span className="rd-journey-pulse" />
              Built around your material and recall.
            </div>
          </aside>

          <div className="rd-journey-steps">
            {journeySteps.map((step, index) => (
              <article
                className={"rd-journey-step " + (activeStep === index ? "is-active" : "")}
                key={step.number}
                data-step-index={index}
                ref={(node) => { stepRefs.current[index] = node; }}
              >
                <div className="rd-journey-step-copy">
                  <span className="rd-journey-step-kicker">{step.kicker}</span>
                  <span className="rd-journey-step-number">{step.number}</span>
                  <h3>{step.title}</h3>
                  <p>{step.description}</p>
                  <div className="rd-journey-step-links">
                    {step.links.map((link) => (
                      <Link to={link.href} key={link.href}>{link.label} <ArrowRight size={14} /></Link>
                    ))}
                  </div>
                </div>
                <div className="rd-journey-step-visual">
                  <JourneyPreview activeStep={index} />
                </div>
              </article>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
};

export default LearningJourney;
