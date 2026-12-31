import SectionScreen from "./landing/SectionScreen";
import { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";

import { useLanguage } from "../lib/i18n";
import { ArrowRight, CalendarDays, Check, FileText, GraduationCap, RotateCcw, ShieldCheck, Target } from "lucide-react";

const journeySteps = [
  { number: "01", label: "Choose your course", eyebrow: "START WITH YOUR STUDY CONTEXT", title: "Your faculty. Your subjects. Your way forward.", description: "Choose the Egyptian university and health-science faculty that match your actual enrolment. Then bring a lecture into your private study workspace.", links: [{ label: "Explore curricula", href: "/curriculum" }, { label: "Upload a lecture", href: "/upload-ocr" }] },
  { number: "02", label: "Set an exam date", eyebrow: "GIVE YOUR REVISION A DESTINATION", title: "Turn the date into a study rhythm.", description: "Save the date you are working towards. RecallDose can connect your planned revision with Daily Dose, saved review activity and topics that need another look.", links: [{ label: "Open Daily Dose", href: "/daily-dose" }, { label: "View review schedule", href: "/review-schedule" }] },
  { number: "03", label: "Practise today's set", eyebrow: "RECALL BEFORE YOU RE-READ", title: "Answer a question. Understand the why.", description: "Use available practice questions or build a focused set from your own learning material. Review your reasoning after you answer.", links: [{ label: "Start exam practice", href: "/exams" }, { label: "Try Medical AI Tutor", href: "/ai-tutor" }] },
  { number: "04", label: "Return to your misses", eyebrow: "LET MISTAKES GUIDE THE NEXT SESSION", title: "The topics you miss come back into focus.", description: "Review recorded mistakes, inspect weak topics and use the next review to strengthen recall. Recall Twin is a transparent study heuristic, not an exam prediction.", links: [{ label: "Open Mistake Bank", href: "/mistakes" }, { label: "Explore Recall Twin", href: "/dr-recall" }] },
];

const subjects = ["Medicine", "Dentistry", "Pharmacy", "Physiotherapy", "Nursing", "Veterinary Medicine", "Applied Health Sciences"];
const questionOptions = [
  { id: "A", label: "β₁ adrenergic receptor", why: "β₁ receptors increase heart rate through sympathetic stimulation; they do not mediate vagal slowing." },
  { id: "B", label: "M₂ muscarinic receptor", why: "Correct. Vagal acetylcholine activates M₂ receptors in the sinoatrial node and slows pacemaker activity." },
  { id: "C", label: "M₃ muscarinic receptor", why: "M₃ receptors mainly mediate smooth-muscle and gland effects. M₂ is the inhibitory cardiac subtype." },
  { id: "D", label: "Nicotinic receptor", why: "Nicotinic receptors act at autonomic ganglia. The sinoatrial node responds to postganglionic acetylcholine at M₂ receptors." },
];

function StagePreview({ step, studyArea, setStudyArea, examDate, setExamDate, daysUntil, selectedAnswer, setSelectedAnswer, activeMiss, setActiveMiss }: {
  step: number;
  studyArea: string;
  setStudyArea: (value: string) => void;
  examDate: string;
  setExamDate: (value: string) => void;
  daysUntil: number;
  selectedAnswer: string | null;
  setSelectedAnswer: (value: string | null) => void;
  activeMiss: string;
  setActiveMiss: (value: string) => void;
}) {
  const { t } = useLanguage();
  if (step === 0) return (
    <div className="rd-journey-screen rd-screen-course">
      <div className="rd-screen-top"><span className="rd-screen-live"><i /> {t("YOUR STUDY SPACE")}</span><span>01 / 04</span></div>
      <div className="rd-screen-course-title">
        <span className="rd-screen-icon"><GraduationCap size={22}/></span>
        <div><small>{t("STUDY PROFILE")}</small><strong>{t("Choose your faculty")}</strong><p>{t("Pick the course you are enrolled in.")}</p></div>
      </div>
      <div className="rd-course-picker">
        {subjects.map((subject) => <button key={subject} type="button" className={studyArea === subject ? "is-selected" : ""} onClick={() => setStudyArea(subject)}><span>{t(subject)}</span>{studyArea === subject && <Check size={15}/>}</button>)}
      </div>
      <div className="rd-screen-upload">
        {/* Step 01's visual: the lecture as a page, with the figure that sits
            inside it, and the SA node picked out on that figure. */}
        <span className="rd-lecture-thumb" aria-hidden="true">
          <span className="rd-lecture-rule rd-lecture-rule--a" />
          <span className="rd-lecture-rule rd-lecture-rule--b" />
          <img src="/landing/anat-heart.png" alt="" loading="lazy" />
          <i className="rd-sa-dot" />
          <b className="rd-sa-label">SA node</b>
        </span>
        <span><strong>{t("Your lecture goes here")}</strong><small>PDF · PPTX · Images · Text</small></span>
        <Link to="/upload-ocr" aria-label="Upload a lecture"><ArrowRight size={17}/></Link>
      </div>
      <div className="rd-screen-foot"><ShieldCheck size={14}/> {t("Your study materials remain private to your account.")}</div>
    </div>
  );

  if (step === 1) return (
    <div className="rd-journey-screen rd-screen-date">
      <div className="rd-screen-top"><span className="rd-screen-live"><i /> {t("YOUR EXAM PLAN")}</span><span>02 / 04</span></div>
      <div className="rd-screen-heading"><span className="rd-screen-icon"><CalendarDays size={22}/></span><div><small>{t("SET YOUR TARGET")}</small><strong>{t("When is your exam?")}</strong><p>{t("Choose a date to focus your preparation.")}</p></div></div>
      <label className="rd-date-control"><span>{t("EXAM DATE")}</span><input type="date" lang="en-GB" value={examDate} min={new Date().toISOString().slice(0,10)} onChange={(event) => setExamDate(event.target.value)}/>{examDate && <em className="rd-date-readable">{new Date(examDate + "T00:00:00").toLocaleDateString("en-GB", { day: "2-digit", month: "long", year: "numeric" })}</em>}</label>
      <div className="rd-countdown-card"><span className="rd-countdown-number">{daysUntil >= 0 ? daysUntil : "—"}</span><span><strong>{daysUntil === 1 ? t("day until your exam") : t("days until your exam")}</strong><small>{daysUntil < 0 ? t("Choose a future date") : t("A clear target for the next study session.")}</small></span><CalendarDays size={25}/></div>
      <div className="rd-date-plan-links"><Link to="/daily-dose">{t("Plan today's dose")} <ArrowRight size={14}/></Link><Link to="/review-schedule">{t("Open review schedule")} <ArrowRight size={14}/></Link></div>
      <div className="rd-screen-foot"><ShieldCheck size={14}/> {t("Your date is a planning aid, not a guarantee of readiness.")}</div>
    </div>
  );

  if (step === 2) return (
    <div className="rd-journey-screen rd-screen-question">
      <div className="rd-screen-top"><span className="rd-screen-live"><i /> {t("SAMPLE QUESTION")}</span><span>03 / 04</span></div>
      <div className="rd-screen-question-meta"><span>{t("PHYSIOLOGY")}</span><span>{t("ACTIVE RECALL")}</span></div>
      <h4>Which receptor directly mediates vagal slowing at the sinoatrial node?</h4>
      <div className="rd-screen-options">
        {questionOptions.map((option) => {
          const chosen = selectedAnswer === option.id;
          return <button type="button" key={option.id} onClick={() => setSelectedAnswer(option.id)} className={chosen ? (option.id === "B" ? "is-right" : "is-wrong") : ""}><b>{option.id}</b><span>{option.label}</span>{chosen && (option.id === "B" ? <Check size={16}/> : <RotateCcw size={15}/>)}</button>;
        })}
      </div>
      {selectedAnswer && <div className={"rd-screen-explanation " + (selectedAnswer === "B" ? "is-correct" : "is-review")} role="status" aria-live="polite"><strong>{selectedAnswer === "B" ? t("Correct. M₂ muscarinic.") : t("Not quite. Review the pathway.")}</strong><p>{t("Vagal postganglionic fibres release acetylcholine, which acts on M₂ receptors in the sinoatrial node and slows pacemaker activity.")}</p></div>}
      <div className="rd-screen-foot"><span>{t("Educational sample only · not a live student result")}</span><button type="button" onClick={() => setSelectedAnswer(null)}>{t("Reset question")} <RotateCcw size={13}/></button></div>
    </div>
  );

  const misses = [
    { topic: "Renal physiology", status: "Review again", note: "Revisit the concept and try another retrieval check." },
    { topic: "Pharmacology", status: "Practise", note: "Work through a fresh question and compare the mechanisms." },
    { topic: "Cardiovascular anatomy", status: "Keep fresh", note: "A short spaced review can help maintain recall." },
  ];
  const current = misses.find((item) => item.topic === activeMiss) ?? misses[0];
  return (
    <div className="rd-journey-screen rd-screen-misses">
      <div className="rd-screen-top"><span className="rd-screen-live"><i /> {t("REVIEW YOUR MISSES")}</span><span>04 / 04</span></div>
      <div className="rd-screen-heading"><span className="rd-screen-icon"><Target size={22}/></span><div><small>{t("ILLUSTRATIVE REVIEW")}</small><strong dir="auto">{t("What needs another look?")}</strong><p>{t("Example review topics, not account data.")}</p></div></div>
      <div className="rd-miss-list">
        {misses.map((item, index) => <button key={item.topic} type="button" className={activeMiss === item.topic ? "is-active" : ""} onClick={() => setActiveMiss(item.topic)}><span className={"rd-miss-number miss-" + index}>0{index+1}</span><span><strong>{t(item.topic)}</strong><small>{t(item.status)}</small></span><ArrowRight size={15}/></button>)}
      </div>
      <div className="rd-miss-detail"><b>{t(current.topic)}</b><p>{t(current.note)}</p></div>
      <div className="rd-date-plan-links"><Link to="/mistakes">{t("Open Mistake Bank")} <ArrowRight size={14}/></Link><Link to="/weak-spots">{t("View weak spots")} <ArrowRight size={14}/></Link></div>
      <div className="rd-screen-foot"><ShieldCheck size={14}/> {t("Only topics recorded in your account appear in your real review tools.")}</div>
    </div>
  );
}

const LearningJourney = () => {
  const { t } = useLanguage();
  const sectionRef = useRef<HTMLElement>(null);
  const stepRefs = useRef<Array<HTMLElement | null>>([]);
  const [activeStep, setActiveStep] = useState(0);
  const [studyArea, setStudyArea] = useState("Medicine");
  const [examDate, setExamDate] = useState(() => {
    const date = new Date();
    date.setDate(date.getDate() + 14);
    return date.toISOString().slice(0, 10);
  });
  const [selectedAnswer, setSelectedAnswer] = useState<string | null>(null);
  const [activeMiss, setActiveMiss] = useState("Renal physiology");

  const daysUntil = useMemo(() => {
    if (!examDate) return -1;
    const exam = new Date(examDate + "T00:00:00");
    const today = new Date();
    today.setHours(0,0,0,0);
    return Math.ceil((exam.getTime() - today.getTime()) / 86400000);
  }, [examDate]);

  useEffect(() => {
    const section = sectionRef.current;
    if (!section) return;
    const observer = new IntersectionObserver((entries) => {
      const visible = entries.filter((entry) => entry.isIntersecting).sort((a,b) => b.intersectionRatio-a.intersectionRatio)[0];
      if (visible) {
        const index = Number((visible.target as HTMLElement).dataset.stepIndex);
        if (Number.isInteger(index)) setActiveStep(index);
      }
    }, { rootMargin: "-28% 0px -38% 0px", threshold: [0.1,0.3,0.55,0.8] });
    stepRefs.current.forEach((step) => step && observer.observe(step));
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
          <span className="rd-section-kicker"><Target size={14}/> {t("A STUDY FLOW THAT CONNECTS")}</span>
          <h2>{t("Study to a date.")}<span className="rd-gradient-ink">{t(" Not to a pile.")}</span></h2>
          <p>{t("Choose your course, set a target, practise what matters today, then bring the misses back for another review.")}</p>
        </div>
        <div className="rd-journey-layout">
          <aside className="rd-journey-sticky">
            <div className="rd-journey-sticky-top"><span>{t("YOUR LEARNING PATH")}</span><strong>{t("Jump to a stage")}</strong></div>
            <div className="rd-journey-nav" role="tablist" aria-label="Learning journey stages">
              {journeySteps.map((step,index) => <button type="button" role="tab" aria-selected={activeStep===index} className={activeStep===index?"is-active":""} key={step.number} onClick={() => jumpToStep(index)}><span>{step.number}</span><b>{t(step.label)}</b><i aria-hidden="true"/></button>)}
            </div>
            <div className="rd-journey-sticky-foot"><span className="rd-journey-pulse"/> {t("Built around your learning material and recall.")}</div>
          </aside>
          <div className="rd-journey-steps">
            {journeySteps.map((step,index) => <article className={"rd-journey-step "+(activeStep===index?"is-active":"")} key={step.number} data-step-index={index} ref={(node) => { stepRefs.current[index]=node; }}>
              <div className="rd-journey-step-copy">
                <span className="rd-journey-step-kicker">{t(step.eyebrow)}</span>
                <span className="rd-journey-step-number">{step.number}</span>
                <h3>{t(step.title)}</h3>
                <p>{t(step.description)}</p>
                <div className="rd-journey-step-links">{step.links.map((link)=><Link to={link.href} key={link.href}>{t(link.label)}<ArrowRight size={14}/></Link>)}</div>
              </div>
              <div className="rd-journey-step-visual"><StagePreview step={index} studyArea={studyArea} setStudyArea={setStudyArea} examDate={examDate} setExamDate={setExamDate} daysUntil={daysUntil} selectedAnswer={selectedAnswer} setSelectedAnswer={setSelectedAnswer} activeMiss={activeMiss} setActiveMiss={setActiveMiss}/></div>
            </article>)}
          </div>
        <SectionScreen src="/landing/shot-review-schedule.png" alt="The review schedule: unresolved mistakes queued to come back at the right time." />
        </div>
      </div>
    </section>
  );
};

export default LearningJourney;
