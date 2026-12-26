import { useState } from "react";
import AppMast from "../components/AppMast";
import AppRail from "../components/AppRail";
import { Link } from "react-router-dom";
import { ArrowLeft, ExternalLink, BookOpen, GraduationCap, Library, ShieldCheck, FileQuestion, Microscope } from "lucide-react";
import { useLanguage, LanguageToggle } from "../lib/i18n";
import "./question-resources.css";

type Resource = {
  name: string;
  category: string;
  description: string;
  url: string;
  access: string;
  note: string;
  kind: "bank" | "reference" | "open";
};

const items: Resource[] = [
  {
    name: "EnterMedSchool.org",
    category: "Open medical-education resource catalog",
    description: "An educator-focused catalog with medical teaching resources, question-bank materials, flashcards, visual assets and tools. Availability and permissions vary by individual resource.",
    url: "https://www.entermedschool.org/en",
    access: "Free resource catalog · non-commercial terms on the .org resource collection",
    note: "The .org collection states non-commercial use and attribution. Because RecallDose may offer paid plans, do not adapt or redistribute these materials in paid product content without separate written permission. Link out only.",
    kind: "open",
  },
  {
    name: "SimpleMed+ Question Bank",
    category: "Pre-clinical medical MCQs",
    description: "Subject-based SBA practice across anatomy, physiology, pathology, pharmacology, embryology and body systems, with explanations.",
    url: "https://plus.simplemed.co.uk/quizzes",
    access: "Free sample sets · account/premium limits apply",
    note: "External practice only. Free access does not grant RecallDose permission to reproduce the questions or explanations.",
    kind: "bank",
  },
  {
    name: "Elsevier ClinicalKey Student — Sample Questions",
    category: "Publisher sample questions",
    description: "Sample questions across anatomy, biochemistry and genetics, with access to broader learning tools through institutional subscriptions.",
    url: "https://studenthub.elsevier.com/en/question-bank-medical/",
    access: "Free sample questions · wider access may require institutional subscription",
    note: "Publisher content is protected. Do not import, scrape, reproduce or use the sample questions as RecallDose question-bank content.",
    kind: "bank",
  },
  {
    name: "Pathway to Medicine",
    category: "Multi-program practice",
    description: "Free practice tracks across medicine, nursing, dental, pharmacy, therapy and rehabilitation, plus other health and science pathways.",
    url: "https://pathwaytomedicine.com/study/",
    access: "Free account-based practice",
    note: "A useful destination for students in several health programs. Link to the provider; no redistribution rights are assumed.",
    kind: "bank",
  },
  {
    name: "MDnerd MCQ Bank",
    category: "Clinical and specialty MCQs",
    description: "Open-access medical practice organized by medicine, surgery, acute care, pediatrics, O&G, mental health and other specialties.",
    url: "https://www.mdnerd.org/mcqs",
    access: "Free open-access practice",
    note: "The provider warns that content may contain errors or become outdated. Use for supplementary practice, not as a sole clinical authority; no copying permission is assumed.",
    kind: "bank",
  },
  {
    name: "DrSAQ",
    category: "Short-answer and clinical reasoning",
    description: "Free short-answer practice covering basic sciences and clinical reasoning, including mock papers and answer feedback.",
    url: "https://drsaq.com/",
    access: "Free practice",
    note: "External practice only. Students should verify explanations against their course materials and current references.",
    kind: "bank",
  },
  {
    name: "PYQPrep",
    category: "Exam-style question practice",
    description: "Question practice for several international medical and healthcare exams, organized by exam, subject and topic.",
    url: "https://pyqprep.in/",
    access: "Free access according to provider",
    note: "Past-paper claims and exam relevance are provider-managed. RecallDose does not claim these questions are official Egyptian university exams or licensed for republication.",
    kind: "bank",
  },
  {
    name: "OpenStax — Anatomy & Physiology (1e)",
    category: "Open textbook for original question writing",
    description: "A freely accessible anatomy and physiology textbook. Its first edition is CC BY 4.0, which permits adaptation and redistribution with attribution.",
    url: "https://openstax.org/books/anatomy-and-physiology/pages/preface",
    access: "Open textbook · CC BY 4.0",
    note: "When adapting material, credit OpenStax and contributors, identify changes, and link the license. This is a textbook, not an official question bank; write original questions and review them.",
    kind: "open",
  },
  {
    name: "NCBI Bookshelf",
    category: "Biomedical reference library",
    description: "Books, reviews, manuals and reference documents from the U.S. National Library of Medicine collection.",
    url: "https://www.ncbi.nlm.nih.gov/books/",
    access: "Free reading · rights vary by title",
    note: "Check the copyright and license on each title before adapting any text or figures.",
    kind: "reference",
  },
  {
    name: "PubMed Central — Open Access",
    category: "Research-backed references",
    description: "Full-text biomedical research articles that can support source-linked explanations and evidence-based study.",
    url: "https://pmc.ncbi.nlm.nih.gov/",
    access: "Free reading · reuse depends on each article license",
    note: "Only reuse articles whose individual license permits the intended use. Cite the article and its license.",
    kind: "reference",
  },
  {
    name: "PubMed",
    category: "Research discovery",
    description: "Search biomedical literature citations and abstracts, with links to full text where available.",
    url: "https://pubmed.ncbi.nlm.nih.gov/",
    access: "Free search",
    note: "A citation or abstract is not a question bank. Use it to locate sources, then create original questions with traceable references.",
    kind: "reference",
  },
];

const groups = [
  { title: "Question banks & practice academies", description: "External platforms where students can practise. These are links, not imported question collections.", kinds: ["bank"] },
  { title: "Open materials for building RecallDose content", description: "Resources whose individual license can support carefully attributed adaptation. Review each asset's terms before reuse.", kinds: ["open"] },
  { title: "Academic and biomedical references", description: "Reference sources for writing, checking and citing original educational questions.", kinds: ["reference"] },
];

export default function QuestionResources() {
  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>({});
  const { t } = useLanguage();
  return (
    <main className="qr-page ed-shell">
      <><AppMast /><AppRail /></>
      <header className="qr-top">
        <Link to="/study-tools"><ArrowLeft size={16}/> {t("Study workspace")}</Link>
        <span><b>R</b> <em>RECALLDOSE</em></span>
        <LanguageToggle />
      </header>
      <section className="qr-shell">
        <div className="qr-heading">
          <span><Library size={15}/> {t("ACADEMIC RESOURCE DIRECTORY")}</span>
          <h1>{t("Build knowledge from")} <em>{t("trusted sources.")}</em></h1>
          <p>{t("Curated question banks, medical academies and academic references for students across health-science programs.")}</p>
        </div>
        <div className="qr-note">
          <ShieldCheck size={19}/>
          <div>
            <strong>{t("Important: external access is not a content license")}</strong>
            <p>{t("RecallDose links to these providers; it does not scrape or claim ownership of their questions. We can only import or adapt material when its exact license or written permission allows it. Imported questions must retain attribution, source URL, license details and academic-review status. Paid question banks and university exams are not copied into RecallDose.")}</p>
          </div>
        </div>
        {groups.map((group) => (
          <section className="qr-group" key={group.title}>
            <div className="qr-group-heading">
              <h2>{t(group.title)}</h2>
              <p>{t(group.description)}</p>
            </div>
            <div className="qr-grid">
              {items.filter((item) => group.kinds.includes(item.kind)).slice(0, openGroups[group.title] ? undefined : 4).map((item) => (
                <article className="qr-card" key={item.name}>
                  <div className="qr-card-icon">
                    {item.kind === "reference" ? <Microscope size={20}/> : item.kind === "open" ? <BookOpen size={20}/> : <FileQuestion size={20}/>}
                  </div>
                  <span className="qr-category">{t(item.category)}</span>
                  <h3>{item.name}</h3>
                  <p>{t(item.description)}</p>
                  <small>{t(item.access)}</small>
                  <div className="qr-caution">{t(item.note)}</div>
                  <a href={item.url} target="_blank" rel="noopener noreferrer">{t("Open resource")} <ExternalLink size={14}/></a>
                </article>
              ))}
              {items.filter((item) => group.kinds.includes(item.kind)).length > 4 ? (
                <button type="button" className="insight-more" onClick={() => setOpenGroups((current: Record<string, boolean>) => ({ ...current, [group.title]: !current[group.title] }))}>
                  {openGroups[group.title] ? t("Show fewer") : t("Show all in this group")}
                </button>
              ) : null}
            </div>
          </section>
        ))}
        <div className="qr-note qr-next-step">
          <GraduationCap size={20}/>
          <div>
            <strong>{t("How RecallDose will build its own trusted question bank")}</strong>
            <p>{t("Prioritize original faculty/educator-written questions, student-contributed drafts and questions adapted from explicitly compatible open licenses. Keep every submission as DRAFT until the answer, explanation, source and academic reviewer are recorded and approved.")}</p>
          </div>
        </div>
      </section>
    </main>
  );
}
