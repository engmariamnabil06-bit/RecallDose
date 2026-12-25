import { useState } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, BookOpenCheck, CalendarClock, Check, ClipboardCheck, RotateCcw, Target, Timer, TrendingUp } from "lucide-react";

const stages = [
  { number: "01", label: "Practise", title: "Start with a focused set.", description: "Choose the area you want to work on and build a practice session from the questions available in your workspace.", icon: ClipboardCheck },
  { number: "02", label: "Fix your misses", title: "Understand what went wrong.", description: "Review incorrect answers, read the explanation and return to the concept that needs another retrieval check.", icon: Target },
  { number: "03", label: "Plan the next review", title: "Keep the next step clear.", description: "Use your recorded activity, saved exam dates and review schedule to decide what to practise next.", icon: CalendarClock },
];

const ExamSimulator = () => {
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
          <h2>Walk into exam week<span> with a clearer plan.</span></h2>
          <p>A useful study cycle is more than a score: practise, understand your misses, then use them to shape the next session.</p>
        </div>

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
            <div className="exam-preview-glow"/>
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

            {activeStage===1 && <div className="rd-exam-review">
              <div className="rd-review-sample-label"><span>ILLUSTRATIVE REVIEW</span><small>Example topics only · not live student analytics</small></div>
              <div className="rd-review-sample-grid">
                <div className="rd-review-score"><span>FOCUS NEXT</span><strong>Review</strong><small>Understand the reason behind each miss.</small></div>
                <div className="rd-review-topic-list">
                  <div><span><i/> Renal physiology</span><b>Revisit</b></div>
                  <div><span><i/> Drug mechanisms</span><b>Practise</b></div>
                  <div><span><i/> Cell signalling</span><b>Review</b></div>
                </div>
              </div>
              <div className="rd-exam-config-footer"><span><RotateCcw size={15}/> Your real list uses your recorded answers.</span><Link to="/mistakes">Open Mistake Bank <ArrowRight size={15}/></Link></div>
            </div>}

            {activeStage===2 && <div className="rd-exam-plan">
              <div className="rd-plan-intro"><span className="rd-plan-calendar"><CalendarClock size={22}/></span><div><small>YOUR NEXT STEP</small><h4>Make review manageable.</h4><p>{current.description}</p></div></div>
              <div className="rd-plan-timeline">
                <div><span>01</span><b>Today</b><p>Complete your Daily Dose.</p></div>
                <div><span>02</span><b>Next review</b><p>Revisit a topic from your saved mistakes.</p></div>
                <div><span>03</span><b>Before the exam</b><p>Check your progress and practise again.</p></div>
              </div>
              <div className="rd-exam-config-footer"><span><BookOpenCheck size={15}/> Your schedule is personal to your saved study activity.</span><Link to="/review-schedule">Open review schedule <ArrowRight size={15}/></Link></div>
            </div>}

            <div className="rd-exam-panel-switch"><button type="button" disabled={activeStage===0} onClick={()=>setActiveStage((value)=>Math.max(0,value-1))}>Previous step</button><span>{activeStage+1} / 3</span><button type="button" disabled={activeStage===2} onClick={()=>setActiveStage((value)=>Math.min(2,value+1))}>Next step <ArrowRight size={14}/></button></div>
          </div>
        </div>

        <div className="exam-features">
          <div className="exam-feature"><div className="exam-feature-icon"><Timer size={20}/></div><div><h3>Focused practice</h3><p>Build a study session around a chosen topic and level.</p></div></div>
          <div className="exam-feature"><div className="exam-feature-icon"><Target size={20}/></div><div><h3>Understand every miss</h3><p>Review your answers before choosing what to practise again.</p></div></div>
          <div className="exam-feature"><div className="exam-feature-icon"><TrendingUp size={20}/></div><div><h3>A next step you can follow</h3><p>Connect mistakes, daily practice and your review schedule.</p></div></div>
        </div>

        <div className="exam-bottom rd-exam-bottom"><span>Your next session starts with one clear step.</span><Link to="/review-schedule">Plan your next review <ArrowRight size={15}/></Link></div>
      </div>
    </section>
  );
};

export default ExamSimulator;
