import { useMemo, useState } from "react";
import AppMast from "../components/AppMast";
import AppRail from "../components/AppRail";
import { ExternalLink, GraduationCap, Library, ShieldCheck } from "lucide-react";
import { useLanguage } from "../lib/i18n";
import "./question-resources.css";

type Stage = "basic" | "clinical" | "all";
type SubjectKey = "anatomy" | "histology" | "physiology" | "biochemistry" | "pathology" | "pharmacology" | "microbiology" | "clinical" | "orthopaedics" | "pediatrics" | "cardiology" | "faculty";

type Source = {
  name: string;
  subject: SubjectKey;
  stage: Stage;
  platform: "youtube" | "site";
  desc: { en: string; ar: string };
  url: string;
};

/** Subjects in the order a student meets them, with the English term beside the Arabic.
 *  Each subject carries the illustration its cards show, cut out on transparency. */
const SUBJECTS: { key: SubjectKey; ar: string; en: string; art: string }[] = [
  { key: "anatomy", ar: "تشريح", en: "Anatomy", art: "/landing/fr-anatomy.png" },
  { key: "histology", ar: "هستولوجي", en: "Histology", art: "/landing/fr-histology.png" },
  { key: "physiology", ar: "فسيولوجي", en: "Physiology", art: "/landing/fr-physiology.png" },
  { key: "biochemistry", ar: "كيمياء حيوية", en: "Biochemistry", art: "/landing/fr-biochemistry.png" },
  { key: "pathology", ar: "باثولوجي", en: "Pathology", art: "/landing/fr-pathology.png" },
  { key: "pharmacology", ar: "فارماكولوجي", en: "Pharmacology", art: "/landing/fr-pharmacology.png" },
  { key: "microbiology", ar: "ميكروبيولوجي ومناعة", en: "Microbiology & Immunology", art: "/landing/fr-microbiology.png" },
  { key: "clinical", ar: "مهارات إكلينيكية", en: "Clinical skills", art: "/landing/fr-clinical.png" },
  { key: "orthopaedics", ar: "عظام", en: "Orthopaedics", art: "/landing/fr-orthopaedics.png" },
  { key: "pediatrics", ar: "أطفال", en: "Pediatrics", art: "/landing/fr-pediatrics.png" },
  { key: "cardiology", ar: "قلب", en: "Cardiology", art: "/landing/fr-cardiology.png" },
  { key: "faculty", ar: "مصادر الكليات", en: "Faculty resources", art: "/landing/fr-faculty.png" },
];

const STAGE_LABEL: Record<Stage, { ar: string; en: string }> = {
  basic: { ar: "سنوات أساسية", en: "Basic sciences" },
  clinical: { ar: "سنوات إكلينيكية", en: "Clinical years" },
  all: { ar: "كل السنوات", en: "All years" },
};

/**
 * Every entry below was opened and checked before it went in (December 2026).
 * Only free, public channels and pages: no paid question banks, no book
 * repositories, no invite links. Adding one? Open it first, then add it.
 */
const items: Source[] = [
  {
    name: "Prof. Ayman Khanfour",
    subject: "anatomy",
    stage: "basic",
    platform: "youtube",
    desc: {
      ar: "محاضرات تشريح وأجنة كاملة بالعربي، من أستاذ التشريح والأجنة بجامعة العلمين الدولية.",
      en: "Full Arabic anatomy and embryology lectures from a professor of anatomy and embryology at Alamein International University.",
    },
    url: "https://www.youtube.com/@Dr.Ayman_khanfour",
  },
  {
    name: "Dr. Adel Bondok",
    subject: "anatomy",
    stage: "basic",
    platform: "youtube",
    desc: {
      ar: "قناة التشريح اللي كلية طب المنصورة بتوصي بيها على صفحتها الرسمية.",
      en: "The anatomy channel Mansoura Faculty of Medicine recommends on its own page.",
    },
    url: "https://www.youtube.com/c/DrAdelBondok",
  },
  {
    name: "Dr. Iman Nabil",
    subject: "histology",
    stage: "basic",
    platform: "youtube",
    desc: {
      ar: "أستاذة الهستولوجي وبيولوجيا الخلية بكلية طب الإسكندرية؛ شرح لكل الأجهزة وأسئلة مع كل جزء.",
      en: "Professor of Histology and Cell Biology at Alexandria Faculty of Medicine; system-by-system lectures with questions.",
    },
    url: "https://www.youtube.com/@dr.imannabil",
  },
  {
    name: "Prof. Khaled Elmosalamy",
    subject: "histology",
    stage: "basic",
    platform: "youtube",
    desc: {
      ar: "أستاذ الهستولوجي بجامعة الزقازيق؛ هستولوجي للفرقة الأولى والتانية طب وصيدلة وأسنان.",
      en: "Histology professor at Zagazig University; first- and second-year histology for medicine, pharmacy and dentistry.",
    },
    url: "https://www.youtube.com/@prof.dr.khaledelmosalamy-histo",
  },
  {
    name: "Dr. Nagi Iskander",
    subject: "physiology",
    stage: "basic",
    platform: "youtube",
    desc: {
      ar: "محاضرات فسيولوجي مسجّلة بالعربي، من أشهر قنوات الفسيولوجي لطلبة الطب في مصر.",
      en: "Recorded Arabic physiology lectures from one of Egypt's best-known physiology channels for medical students.",
    },
    url: "https://www.youtube.com/@PhysiologybyDoctorNagi",
  },
  {
    name: "Assiut Faculty of Medicine — Physiology playlist",
    subject: "physiology",
    stage: "basic",
    platform: "youtube",
    desc: {
      ar: "بلاي ليست الفسيولوجي على قناة كلية الطب جامعة أسيوط الرسمية.",
      en: "The physiology playlist on Assiut Faculty of Medicine's official channel.",
    },
    url: "https://www.youtube.com/playlist?list=PL-fKvJvgnzGJhE4pFKwp7UA6sATmu9_JP",
  },
  {
    name: "Prof. Yasser Kandil",
    subject: "biochemistry",
    stage: "basic",
    platform: "youtube",
    desc: {
      ar: "كيمياء حيوية وكيمياء حيوية إكلينيكية بشرح مبسّط لطلبة الطب والصيدلة والأسنان.",
      en: "Biochemistry and clinical biochemistry in simple sessions for medicine, pharmacy and dentistry students.",
    },
    url: "https://www.youtube.com/@biochemistry_yasser_kandil",
  },
  {
    name: "Prof. Abdel-Motaal Fouda",
    subject: "pharmacology",
    stage: "basic",
    platform: "youtube",
    desc: {
      ar: "فارماكولوجي إكلينيكي من أستاذ الفارماكولوجي الإكلينيكي بكلية طب المنصورة.",
      en: "Clinical pharmacology from a professor of clinical pharmacology at Mansoura Faculty of Medicine.",
    },
    url: "https://www.youtube.com/@AM_Fouda",
  },
  {
    name: "Prof. Wafaey Badawy",
    subject: "pathology",
    stage: "basic",
    platform: "youtube",
    desc: {
      ar: "محاضرات هستوباثولوجي كلاسيكية، من أستاذ الباثولوجي بكلية طب المنصورة.",
      en: "Classic histopathology lectures from a pathology professor at Mansoura Faculty of Medicine.",
    },
    url: "https://www.youtube.com/@wafaeybadawy",
  },
  {
    name: "Dr. Mohamed Sherif",
    subject: "microbiology",
    stage: "basic",
    platform: "youtube",
    desc: {
      ar: "ميكروبيولوجي ومناعة من أستاذ في المجال خبرته أكتر من ٤٠ سنة.",
      en: "Microbiology and immunology from a professor with more than 40 years in the field.",
    },
    url: "https://www.youtube.com/@drmohamedsheriflectures",
  },
  {
    name: "Beni-Suef Faculty of Medicine — first-year lectures",
    subject: "faculty",
    stage: "basic",
    platform: "site",
    desc: {
      ar: "أرشيف محاضرات الفرقة الأولى على موقع الكلية: تشريح، فسيولوجي، فارما، باثولوجي وميكروبيولوجي.",
      en: "The faculty's own archive of first-year lectures: anatomy, physiology, pharmacology, pathology and microbiology.",
    },
    url: "https://fmed.bu.edu.eg/the-lectures/1st-year-lectures",
  },
  {
    name: "Mansoura Faculty of Medicine — teaching channels",
    subject: "faculty",
    stage: "all",
    platform: "site",
    desc: {
      ar: "صفحة الكلية الرسمية اللي بتجمع قنواتها التعليمية على يوتيوب.",
      en: "The faculty's own page collecting its teaching channels on YouTube.",
    },
    url: "https://medfac.mans.edu.eg/index.php/youtube-channels-ar",
  },
  {
    name: "Ain Shams Faculty of Medicine — e-Learning Center",
    subject: "clinical",
    stage: "clinical",
    platform: "youtube",
    desc: {
      ar: "قناة مركز التعليم الإلكتروني بكلية الطب جامعة عين شمس: الفحص الإكلينيكي والمهارات خطوة بخطوة.",
      en: "Ain Shams Faculty of Medicine e-Learning Center: clinical examination and skills, step by step.",
    },
    url: "https://www.youtube.com/channel/UCzsUdySJ3mMdcqg-oRN3BfQ",
  },
  {
    name: "Kasr Al Ainy Orthopaedics — CORE",
    subject: "orthopaedics",
    stage: "clinical",
    platform: "site",
    desc: {
      ar: "بورتال قسم العظام بكلية طب قصر العيني جامعة القاهرة على يوتيوب.",
      en: "Cairo University Kasr Al Ainy orthopaedics department's e-learning portal.",
    },
    url: "https://orthopaedics.kasralainy.edu.eg/e-channel",
  },
  {
    name: "Pediatrics' Cairo University",
    subject: "pediatrics",
    stage: "clinical",
    platform: "youtube",
    desc: {
      ar: "محاضرات قسم الأطفال بكلية طب قصر العيني: جراند راندز وعرض حالات.",
      en: "Cairo University pediatrics department: grand rounds and case presentations.",
    },
    url: "https://www.youtube.com/@pedcairo",
  },
  {
    name: "Cardiology Department, Cairo University",
    subject: "cardiology",
    stage: "clinical",
    platform: "youtube",
    desc: {
      ar: "قناة قسم القلب بكلية طب قصر العيني.",
      en: "The cardiology department channel at Kasr Al Ainy Faculty of Medicine.",
    },
    url: "https://www.youtube.com/channel/UCd2kdXmMLYgfLXXrn6Y3nxQ",
  },
];

export default function QuestionResources() {
  const { t, tn, isArabic } = useLanguage();
  const [stage, setStage] = useState<"all" | "basic" | "clinical">("all");
  const [subject, setSubject] = useState<SubjectKey | "all">("all");

  const shown = useMemo(
    () => items.filter((item) => (stage === "all" || item.stage === stage || item.stage === "all") && (subject === "all" || item.subject === subject)),
    [stage, subject],
  );

  const groups = useMemo(
    () =>
      SUBJECTS.map((entry) => ({ ...entry, sources: shown.filter((item) => item.subject === entry.key) })).filter(
        (entry) => entry.sources.length > 0,
      ),
    [shown],
  );

  const subjectName = (key: SubjectKey) => {
    const entry = SUBJECTS.find((candidate) => candidate.key === key);
    if (!entry) return "";
    return isArabic ? `${entry.ar} · ${entry.en}` : entry.en;
  };

  return (
    <main className="qr-page ed-shell">
      <><AppMast /><AppRail /></>
      <section className="qr-shell">
        <div className="qr-heading">
          <span><Library size={15}/> {t("FREE EGYPTIAN SOURCES")}</span>
          <h1>{t("Free sources from")} <em>{t("Egyptian teachers.")}</em></h1>
          <p>{t("Channels and pages from Egyptian medical schools and lecturers, open to any student right now. Every link here was opened and checked.")}</p>
        </div>

        <div className="qr-filters">
          <div className="qr-filter-row" role="group" aria-label={t("Year")}>
            {(["all", "basic", "clinical"] as const).map((value) => (
              <button
                key={value}
                type="button"
                className={`qr-chip ${stage === value ? "is-on" : ""}`}
                onClick={() => setStage(value)}
              >
                {value === "all" ? t("All stages") : value === "basic" ? t("Basic sciences (years 1-3)") : t("Clinical years (years 4-6)")}
              </button>
            ))}
          </div>
          <div className="qr-filter-row" role="group" aria-label={t("Subject")}>
            <button type="button" className={`qr-chip qr-chip-quiet ${subject === "all" ? "is-on" : ""}`} onClick={() => setSubject("all")}>
              {t("All subjects")}
            </button>
            {SUBJECTS.map((entry) => (
              <button
                key={entry.key}
                type="button"
                className={`qr-chip qr-chip-quiet ${subject === entry.key ? "is-on" : ""}`}
                onClick={() => setSubject(entry.key)}
              >
                {isArabic ? `${entry.ar} · ${entry.en}` : entry.en}
              </button>
            ))}
          </div>
          <small className="qr-count">{shown.length === 1 ? tn("{n} source", { n: shown.length }) : tn("{n} sources", { n: shown.length })}</small>
        </div>

        <div className="qr-note">
          <ShieldCheck size={19}/>
          <div>
            <strong>{t("Links, not copies")}</strong>
            <p>{t("Everything here is free and public: channels and pages their owners put out themselves. RecallDose links to them and does not copy, re-upload or resell any of their material. If a source stops being free, tell us and it comes down.")}</p>
          </div>
        </div>

        {groups.map((group) => (
          <section className="fr-group" key={group.key}>
            <div className="fr-group-heading">
              <h2>{isArabic ? group.ar : group.en}</h2>
              <p>{isArabic ? `${group.en} · ${group.sources.length}` : `${group.ar} · ${group.sources.length}`}</p>
            </div>
            <div className="fr-grid">
              {group.sources.map((item) => (
                <article className="fr-card" key={item.name}>
                  <img
                    className="fr-card-art"
                    src={SUBJECTS.find((entry) => entry.key === item.subject)?.art}
                    alt=""
                    loading="lazy"
                    width={240}
                    height={240}
                  />
                  <span className="fr-category">{subjectName(item.subject)}</span>
                  <h3>{item.name}</h3>
                  <p>{isArabic ? item.desc.ar : item.desc.en}</p>
                  <small>{STAGE_LABEL[item.stage][isArabic ? "ar" : "en"]} · {item.platform === "youtube" ? "YouTube" : t("Faculty page")}</small>
                  <a href={item.url} target="_blank" rel="noopener noreferrer">{t("Open the source")} <ExternalLink size={14}/></a>
                </article>
              ))}
            </div>
          </section>
        ))}

        {groups.length === 0 ? <p className="qr-empty">{t("Nothing under this filter yet. Pick another subject or stage.")}</p> : null}

        <div className="qr-note qr-next-step">
          <GraduationCap size={20}/>
          <div>
            <strong>{t("Checked by hand, December 2026")}</strong>
            <p>{t("Each source was opened and read before it was listed, and the teacher's faculty is written as they state it. Know a free Egyptian source that should be here? Send it and we will check it the same way.")}</p>
          </div>
        </div>
      </section>
    </main>
  );
}
