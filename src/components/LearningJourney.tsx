import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import {
  ArrowRight,
  BookOpen,
  BrainCircuit,
  CalendarDays,
  Check,
  ClipboardCheck,
  FileText,
  GraduationCap,
  Lightbulb,
  ScanText,
  Target,
} from "lucide-react";

const journeySteps = [
  {
    number: "01",
    label: "Set your study context",
    kicker: "START WITH YOUR FACULTY + MATERIAL",
    title: "Begin with the course you're actually studying.",
    description: "Choose your Egyptian university, faculty and study area, then bring your lecture into one workspace. Your own course material stays at the centre of revision.",
    links: [
      { label: "Choose your curriculum", href: "/curriculum" },
      { label: "Upload a lecture", href: "/upload-ocr" },
    ],
  },
  {
    number: "02",
    label: "Plan around your exam",
    kicker: "YOUR NEXT DATE, YOUR NEXT PRIORITY",
    title: "Turn the exam date into a practical study path.",
    description: "Save upcoming exam dates and use Daily Dose, weak-spot insights and your review schedule to keep the next study session focused.",
    links: [
      { label: "Open Daily Dose", href: "/daily-dose" },
      { label: "Review schedule", href: "/review-schedule" },
    ],
  },
  {
    number: "03",
    label: "Practise and understand",
    kicker: "ACTIVE RECALL + AI STUDY SUPPORT",
    title: "Answer first. Understand the reasoning next.",
    description: "Practise questions, build lecture-based exams, ask specialist study questions and rehearse an oral exam using your own learning context.",
    links: [
      { label: "Exam practice", href: "/exams" },
      { label: "Medical AI Tutor", href: "/ai-tutor" },
      { label: "AI Oral Exam", href: "/oral-exam" },
    ],
  },
  {
    number: "04",
    label: "Return to every miss",
    kicker: "LET YOUR MISTAKES SHAPE THE NEXT SESSION",
    title: "A missed question becomes a useful next step.",
    description: "Review incorrect answers, repeated mistakes and topics that need another retrieval check. Recall Twin uses saved study activity as a transparent learning heuristic—not an exam or clinical prediction.",
    links: [
      { label: "Mistake Bank", href: "/mistakes" },
      { label: "Recall Twin", href: "/dr-recall" },
      { label: "Plan another review", href: "/review-schedule" },
    ],
  },
];

const JourneyPreview = ({ activeStep }: { activeStep: number }) => {
  if (activeStep === 0) {
    return (
      <div className="rd-preview-window rd-preview-upload">
        <div className="rd-preview-window-bar"><span /><span /><span /><b>YOUR STUDY CONTEXT</b></div>
        <div className="rd-preview-academic">
          <span className="rd-preview-academic-icon"><GraduationCap size={22}/></span>
          <div><small>STUDY PROFILE</small><strong>University · Faculty · Subject</strong><span>Choose the course context you actually follow.</span></div>
        </div>
        <div className="rd-preview-upload-body">
          <div className="rd-preview-file-icon"><FileText size={25} /></div>
          <div className="rd-preview-file-copy"><strong>Cardiovascular physiology.pdf</strong><small>Lecture document · Ready to review</small></div>
          <span className="rd-preview-check"><Check size={15} /> READY</span>
        </div>
        <div className="rd-preview-extract">
          <div className="rd-preview-extract-head"><ScanText size={16} /> TEXT EXTRACTION</div>
          <span className="rd-preview-line long" /><span className="rd-preview-line" /><span className="rd-preview-line medium" /><span className="rd-preview-line short" />
        </div>
        <div className="rd-preview-chip-row"><span>PDF</span><span>Lecture notes</span><span>Study workspace</span></div>
        <div className="rd-preview-bottom"><BookOpen size={15} /> Your material stays at the centre of the workflow.</div>
      </div>
    );
  }

  if (activeStep === 1) {
    return (
      <div className="rd-preview-window rd-preview-exam-date">
        <div className="rd-preview-window-bar"><span /><span /><span /><b>EXAMPLE EXAM PLAN</b></div>
        <div className="rd-preview-date-heading">
          <div><small>SAMPLE EXAM DATE</small><strong>Build toward your date.</strong></div>
          <span><CalendarDays size={20}/></span>
        </div>
        <div className="rd-preview-calendar">
          <div><small>JAN</small><strong>24</strong><span>EXAM DAY</span></div>
          <div className="rd-preview-calendar-copy"><b>Pharmacology</b><span>Saved exam date</span><i><span/></i><small>Study sessions planned around the date</small></div>
        </div>
        <div className="rd-preview-dose">
          <span><ClipboardCheck size={16}/> TODAY'S DAILY DOSE</span>
          <strong>Review a weak topic</strong>
          <p>Start with what your recorded practice says needs attention.</p>
        </div>
        <div className="rd-preview-chip-row"><span>Exam date</span><span>Daily Dose</span><span>Review schedule</span></div>
      </div>
    );
  }

  if (activeStep === 2) {
    return (
      <div className="rd-preview-window rd-preview-ai">
        <div className="rd-preview-window-bar"><span /><span /><span /><b>QUESTION PRACTICE PREVIEW</b></div>
        <div className="rd-preview-ai-context"><span className="rd-preview-ai-avatar"><BrainCircuit size={17} /></span><div><strong>Medical study</strong><small>Questions from your chosen topic</small></div><span className="rd-preview-ai-status">PRACTICE</span></div>
        <div className="rd-preview-prompt">Which receptor mediates vagal slowing at the sinoatrial node?</div>
        <div className="rd-preview-answer">
          <span className="rd-preview-answer-kicker"><Lightbulb size={14} /> CHECK YOUR REASONING</span>
          <div className="rd-preview-choice"><b>A</b><span>Beta-1 adrenergic</span></div>
          <div className="rd-preview-choice is-correct"><b>B</b><span>M2 muscarinic</span><Check size={13}/></div>
          <div className="rd-preview-choice"><b>C</b><span>M3 muscarinic</span></div>
          <div className="rd-preview-answer-tags"><span>Understand</span><span>Apply</span><span>Recall</span></div>
        </div>
        <div className="rd-preview-compose"><span>Explain why this answer is correct…</span><span><ArrowRight size={14} /></span></div>
      </div>
    );
  }

  return (
    <div className="rd-preview-window rd-preview-review">
      <div className="rd-preview-window-bar"><span /><span /><span /><b>YOUR NEXT REVIEW</b></div>
      <div className="rd-preview-review-head"><div><small>EXAMPLE RECALL INSIGHTS</small><strong>Focus your next session</strong></div><span className="rd-preview-review-icon"><Target size={19} /></span></div>
      <div className="rd-preview-review-row"><span><i className="lavender" /> Renal physiology</span><b>Review again</b></div>
      <div className="rd-preview-review-row"><span><i className="mauve" /> Pharmacology</span><b>Practice</b></div>
      <div className="rd-preview-review-row"><span><i className="soft" /> Anatomy</span><b>Keep it fresh</b></div>
      <div className="rd-preview-review-foot"><GraduationCap size={15} /> Saved mistakes guide another retrieval check.</div>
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
