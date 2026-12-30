import { useState } from "react";
import { useLanguage } from "../lib/i18n";
import { Link } from "react-router-dom";
import { ArrowDownRight, ArrowUpRight, BookOpenCheck, GraduationCap, ShieldCheck } from "lucide-react";

import SectionScreen from "./landing/SectionScreen";
const questions = [
  {
    question: "Who is RecallDose designed for?",
    answer: "RecallDose is an integrated learning workspace for medical and health-science students. Its academic directory focuses on Egyptian universities, with faculty availability depending on each institution.",
  },
  {
    question: "Can I study from my own lectures?",
    answer: "Yes. You can upload supported lecture material to extract readable content and use the study workspace to work with questions, notes, flashcards and revision tools. Generated material should always be checked against your original lecture.",
  },
  {
    question: "How does exam practice connect to my mistakes?",
    answer: "Your completed practice can help you review incorrect answers and identify topics that may need another retrieval check. The Mistake Bank, weak-spot views and review schedule help turn that review into a next step.",
  },
  {
    question: "Are the Plus and Pro plans available now?",
    answer: "Free access remains available. Student Plus and Pro are shown as planned options and marked Coming Soon; pricing and payment activation will be announced when they are ready.",
  },
  {
    question: "Does the medical AI replace teaching or clinical advice?",
    answer: "No. RecallDose is an educational platform. AI-generated explanations are study support, not diagnosis, prescribing or clinical decision-making. Use your course material and trusted references as the final authority.",
  },
];

export default function FAQSection() {
  const [openIndex, setOpenIndex] = useState<number | null>(0);
  const { t } = useLanguage();

  return (
    <section className="rd-faq-section" id="faq">
      <div className="rd-faq-inner">
        <div className="rd-faq-intro">
          <span className="rd-section-kicker"><BookOpenCheck size={15}/> {t("BEFORE YOU START")}</span>
          <h2>{t("Good questions.")}<span className="rd-gradient-ink"> {t("Clear answers.")}</span></h2>
          <p>{t("What RecallDose does with your lectures, where the answers come from, and what it will not do.")}</p>
          <div className="rd-faq-trust">
            <span><GraduationCap size={16}/> {t("Education-first")}</span>
            <span><ShieldCheck size={16}/> {t("Clear boundaries for AI")}</span>
          </div>
          <Link to="/terms">{t("Read the platform terms")} <ArrowUpRight size={15}/></Link>
        </div>
        <div className="rd-faq-list">
          {questions.map((item, index) => {
            const isOpen = openIndex === index;
            return (
              <article className={"rd-faq-item " + (isOpen ? "is-open" : "")} key={item.question}>
                <button type="button" aria-expanded={isOpen} onClick={() => setOpenIndex(isOpen ? null : index)}>
                  <span className="rd-faq-number">0{index+1}</span>
                  <b>{t(item.question)}</b>
                  <ArrowDownRight className="rd-faq-chevron" size={18}/>
                </button>
                {isOpen && <div className="rd-faq-answer"><p>{t(item.answer)}</p></div>}
              </article>
            );
          })}
        </div>
      </div>
    

      <SectionScreen
        src="/landing/shot-tutor.png"
        alt="The AI tutor: the study modes and the question box."
      />
    </section>
  );
}
