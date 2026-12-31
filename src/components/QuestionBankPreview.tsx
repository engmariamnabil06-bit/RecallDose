import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, BookOpen, GraduationCap, Search, Brain } from "lucide-react";
import { curriculumPrograms } from "../data/curriculumMap";

import { useLanguage } from "../lib/i18n";

import SectionScreen from "./landing/SectionScreen";
export default function QuestionBankPreview() {
  const { t, language } = useLanguage();
  const [programId, setProgramId] = useState("medicine");
  const [query, setQuery] = useState("");
  const program = curriculumPrograms.find((item) => item.id === programId) ?? curriculumPrograms[0];
  const topics = useMemo(() => {
    const value = query.trim().toLowerCase();
    return program.subjects
      .filter((item) => !value || item.name.toLowerCase().includes(value) || item.nameAr.includes(query.trim()))
      .slice(0, 9);
  }, [program, query]);

  return (
    <section className="rd-bank-section" id="question-bank">
      <div className="rd-bank-inner">
        <div className="rd-bank-heading">
          <span className="rd-section-kicker"><GraduationCap size={15}/> {t("YOUR FACULTY. YOUR STUDY MAP.")}</span>
          <h2>{t("Start with your ")} <span className="rd-gradient-ink">{t("medical subject.")}</span></h2>
          <p>{t("Explore Egyptian health-science study areas and find a useful next topic. The curriculum map is a study guide, not an official university timetable.")}</p>
        </div>

        <div className="rd-bank-workspace">
          <aside className="rd-bank-sidebar">
            <div className="rd-bank-sidebar-head"><span>{t("01 / SELECT YOUR FACULTY")}</span><strong>{t("Study context")}</strong></div>
            <div className="rd-bank-faculties" role="tablist" aria-label="Choose a medical faculty">
              {curriculumPrograms.map((item) => (
                <button key={item.id} type="button" role="tab" aria-selected={programId === item.id} className={programId === item.id ? "is-active" : ""} onClick={() => { setProgramId(item.id); setQuery(""); }}>
                  <span>{language === "ar" ? item.nameAr : item.name}</span><small>{item.category === "Applied health sciences" ? t("Applied") : t("Clinical")}</small>
                </button>
              ))}
            </div>
            <div className="rd-bank-sidebar-note">
              <Brain size={15}/>
              <p>{t("Choose the faculty that matches your enrolment. Available subjects differ between Egyptian universities.")}</p>
            </div>
          </aside>

          <div className="rd-bank-content">
            <div className="rd-bank-content-top">
              <div><span>{t("02 / EXPLORE TOPICS")}</span><h3>{language === "ar" ? program.nameAr : program.name}</h3><small>{language === "ar" ? program.name : program.nameAr}</small></div>
              <div className="rd-bank-topic-count"><BookOpen size={16}/><span>{program.subjects.length} {t("study topics")}</span></div>
            </div>
            <label className="rd-bank-search"><Search size={16}/><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder={t("Search subjects in this faculty…")} /></label>
            <div className="rd-bank-topic-grid">
              {topics.map((subject, index) => (
                <Link key={subject.name} to="/curriculum" className="rd-bank-topic">
                  <span className="rd-bank-topic-index">{String(index + 1).padStart(2, "0")}</span>
                  <span className="rd-bank-topic-copy"><b>{language === "ar" ? subject.nameAr : subject.name}</b><small>{language === "ar" ? subject.name : subject.nameAr}</small></span>
                  <ArrowRight size={15}/>
                </Link>
              ))}
              {topics.length === 0 && <div className="rd-bank-empty">{t("No matching subjects in this study map. Try another search.")}</div>}
            </div>
            <div className="rd-bank-foot">
              <span>{t("Study maps are indicative; always check your faculty regulations.")}</span>
              <Link to="/curriculum">{t("Open curriculum explorer")} <ArrowRight size={14}/></Link>
            </div>
          </div>
        </div>
        <div className="rd-bank-bottom">
          <span><BookOpen size={15}/> {t("Choose a subject, then move into lecture study or practice.")}</span>
          <Link to="/exams">{t("Explore exam practice")} <ArrowRight size={14}/></Link>
        </div>
      </div>
    

      <SectionScreen
        src="/landing/shot-free-sources.png"
        alt="Free sources: Egyptian channels and faculty pages sorted by subject and year."
      />
    </section>
  );
}
