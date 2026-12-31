import { useEffect, useMemo, useState } from "react";
import AppMast from "../components/AppMast";
import AppRail from "../components/AppRail";
import { Link } from "react-router-dom";
import { ArrowLeft, ArrowRight, BookOpen, CheckCircle2, ChevronRight, GraduationCap, ShieldCheck } from "lucide-react";
import { apiUrl } from "../lib/api";
import { useLanguage } from "../lib/i18n";
import { curriculumPrograms, type CurriculumSubject } from "../data/curriculumMap";
import "./curriculum-explorer.css";
import { apiMessage } from "../lib/apiMessage";

const yearOptions = ["Year not selected", "Year 1", "Year 2", "Year 3", "Year 4", "Year 5", "Year 6", "Internship / clinical training", "Postgraduate / residency", "Continuing professional development"];

// The account stores the year the way the student picked it at signup ("3rd Year"),
// while this page lists "Year 3". Match both directions so the picker shows the
// year the account already has, and saving does not rewrite it into another form.
const yearAliases: Record<string, string> = { "1st year": "Year 1", "first year": "Year 1", "2nd year": "Year 2", "second year": "Year 2", "3rd year": "Year 3", "third year": "Year 3", "4th year": "Year 4", "fourth year": "Year 4", "5th year": "Year 5", "fifth year": "Year 5", "6th year": "Year 6", "sixth year": "Year 6" };

function matchYearOption(stored: string): string {
  const key = stored.trim().toLowerCase();
  if (!key || key === "year not selected") return "";
  const direct = yearOptions.find((option) => option.toLowerCase() === key);
  if (direct) return direct;
  return yearAliases[key] ?? "";
}

function storedYearLabel(option: string): string {
  const numbered = /^Year ([1-6])$/.exec(option);
  if (numbered) {
    const n = numbered[1];
    const suffix = n === "1" ? "st" : n === "2" ? "nd" : n === "3" ? "rd" : "th";
    return `${n}${suffix} Year`;
  }
  return option === "Year not selected" ? "" : option;
}

type Stage = 0 | 1 | 2;

const preClinical = ["anatomy", "histology", "embryology", "physiology", "biochem", "genetics", "biology", "morphology", "materials", "physics", "chemistry", "introduction", "terminology"];
const paraClinical = ["immunology", "microbiolog", "parasitolog", "pathology", "pharmacolog", "forensic", "toxicolog", "hematolog", "haematolog"];

function stageOf(subject: CurriculumSubject): Stage {
  const name = subject.name.toLowerCase();
  if (paraClinical.some((word) => name.includes(word))) return 1;
  if (preClinical.some((word) => name.includes(word))) return 0;
  return 2;
}

function stageForYear(year: string): Stage {
  if (/year 1|year 2/i.test(year)) return 0;
  if (/year 3/i.test(year)) return 1;
  if (/year 4|year 5|year 6|internship|postgraduate|continuing/i.test(year)) return 2;
  return 0;
}

export default function CurriculumExplorer() {
  const { t, isArabic } = useLanguage();
  const [programId, setProgramId] = useState("medicine");
  const [year, setYear] = useState("Year not selected");
  const [university, setUniversity] = useState("");
  const [specialization, setSpecialization] = useState("");
  const [openStages, setOpenStages] = useState<Stage[]>([0]);
  const [openSubject, setOpenSubject] = useState("");
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    let alive = true;
    void (async () => {
      try {
        const response = await fetch(apiUrl("/api/auth/profile"), { credentials: "include" });
        if (!response.ok) return;
        const payload = await response.json().catch(() => null);
        const profile = payload?.profile ?? {};
        if (!alive) return;
        if (typeof profile.university === "string") setUniversity(profile.university);
        if (typeof profile.specialization === "string") setSpecialization(profile.specialization);
        if (typeof profile.faculty === "string" && profile.faculty) {
          const match = curriculumPrograms.find((program) => program.name.toLowerCase() === profile.faculty.toLowerCase());
          if (match) setProgramId(match.id);
        }
        if (typeof profile.year === "string" && profile.year) {
          const match = matchYearOption(profile.year);
          if (match) {
            setYear(match);
            setOpenStages([stageForYear(match)]);
          }
        }
      } catch { /* the page still works without a saved profile */ }
    })();
    return () => { alive = false; };
  }, []);

  const selected = curriculumPrograms.find((program) => program.id === programId) ?? curriculumPrograms[0];
  const trackSubjects = specialization ? selected.trackSubjects?.[specialization] ?? [] : [];
  const subjects = useMemo(() => [...selected.subjects, ...trackSubjects], [selected, trackSubjects]);

  const groups = useMemo(() => {
    const buckets: CurriculumSubject[][] = [[], [], []];
    for (const subject of subjects) buckets[stageOf(subject)].push(subject);
    const titles = selected.category === "Clinical faculties"
      ? ["Term 1 · Pre-clinical", "Term 2 · Para-clinical", "Term 3 · Clinical"]
      : ["Term 1 · Foundations", "Term 2 · Applied sciences", "Term 3 · Clinical & applied"];
    return buckets.map((items, index) => ({ index: index as Stage, title: titles[index], items })).filter((group) => group.items.length > 0);
  }, [subjects, selected]);

  function toggleStage(stage: Stage) {
    setOpenStages((current) => current.includes(stage) ? current.filter((item) => item !== stage) : [...current, stage]);
    setOpenSubject("");
  }

  async function saveCurriculum() {
    if (saving) return;
    setSaving(true); setError(""); setNotice("");
    try {
      const response = await fetch(apiUrl("/api/auth/profile"), {
        method: "PUT", credentials: "include", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ university, faculty: selected.name, year: storedYearLabel(year), specialization }),
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(apiMessage(payload, t, "Could not save your learning path."));
      setNotice(t("Saved. This is the faculty and year your study map opens with."));
    } catch (cause) { setError(cause instanceof Error ? cause.message : t("Could not save your learning path.")); }
    finally { setSaving(false); }
  }

  return <main className="curriculum-page ed-shell">
      <><AppMast /><AppRail /></>
    <header className="curriculum-top"><Link to="/dashboard">{isArabic ? <ArrowRight size={16}/> : <ArrowLeft size={16}/>} {t("Dashboard")}</Link><span>{t("RECALLDOSE · CURRICULA")}</span></header>

    <section className="curriculum-hero">
      <span className="curriculum-kicker"><GraduationCap size={15}/> {t("YOUR STUDY MAP")}</span>
      <h1>{isArabic ? selected.nameAr : selected.name}{isArabic ? "،" : ","} <span>{t("year by year.")}</span></h1>
      <p>{t("Only what your faculty actually teaches, grouped so you can find the term you are in.")}</p>
    </section>

    <section className="curriculum-config" aria-label={t("Faculty and year")}>
      <label><span>{t("FACULTY")}</span>
        <select value={programId} onChange={(event)=>{setProgramId(event.target.value);setOpenSubject("");}}>
          {curriculumPrograms.map((program)=><option key={program.id} value={program.id}>{isArabic ? program.nameAr : program.name}</option>)}
        </select>
      </label>
      <label><span>{t("YEAR")}</span>
        <select value={year} onChange={(event)=>{setYear(event.target.value);setOpenStages([stageForYear(event.target.value)]);setOpenSubject("");}}>
          {yearOptions.map((option)=><option key={option} value={option}>{t(option)}</option>)}
        </select>
      </label>
    </section>

    <section className="curriculum-terms">
      {groups.map((group)=><div className="curriculum-term" key={group.title}>
        <button type="button" className="curriculum-term-head" onClick={()=>toggleStage(group.index)} aria-expanded={openStages.includes(group.index)}>
          <strong>{t(group.title)}</strong>
          <span>{group.items.length} {group.items.length === 1 ? t("subject") : t("subjects")}<ChevronRight size={16} className={openStages.includes(group.index) ? "open" : ""}/></span>
        </button>
        {openStages.includes(group.index) && <div className="curriculum-subjects">
          {group.items.map((subject)=>{
            const isOpen = openSubject === subject.name;
            return <article key={subject.name} className={isOpen ? "open" : ""}>
              <button type="button" className="curriculum-subject-row" onClick={()=>setOpenSubject(isOpen ? "" : subject.name)} aria-expanded={isOpen}>
                <span><strong>{isArabic ? subject.nameAr : subject.name}</strong><small dir={isArabic ? "ltr" : "rtl"}>{isArabic ? subject.name : subject.nameAr}</small></span>
                <ChevronRight size={16}/>
              </button>
              {isOpen && <div className="curriculum-subject-action">
                <Link to="/ai-tutor" state={{mode:"tutor",message:`Teach me ${subject.name} from the ${selected.name} program at ${year}. Start with the foundations, then test my understanding.`,context:`Program: ${selected.name} (${subject.nameAr})\nUniversity: ${university || "Not specified"}\nAcademic stage: ${year}\nSubject: ${subject.name} (${subject.nameAr})\nSpecialty: ${specialization || "Not specified"}\nCountry: Egypt. This is a study map, not an official syllabus.`}}>
                  <BookOpen size={15}/> {t("Study with AI")}
                </Link>
              </div>}
            </article>;
          })}
        </div>}
      </div>)}
    </section>

    <p className="curriculum-footnote">{t("Each term starts closed except the one you are in. Tapping a subject opens it with its Study with AI action.")}</p>

    <div className="curriculum-save-row">
      <div>{notice && <p className="curriculum-success" role="status"><CheckCircle2 size={16}/>{notice}</p>}{error && <p className="curriculum-error" role="alert">{error}</p>}</div>
      <button type="button" onClick={()=>void saveCurriculum()} disabled={saving}>{saving ? t("Saving…") : t("Save my learning path")}</button>
    </div>

    <aside className="curriculum-note"><ShieldCheck size={18}/><p>{university.trim() ? `${university.trim()} · ${t(year)}. ` : `${t("Egypt")} · ${t(year)}. `}{t("This is an indicative study map, not an official unified regulation; subject names and their order differ from one university to another.")}</p></aside>
  </main>;
}
