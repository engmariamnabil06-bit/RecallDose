import { useState } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, BookOpen, Check, FileText, GraduationCap, Highlighter, Lightbulb, RotateCcw, ShieldCheck, Brain, Target } from "lucide-react";

import { useLanguage } from "../lib/i18n";

const options = [
  { id: "A", label: "β₁ adrenergic receptor", why: "β₁ receptors mediate sympathetic acceleration of heart rate, rather than vagal slowing." },
  { id: "B", label: "M₂ muscarinic receptor", why: "Correct. Vagal acetylcholine activates M₂ receptors in the sinoatrial node and slows pacemaker activity." },
  { id: "C", label: "M₃ muscarinic receptor", why: "M₃ receptors are mainly associated with smooth muscle and gland responses. The inhibitory cardiac subtype is M₂." },
  { id: "D", label: "Nicotinic receptor", why: "Nicotinic receptors are located at autonomic ganglia; the sinoatrial node responds to acetylcholine at M₂ receptors." },
];

export default function StudyModeShowcase() {
  const { t } = useLanguage();
  const [mode, setMode] = useState<"answer"|"read">("answer");
  const [answer, setAnswer] = useState<string|null>(null);
  const correct = answer === "B";

  return (
    <section className="rd-study-showcase" id="question-bank">
      <div className="rd-study-showcase-inner">
        <div className="rd-study-showcase-copy">
          <span className="rd-section-kicker"><BookOpen size={15}/> {t("LEARN IT. TEST IT. UNDERSTAND IT.")}</span>
          <h2>{t("One topic.")}<span className="rd-gradient-ink"> {t("Two ways to learn.")}</span></h2>
          <p>{t("Move between active recall and clear study notes. Use the question to challenge your memory, then read the key points to connect the mechanism.")}</p>
          <div className="rd-study-showcase-links"><Link to="/question-resources">{t("Explore question resources")} <ArrowRight size={15}/></Link><Link to="/study-tools">{t("Open study workspace")} <ArrowRight size={15}/></Link></div>
          <div className="rd-study-showcase-trust"><span><ShieldCheck size={15}/> {t("Learning support")}</span><span><GraduationCap size={15}/> {t("Health-science students")}</span></div>
          <figure className="rd-atlas-plate"><img src="/images/landing-atlas.webp" alt="" loading="lazy" decoding="async" width="800" height="1200" /></figure>
        </div>

        <div className="rd-study-demo">
          <div className="rd-study-demo-head"><span className="rd-demo-mark"><BookOpen size={16}/></span><span><b>{t("RECALLDOSE STUDY SPACE")}</b><small>{t("Physiology · Sample topic")}</small></span><span className="rd-demo-chip">{t("DEMO")}</span></div>
          <div className="rd-study-tabs" role="tablist" aria-label="Study modes">
            <button role="tab" aria-selected={mode==="answer"} className={mode==="answer"?"is-active":""} onClick={()=>setMode("answer")}><Target size={15}/> {t("Answer it")}</button>
            <button role="tab" aria-selected={mode==="read"} className={mode==="read"?"is-active":""} onClick={()=>setMode("read")}><FileText size={15}/> {t("Read it")}</button>
          </div>
          {mode==="answer" ? <div className="rd-study-question">
            <span className="rd-study-kicker">{t("QUESTION 01 · ACTIVE RECALL")}</span>
            <h3>Which receptor directly slows the sinoatrial node when vagal activity increases?</h3>
            <div className="rd-study-answer-list">{options.map((option)=>{const selected=answer===option.id;return <button key={option.id} type="button" onClick={()=>setAnswer(option.id)} className={selected?(option.id==="B"?"is-correct":"is-wrong"):""}><b>{option.id}</b><span>{option.label}</span>{selected&&(option.id==="B"?<Check size={16}/>:<RotateCcw size={15}/>)}</button>;})}</div>
            {answer&&<div className={"rd-study-feedback "+(correct?"is-correct":"is-wrong")} role="status"><b>{correct?t("Correct. M₂ muscarinic."):t("Not quite. The best answer is B, M₂ muscarinic.")}</b><p>{options.find((option)=>option.id===answer)?.why}</p></div>}
            <div className="rd-study-question-footer"><span><Lightbulb size={14}/> {t("Each answer should teach you something.")}</span><button type="button" onClick={()=>setAnswer(null)}>{t("Reset")} <RotateCcw size={13}/></button></div>
          </div> : <div className="rd-study-reading">
            <span className="rd-study-kicker">{t("STUDY NOTE · AUTONOMIC PHYSIOLOGY")}</span>
            <h3>{t("Parasympathetic control of heart rate")}</h3>
            <p>{t("Vagal activity slows the sinoatrial node through acetylcholine released from postganglionic parasympathetic fibres.")}</p>
            <div className="rd-study-highlight"><Highlighter size={15}/><span><b>{t("M₂ muscarinic receptors")}</b> {t("reduce cAMP signalling and increase potassium conductance, slowing spontaneous depolarisation.")}</span></div>
            <div className="rd-study-note-grid"><div><small>{t("RECALL CUE")}</small><strong>Vagus → ACh → M₂</strong></div><div><small>{t("MAIN EFFECT")}</small><strong>{t("Slower SA node firing")}</strong></div></div>
            <div className="rd-study-sources"><span><ShieldCheck size={14}/> {t("Check study facts against your lecture and trusted course references.")}</span><Link to="/ai-tutor">{t("Ask the AI Tutor")} <ArrowRight size={14}/></Link></div>
          </div>}
          <div className="rd-study-demo-foot"><span><Brain size={14}/> {t("Sample learning interaction")}</span><span>RecallDose</span></div>
        </div>
      </div>
      <div className="rd-study-heart-art" aria-hidden="true">
        <svg viewBox="0 0 460 460" fill="none"><path d="M230 392C204 368 92 281 81 195C72 130 111 91 166 98C196 102 218 122 230 145C242 122 264 102 294 98C349 91 388 130 379 195C368 281 256 368 230 392Z" fill="url(#rdStudyHeart)" stroke="currentColor" strokeWidth="2.4"/><path d="M230 145C217 181 223 214 231 248C240 284 248 318 230 354M230 145C214 123 207 100 217 75M245 130C273 106 305 113 316 134M216 135C192 111 165 116 155 136" stroke="currentColor" strokeWidth="2" strokeLinecap="round"/><path d="M32 235H114L139 235L160 209L183 266L211 224L230 235H268L294 235L316 207L340 265L362 235H428" stroke="currentColor" strokeWidth="2.7" strokeLinecap="round" strokeLinejoin="round"/><defs><linearGradient id="rdStudyHeart" x1="70" y1="70" x2="400" y2="390"><stop stopColor="#B3A6D9" stopOpacity=".23"/><stop offset="1" stopColor="#A06A93" stopOpacity=".07"/></linearGradient></defs></svg>
      </div>
    </section>
  );
}
