import { useState } from "react";
import { Link } from "react-router-dom";
import { useLanguage } from "../lib/i18n";
import { ArrowRight, BookOpenCheck, CalendarClock, CheckCircle2, ClipboardCheck, RotateCcw, Target, Timer, TrendingUp } from "lucide-react";

const stages = [
  { number: "01", label: "Build a set", title: "Start with a focused session.", description: "Choose an area and build practice from the questions available in your workspace.", icon: ClipboardCheck },
  { number: "02", label: "Fix your misses", title: "Turn the debrief into a targeted set.", description: "A mock exam shows where answers need another look. Use the lowest-scoring topics to build the next practice set.", icon: Target },
  { number: "03", label: "Follow your plan", title: "Keep the next step clear.", description: "Use recorded activity, saved exam dates and review scheduling to decide what to practise next.", icon: CalendarClock },
];

const sampleSystems = [
  { name: "Renal", correct: "15 / 25", percent: 60 },
  { name: "Respiratory", correct: "16 / 25", percent: 64 },
  { name: "Endocrine", correct: "18 / 25", percent: 72 },
  { name: "Cardiovascular", correct: "19 / 25", percent: 76 },
];

const ExamSimulator = () => {
  const { t } = useLanguage();
  const [activeStage, setActiveStage] = useState(0);
  const [questionCount, setQuestionCount] = useState("20");
  const [studyMode, setStudyMode] = useState("Study");
  const [selectedTopic, setSelectedTopic] = useState("Physiology");
  const current = stages[activeStage];
  const Icon = current.icon;

  return (
    <section className="exam-section rd-exam-section" id="exams">
      <div className="exam-container">
        <div className="exam-heading rd-exam-heading">
          <span className="section-eyebrow">{t("FROM PRACTICE TO PROGRESS")}</span>
          <h2 dir="auto">{t("Walk into exam week")}<span dir="auto">{t(" with a clearer plan.")}</span></h2>
          <p>{t("A useful study cycle is more than a score: practise, understand your misses, then use them to shape the next session.")}</p>
        </div>

        <figure className="rd-night-plate rd-plate-photo">
          <img src="/images/landing-histology-slide.webp" alt="" loading="lazy" decoding="async" width="1000" height="705" />
          <figcaption><span className="rd-plate-kicker">{t("SPECIMEN")}</span><span>{t("Histology slide · H&E stain")}</span></figcaption>
        </figure>

        <div className="rd-exam-flow">
          <div className="rd-exam-flow-nav" role="tablist" aria-label="Study cycle stages">
            {stages.map((stage,index) => {
              const StageIcon = stage.icon;
              return <button type="button" key={stage.number} className={activeStage===index?"is-active":""} aria-selected={activeStage===index} role="tab" onClick={() => setActiveStage(index)}>
                <span>{stage.number}</span><i><StageIcon size={17}/></i><b>{stage.label}</b><ArrowRight className="rd-flow-chevron" size={15}/>
              </button>;
            })}
          </div>

          <div className="exam-preview rd-exam-preview">
            <div className="exam-header">
              <div className="exam-title-area">
                <div className="exam-icon"><Icon size={20} strokeWidth={1.8}/></div>
                <div><span>RECALLDOSE STUDY CYCLE · {current.number}</span><h3>{t(current.title)}</h3></div>
              </div>
              <div className="exam-live"><span/> INTERACTIVE PREVIEW</div>
            </div>

            {activeStage===0 && <div className="rd-exam-config">
              <div className="rd-exam-config-copy"><span className="exam-category">{t("BUILD YOUR SESSION")}</span><h4>{t("Choose what to strengthen.")}</h4><p>{t(current.description)}</p></div>
              <div className="rd-exam-controls">
                <label>{t("Study area")}<select value={selectedTopic} onChange={(event)=>setSelectedTopic(event.target.value)}><option>Physiology</option><option>Anatomy</option><option>Pharmacology</option><option>Pathology</option><option>Biochemistry</option></select></label>
                <label>{t("Question count")}<select value={questionCount} onChange={(event)=>setQuestionCount(event.target.value)}><option value="5">{t("5 questions")}</option><option value="10">{t("10 questions")}</option><option value="20">{t("20 questions")}</option></select></label>
                <label>{t("Practice style")}<select value={studyMode} onChange={(event)=>setStudyMode(event.target.value)}><option>{t("Study")}</option><option>{t("Timed")}</option></select></label>
              </div>
              <div className="rd-exam-config-footer"><span><ClipboardCheck size={15}/> {selectedTopic} · {questionCount} {t("questions")} · {studyMode} {t("mode")}</span><Link to="/exams">{t("Build a real session")} <ArrowRight size={15}/></Link></div>
            </div>}

            {activeStage===1 && <div className="rd-mock-debrief">
              <div className="rd-mock-debrief-head">
                <div><span>{t("ILLUSTRATIVE MOCK EXAM")}</span><b>{t("Sample paper · System breakdown")}</b></div>
                <div className="rd-mock-score"><strong>68%</strong><small>correct</small></div>
              </div>
              <div className="rd-mock-system-list">
                {sampleSystems.map((system) => <div className="rd-mock-system" key={system.name}><span>{system.name}</span><div><i style={{width:system.percent+"%"}}/></div><b>{system.correct}</b></div>)}
              </div>
              <div className="rd-fixit-block">
                <div className="rd-fixit-heading"><span><Target size={16}/> {t("FIX-IT SET")}</span><small>{t("Built from the sample paper's missed topics")}</small></div>
                <div className="rd-fixit-topics"><span>Renal</span><span>Respiratory</span><span>Endocrine</span></div>
                <div className="rd-fixit-actions"><Link to="/mistakes">{t("Open Mistake Bank")} <ArrowRight size={14}/></Link><Link to="/weak-spots">{t("Review weak spots")} <ArrowRight size={14}/></Link></div>
              </div>
              <p className="rd-sample-data-note"><CheckCircle2 size={14}/> Example values only. Real results come from your completed attempts.</p>
            </div>}

            {activeStage===2 && <div className="rd-exam-plan">
              <div className="rd-plan-intro"><span className="rd-plan-calendar"><CalendarClock size={22}/></span><div><small>{t("YOUR NEXT STEP")}</small><h4>{t("Make review manageable.")}</h4><p>{t(current.description)}</p></div></div>
              <div className="rd-plan-timeline">
                <div><span>01</span><b>{t("Today")}</b><p>{t("Complete your Daily Dose.")}</p></div>
                <div><span>02</span><b>{t("Next review")}</b><p>{t("Revisit a topic from saved mistakes.")}</p></div>
                <div><span>03</span><b>{t("Before the exam")}</b><p>{t("Check your progress and practise again.")}</p></div>
              </div>
              <div className="rd-exam-config-footer"><span><BookOpenCheck size={15}/> {t("Your schedule is personal to your saved activity.")}</span><Link to="/review-schedule">{t("Open review schedule")} <ArrowRight size={15}/></Link></div>
            </div>}

            <div className="rd-exam-panel-switch"><button type="button" disabled={activeStage===0} onClick={()=>setActiveStage((value)=>Math.max(0,value-1))}>{t("Previous step")}</button><span>{activeStage+1} / 3</span><button type="button" disabled={activeStage===2} onClick={()=>setActiveStage((value)=>Math.min(2,value+1))}>{t("Next step")} <ArrowRight size={14}/></button></div>
          </div>
        </div>

        <div className="exam-features">
          <div className="exam-feature"><div className="exam-feature-icon"><Timer size={20} strokeWidth={1.7}/></div><div><h3>{t("Focused practice")}</h3><p>{t("Build a study session around a chosen topic and level.")}</p></div></div>
          <div className="exam-feature"><div className="exam-feature-icon"><Target size={20} strokeWidth={1.7}/></div><div><h3>{t("Understand every miss")}</h3><p>{t("Review your answers before choosing what to practise again.")}</p></div></div>
          <div className="exam-feature"><div className="exam-feature-icon"><TrendingUp size={20} strokeWidth={1.7}/></div><div><h3>{t("A next step you can follow")}</h3><p>{t("Connect mistakes, daily practice and your review schedule.")}</p></div></div>
        </div>
        <div className="exam-bottom rd-exam-bottom"><span>{t("Your next session starts with one clear step.")}</span><Link to="/review-schedule">{t("Plan your next review")} <ArrowRight size={15}/></Link></div>
      </div>
    </section>
  );
};

export default ExamSimulator;
