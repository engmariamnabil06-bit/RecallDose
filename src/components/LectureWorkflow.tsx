import { useState } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, BookOpen, CheckCircle2, FileText, Layers3, Lightbulb, ListChecks, ScanText, Brain, StickyNote } from "lucide-react";

import { useLanguage } from "../lib/i18n";

import SectionScreen from "./landing/SectionScreen";
type OutputKey = "questions" | "flashcards" | "notes" | "mnemonics";
const outputs: Array<{ id: OutputKey; label: string; icon: typeof ListChecks }> = [
  { id: "questions", label: "Questions", icon: ListChecks },
  { id: "flashcards", label: "Flashcards", icon: Layers3 },
  { id: "notes", label: "Study notes", icon: StickyNote },
  { id: "mnemonics", label: "Mnemonics", icon: Lightbulb },
];

export default function LectureWorkflow() {
  const { t } = useLanguage();
  const [activeOutput, setActiveOutput] = useState<OutputKey>("questions");
  const current = {
    questions: {
      eyebrow: "QUESTION BUILDER · SAMPLE",
      title: "Which receptor mediates vagal slowing at the sinoatrial node?",
      body: "A. β₁ adrenergic   ·   B. M₂ muscarinic   ·   C. M₃ muscarinic",
      note: "Answer: M₂ muscarinic. Vagal acetylcholine slows pacemaker activity through M₂ receptors.",
    },
    flashcards: {
      eyebrow: "FLASHCARD · SAMPLE",
      title: "What is the key cardiac receptor activated by vagal acetylcholine?",
      body: "M₂ muscarinic receptor",
      note: "Retrieval cue: Vagus → acetylcholine → M₂ → slower SA-node firing.",
    },
    notes: {
      eyebrow: "HIGH-YIELD NOTE · SAMPLE",
      title: "Parasympathetic control of heart rate",
      body: "Vagal postganglionic fibres release acetylcholine at the sinoatrial node.",
      note: "M₂ receptor activation reduces pacemaker activity and slows heart rate.",
    },
    mnemonics: {
      eyebrow: "MEMORY CUE · SAMPLE",
      title: "Remember the pathway in three linked steps.",
      body: "VAGUS → ACh → M₂",
      note: "Use the cue to retrieve the mechanism, then explain the physiology in your own words.",
    },
  }[activeOutput];

  return (
    <section className="rd-lecture-workflow" id="lecture-workflow">
      <div className="rd-lecture-workflow-inner">
        <div className="rd-lecture-copy">
          <span className="rd-section-kicker"><ScanText size={15}/> {t("FROM LECTURE TO ACTIVE LEARNING")}</span>
          <h2>{t("One lecture.")}<span className="rd-gradient-ink">{t(" More ways to study.")}</span></h2>
          <p>{t("Bring your supported lecture material into RecallDose, then move into the study tools that help you work through it: questions, flashcards, notes and memory cues.")}</p>
          <div className="rd-lecture-steps">
            <div><span>01</span><i><FileText size={17}/></i><b>{t("Upload")}</b><small>{t("PDF, image or text")}</small></div>
            <div><span>02</span><i><ScanText size={17}/></i><b>{t("Extract")}</b><small>{t("Make the content readable")}</small></div>
            <div><span>03</span><i><Brain size={17}/></i><b>{t("Study")}</b><small>{t("Choose your next tool")}</small></div>
          </div>
          <div className="rd-lecture-actions">
            <Link to="/upload-ocr">{t("Upload a lecture")} <ArrowRight size={15}/></Link>
            <Link to="/study-tools">{t("Open study workspace")} <ArrowRight size={15}/></Link>
          </div>
          <p className="rd-lecture-disclaimer"><CheckCircle2 size={14}/> {t("Always compare generated study material with your lecture and course references.")}</p>
        </div>

        <div className="rd-lecture-window">
          <div className="rd-lecture-window-top">
            <div className="rd-lecture-file"><FileText size={17}/><span><b>{t("Cardiovascular physiology")}</b><small>{t("Sample lecture workspace")}</small></span></div>
            <span className="rd-lecture-sample">{t("SAMPLE")}</span>
          </div>
          <div className="rd-lecture-source">
            <div className="rd-source-page"><span>{t("LECTURE EXCERPT · PAGE 08")}</span><b>{t("Autonomic regulation of heart rate")}</b><p>{t("Parasympathetic stimulation reaches the heart through the vagus nerve. Acetylcholine released from postganglionic fibres acts on muscarinic receptors in the sinoatrial node.")}</p><mark>{t("M₂ muscarinic receptors slow pacemaker activity.")}</mark><small>{t("Illustrative source excerpt — not a student's uploaded file.")}</small></div>
            <div className="rd-source-contents"><span>{t("IN THIS LECTURE")}</span><b>{t("01 · Autonomic pathways")}</b><b>{t("02 · Cardiac receptors")}</b><b>{t("03 · Heart-rate control")}</b><Link to="/upload-ocr">{t("Open upload tool")} <ArrowRight size={13}/></Link></div>
          </div>
          <div className="rd-lecture-output-head"><div><span>{t("STUDY OUTPUT")}</span><b>{t("Choose how to work with this topic")}</b></div><small>{t("Sample interaction")}</small></div>
          <div className="rd-lecture-tabs" role="tablist" aria-label="Lecture study output">
            {outputs.map((output) => {
              const Icon = output.icon;
              return <button key={output.id} type="button" role="tab" aria-selected={activeOutput===output.id} className={activeOutput===output.id?"is-active":""} onClick={()=>setActiveOutput(output.id)}><Icon size={14}/>{t(output.label)}</button>;
            })}
          </div>
          <div className="rd-lecture-output" key={activeOutput}>
            <span>{t(current.eyebrow)}</span>
            <b>{t(current.title)}</b>
            <p>{t(current.body)}</p>
            <div><Lightbulb size={15}/>{t(current.note)}</div>
          </div>
          <div className="rd-lecture-window-footer"><span><BookOpen size={14}/> {t("Lecture-grounded study flow")}</span><Link to="/study-tools">{t("Continue in RecallDose")} <ArrowRight size={14}/></Link></div>
        </div>
      </div>
      <div className="rd-lecture-dna" aria-hidden="true"><svg viewBox="0 0 170 300" fill="none"><path d="M28 10C28 75 142 78 142 150C142 222 28 225 28 290M142 10C142 75 28 78 28 150C28 222 142 225 142 290" stroke="currentColor" strokeWidth="2"/><path d="M38 40H132M64 80H106M90 120H80M28 150H142M90 180H80M64 220H106M38 260H132" stroke="currentColor" strokeWidth="1.5" strokeOpacity=".65"/></svg></div>
    

      <SectionScreen
        src="/landing/shot-lecture-import.png"
        alt="Lecture import: upload a PDF, photo or text file and review the extracted text."
      />
    </section>
  );
}
