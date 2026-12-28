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
          <span className="section-eyebrow">FROM PRACTICE TO PROGRESS</span>
          <h2 dir="auto">Walk into exam week<span dir="auto"> with a clearer plan.</span></h2>
          <p>A useful study cycle is more than a score: practise, understand your misses, then use them to shape the next session.</p>
        </div>

        <figure className="rd-night-plate rd-plate-photo">
          <img src="/images/landing-histology-slide.jpg" alt="" loading="lazy" decoding="async" />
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
                <div><span>RECALLDOSE STUDY CYCLE · {current.number}</span><h3>{current.title}</h3></div>
              </div>
              <div className="exam-live"><span/> INTERACTIVE PREVIEW</div>
            </div>

            {activeStage===0 && <div className="rd-exam-config">
              <div className="rd-exam-config-copy"><span className="exam-category">BUILD YOUR SESSION</span><h4>Choose what to strengthen.</h4><p>{current.description}</p></div>
              <div className="rd-exam-controls">
                <label>Study area<select value={selectedTopic} onChange={(event)=>setSelectedTopic(event.target.value)}><option>Physiology</option><option>Anatomy</option><option>Pharmacology</option><option>Pathology</option><option>Biochemistry</option></select></label>
                <label>Question count<select value={questionCount} onChange={(event)=>setQuestionCount(event.target.value)}><option value="5">5 questions</option><option value="10">10 questions</option><option value="20">20 questions</option></select></label>
                <label>Practice style<select value={studyMode} onChange={(event)=>setStudyMode(event.target.value)}><option>Study</option><option>Timed</option></select></label>
              </div>
              <div className="rd-exam-config-footer"><span><ClipboardCheck size={15}/> {selectedTopic} · {questionCount} questions · {studyMode} mode</span><Link to="/exams">Build a real session <ArrowRight size={15}/></Link></div>
            </div>}

            {activeStage===1 && <div className="rd-mock-debrief">
              <div className="rd-mock-debrief-head">
                <div><span>ILLUSTRATIVE MOCK EXAM</span><b>Sample paper · System breakdown</b></div>
                <div className="rd-mock-score"><strong>68%</strong><small>correct</small></div>
              </div>
              <div className="rd-mock-system-list">
                {sampleSystems.map((system) => <div className="rd-mock-system" key={system.name}><span>{system.name}</span><div><i style={{width:system.percent+"%"}}/></div><b>{system.correct}</b></div>)}
              </div>
              <div className="rd-fixit-block">
                <div className="rd-fixit-heading"><span><Target size={16}/> FIX-IT SET</span><small>Built from the sample paper's missed topics</small></div>
                <div className="rd-fixit-topics"><span>Renal</span><span>Respiratory</span><span>Endocrine</span></div>
                <div className="rd-fixit-actions"><Link to="/mistakes">Open Mistake Bank <ArrowRight size={14}/></Link><Link to="/weak-spots">Review weak spots <ArrowRight size={14}/></Link></div>
              </div>
              <p className="rd-sample-data-note"><CheckCircle2 size={14}/> Example values only. Real results come from your completed attempts.</p>
            </div>}

            {activeStage===2 && <div className="rd-exam-plan">
              <div className="rd-plan-intro"><span className="rd-plan-calendar"><CalendarClock size={22}/></span><div><small>YOUR NEXT STEP</small><h4>Make review manageable.</h4><p>{current.description}</p></div></div>
              <div className="rd-plan-timeline">
                <div><span>01</span><b>Today</b><p>Complete your Daily Dose.</p></div>
                <div><span>02</span><b>Next review</b><p>Revisit a topic from saved mistakes.</p></div>
                <div><span>03</span><b>Before the exam</b><p>Check your progress and practise again.</p></div>
              </div>
              <div className="rd-exam-config-footer"><span><BookOpenCheck size={15}/> Your schedule is personal to your saved activity.</span><Link to="/review-schedule">Open review schedule <ArrowRight size={15}/></Link></div>
            </div>}

            <div className="rd-exam-panel-switch"><button type="button" disabled={activeStage===0} onClick={()=>setActiveStage((value)=>Math.max(0,value-1))}>Previous step</button><span>{activeStage+1} / 3</span><button type="button" disabled={activeStage===2} onClick={()=>setActiveStage((value)=>Math.min(2,value+1))}>Next step <ArrowRight size={14}/></button></div>
          </div>
        </div>

        <div className="exam-features">
          <div className="exam-feature"><div className="exam-feature-icon"><Timer size={20} strokeWidth={1.7}/></div><div><h3>Focused practice</h3><p>Build a study session around a chosen topic and level.</p></div></div>
          <div className="exam-feature"><div className="exam-feature-icon"><Target size={20} strokeWidth={1.7}/></div><div><h3>Understand every miss</h3><p>Review your answers before choosing what to practise again.</p></div></div>
          <div className="exam-feature"><div className="exam-feature-icon"><TrendingUp size={20} strokeWidth={1.7}/></div><div><h3>A next step you can follow</h3><p>Connect mistakes, daily practice and your review schedule.</p></div></div>
        </div>
        <div className="exam-bottom rd-exam-bottom"><span>Your next session starts with one clear step.</span><Link to="/review-schedule">Plan your next review <ArrowRight size={15}/></Link></div>
      </div>
    </section>
  );
};

export default ExamSimulator;
