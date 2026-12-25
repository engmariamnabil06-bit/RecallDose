import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowLeftRight, ArrowRight, Check, Clock3, Mic, Play, RotateCcw, ShieldCheck, Stethoscope } from "lucide-react";

type Language = "en" | "ar";
type StepStatus = "not-started" | "done" | "review";

const copy = {
  en: {
    eyebrow: "CLINICAL COMMUNICATION · SAMPLE STATION",
    title: "Practise saying the right thing, clearly.",
    prompt: "Before beginning an examination, how would you introduce yourself and confirm the patient's identity?",
    helper: "A short rehearsal prompt. Use the Oral Exam workspace for a real AI-marked session.",
    steps: ["Introduce yourself and your role", "Confirm the patient's identity", "Explain the next step and ask permission"],
    guidance: "A good opening is clear, respectful and gives the patient a chance to ask questions.",
    language: "English",
  },
  ar: {
    eyebrow: "التواصل الإكلينيكي · محطة تدريب تجريبية",
    title: "اتدرّبي على شرح خطواتك بثقة.",
    prompt: "قبل بدء الفحص، هتعرّفي نفسك إزاي وتتأكدي من هوية المريض؟",
    helper: "سؤال تدريب قصير. استخدمي مساحة الامتحان الشفوي لجلسة حقيقية مع تصحيح بالذكاء الاصطناعي.",
    steps: ["عرّفي بنفسك ودورك", "تأكدي من هوية المريض", "اشرحي الخطوة التالية واطلبي الإذن"],
    guidance: "البداية الجيدة تكون واضحة ومحترمة وتدي المريض فرصة يسأل.",
    language: "العربية",
  },
};

const ClinicalPracticePreview = () => {
  const [language, setLanguage] = useState<Language>("en");
  const [stepStatus, setStepStatus] = useState<StepStatus[]>(["not-started", "not-started", "not-started"]);
  const [seconds, setSeconds] = useState(7 * 60);
  const [running, setRunning] = useState(false);
  const [showGuidance, setShowGuidance] = useState(false);
  const current = copy[language];
  const completeCount = useMemo(() => stepStatus.filter((item) => item === "done").length, [stepStatus]);

  useEffect(() => {
    if (!running || seconds <= 0) return;
    const timer = window.setInterval(() => setSeconds((value) => Math.max(0, value - 1)), 1000);
    return () => window.clearInterval(timer);
  }, [running, seconds]);

  useEffect(() => {
    if (seconds === 0) setRunning(false);
  }, [seconds]);

  const time = `${String(Math.floor(seconds / 60)).padStart(2, "0")}:${String(seconds % 60).padStart(2, "0")}`;
  const updateStep = (index: number) => setStepStatus((currentStatus) => currentStatus.map((status, i) => i === index ? status === "done" ? "review" : status === "review" ? "not-started" : "done" : status));

  return (
    <section className="rd-clinical-section" id="clinical-practice">
      <div className="rd-clinical-inner">
        <div className="rd-clinical-copy">
          <span className="rd-section-kicker"><Stethoscope size={15}/> PRACTISE BEFORE THE REAL EXAM</span>
          <h2>Rehearse your reasoning.<span className="rd-gradient-ink"> Then say it out loud.</span></h2>
          <p>RecallDose brings together AI Oral Exam, lecture-grounded study and question practice. Prepare an answer, explain your reasoning and review what needs another attempt.</p>
          <div className="rd-clinical-links">
            <Link to="/oral-exam">Open AI Oral Exam <ArrowRight size={15}/></Link>
            <Link to="/advanced-tutor">Study from your lecture <ArrowRight size={15}/></Link>
          </div>
          <div className="rd-clinical-disclaimer"><ShieldCheck size={15}/> Educational rehearsal only. This sample is not a clinical protocol or a real assessment.</div>
        </div>

        <div className="rd-station-card">
          <div className="rd-station-top">
            <div className="rd-station-brand"><span><Mic size={17}/></span><div><b>RECALLDOSE ORAL PRACTICE</b><small>INTERACTIVE PREVIEW · NOT A LIVE SESSION</small></div></div>
            <div className="rd-station-switch" aria-label="Practice language">
              <button type="button" className={language === "en" ? "is-active" : ""} aria-pressed={language === "en"} onClick={() => setLanguage("en")}>EN</button>
              <button type="button" className={language === "ar" ? "is-active" : ""} aria-pressed={language === "ar"} onClick={() => setLanguage("ar")}>عربي</button>
            </div>
          </div>

          <div className="rd-station-meta"><span>{current.eyebrow}</span><span>STATION 01 / 03</span></div>
          <h3 dir={language === "ar" ? "rtl" : "ltr"}>{current.prompt}</h3>
          <p className="rd-station-helper" dir={language === "ar" ? "rtl" : "ltr"}>{current.helper}</p>

          <div className="rd-station-progress"><span style={{ width: (completeCount / 3 * 100) + "%" }}/></div>
          <div className="rd-station-checklist">
            {current.steps.map((step, index) => (
              <button key={step} type="button" onClick={() => updateStep(index)} className={stepStatus[index] === "done" ? "is-done" : stepStatus[index] === "review" ? "needs-review" : ""}>
                <span className="rd-station-step-index">0{index + 1}</span>
                <b dir={language === "ar" ? "rtl" : "ltr"}>{step}</b>
                <span className="rd-station-step-state">{stepStatus[index] === "done" ? <Check size={14}/> : stepStatus[index] === "review" ? "Review" : "Mark done"}</span>
              </button>
            ))}
          </div>

          <div className="rd-station-bottom">
            <div className="rd-station-timer"><Clock3 size={15}/><strong>{time}</strong><small>station timer</small></div>
            <div className="rd-station-actions">
              <button type="button" className="rd-station-reset" onClick={() => { setSeconds(420); setRunning(false); setStepStatus(["not-started", "not-started", "not-started"]); setShowGuidance(false); }}><RotateCcw size={14}/> Reset</button>
              <button type="button" className="rd-station-start" onClick={() => setRunning((value) => !value)} disabled={seconds === 0}>{running ? "Pause" : <><Play size={14}/> Start timer</>}</button>
            </div>
          </div>
          <button type="button" className="rd-station-guidance-toggle" aria-expanded={showGuidance} onClick={() => setShowGuidance((value) => !value)}>{showGuidance ? "Hide guidance" : "Show practice guidance"} <ArrowRight size={13}/></button>
          {showGuidance && <div className="rd-station-guidance" dir={language === "ar" ? "rtl" : "ltr"}>{current.guidance}</div>}
        </div>
      </div>
    </section>
  );
};

export default ClinicalPracticePreview;
