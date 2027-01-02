import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Archive, BadgeCheck, Check, FileText, GraduationCap, Info, LoaderCircle, Play, Plus, Sparkles, Trash2, University as UniversityIcon, X } from "lucide-react";
import AppMast from "../components/AppMast";
import AppRail from "../components/AppRail";
import { apiUrl } from "../lib/api";
import { apiMessage } from "../lib/apiMessage";
import { useLanguage } from "../lib/i18n";
import { useIsAdmin } from "../lib/isAdmin";
import { bankPaperTitle, bankProvenanceLine } from "../lib/examCopy";
import "./exam-bank.css";

type University = { name: string; nameAr: string; city: string };
type YearOption = { id: string; label: string; labelAr: string };
type TaxonomyRow = { name: string; paperCount: number; questionCount: number; years: string[]; subjects: string[] };

type Paper = {
  id: string;
  title: string;
  university: string;
  year: string;
  subject: string;
  description: string;
  questionCount: number;
  durationMinutes: number | null;
  contributedAt: string;
  provenance: { kind: "student" | "teacher" | "ai"; label: string; formatVerified: boolean; formatNote: string | null; sourceYear: string | null };
};

type PaperQuestion = {
  id: string;
  stem: string;
  options: Array<{ id: string; text: string }>;
  topic: string | null;
  difficulty: string | null;
  provenanceLabel: string;
  provenanceKind: "student" | "teacher" | "ai";
};

type DraftQuestion = { stem: string; options: string[]; correctIndex: number; explanation: string };

const blankQuestion = (): DraftQuestion => ({ stem: "", options: ["", "", "", ""], correctIndex: 0, explanation: "" });

/**
 * The past-exam bank.
 *
 * The page says out loud, in the header and again on every paper, that nothing
 * here is a copy of a real paper: each question was written by a student, a
 * teacher or the AI, and carries the line that says which. A faculty's paper
 * format is never printed unless somebody verified it.
 */
export default function ExamBank() {
  const { t, tn } = useLanguage();
  const navigate = useNavigate();
  /**
   * Reading the bank is a student's page; adding to it is not. The authoring
   * panel, the subject-based writer (which publishes its papers into the shared
   * bank, so it adds to it) and the list of what this account has contributed
   * are drawn only for an administrator, and both write endpoints refuse a
   * student too.
   */
  const isAdmin = useIsAdmin();
  /**
   * Answering a paper is the exam runner, not a second one built here: the
   * bank hands the paper to the exams page, which starts the attempt and
   * scores it exactly as it does for any other exam.
   */
  const startAnswering = (paperId: string) => navigate(`/exams?start=${encodeURIComponent(paperId)}`);
  const [universities, setUniversities] = useState<University[]>([]);
  const [years, setYears] = useState<YearOption[]>([]);
  const [subjects, setSubjects] = useState<string[]>([]);
  const [taxonomy, setTaxonomy] = useState<TaxonomyRow[]>([]);
  const [totals, setTotals] = useState({ papers: 0, questions: 0 });
  const [totalsReady, setTotalsReady] = useState(false);
  const [scope, setScope] = useState<{ faculty: string; year: string; signedIn: boolean } | null>(null);

  const [university, setUniversity] = useState("");
  const [year, setYear] = useState("");
  const [subject, setSubject] = useState("");
  const [papers, setPapers] = useState<Paper[]>([]);
  const [loadingPapers, setLoadingPapers] = useState(true);
  const [openPaper, setOpenPaper] = useState<{ paper: Paper; questions: PaperQuestion[]; formatNotice: string } | null>(null);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const [contributing, setContributing] = useState(false);
  const [draft, setDraft] = useState<{ university: string; year: string; subject: string; sourceYear: string; kind: "student" | "teacher"; contributorLabel: string; questions: DraftQuestion[] }>(
    { university: "", year: "", subject: "", sourceYear: "", kind: "student", contributorLabel: "", questions: [blankQuestion()] },
  );
  const [mine, setMine] = useState<Array<{ id: string; title: string; status: string; questionCount: number; provenance: { label: string } }>>([]);
  const [generateTopic, setGenerateTopic] = useState("");
  const [generateCount, setGenerateCount] = useState(6);

  async function loadIndex() {
    const response = await fetch(apiUrl("/api/exam-bank"), { credentials: "include" });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) { setError(apiMessage(payload, t, "Could not load the exam bank. Try again.")); return; }
    setUniversities(Array.isArray(payload.universities) ? payload.universities : []);
    setYears(Array.isArray(payload.years) ? payload.years : []);
    setSubjects(Array.isArray(payload.subjectSuggestions) ? payload.subjectSuggestions : []);
    setTaxonomy(Array.isArray(payload.taxonomy) ? payload.taxonomy : []);
    setTotals(payload.totals ?? { papers: 0, questions: 0 });
    setScope(payload.scope ?? null);
    setTotalsReady(true);
    return payload.scope ?? null;
  }

  async function loadPapers(next: { university?: string; year?: string; subject?: string } = {}) {
    setLoadingPapers(true);
    const query = new URLSearchParams();
    const u = next.university ?? university;
    const y = next.year ?? year;
    const s = next.subject ?? subject;
    if (u) query.set("university", u);
    if (y) query.set("year", y);
    if (s) query.set("subject", s);
    try {
      const response = await fetch(apiUrl(`/api/exam-bank/papers?${query.toString()}`), { credentials: "include" });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) { setError(apiMessage(payload, t, "Could not load the papers. Try again.")); return; }
      setPapers(Array.isArray(payload.papers) ? payload.papers : []);
    } finally { setLoadingPapers(false); }
  }

  async function loadMine() {
    const response = await fetch(apiUrl("/api/exam-bank/mine"), { credentials: "include" });
    const payload = await response.json().catch(() => ({}));
    if (response.ok) setMine(Array.isArray(payload.papers) ? payload.papers : []);
  }

  useEffect(() => {
    let active = true;
    void (async () => {
      const own = await loadIndex();
      if (!active) return;
      // Open on the student's own year. The faculty is applied on the server;
      // a year left blank hides every paper, because a paper is written for one.
      const ownYear = String((own as any)?.year ?? "").match(/[1-6]/)?.[0] ?? "";
      if (ownYear) setYear(ownYear);
      await loadPapers({ university: "", year: ownYear, subject: "" });
    })();
    return () => { active = false; };
  }, []);

  useEffect(() => { if (isAdmin) void loadMine(); }, [isAdmin]);

  /** The subjects the chosen university actually has papers for, plus suggestions. */
  const subjectOptions = useMemo(() => {
    const fromBank = taxonomy.find((row) => row.name.toLowerCase() === university.toLowerCase())?.subjects ?? [];
    return [...new Set([...fromBank, ...subjects])];
  }, [taxonomy, subjects, university]);

  async function open(paperId: string) {
    setBusy(paperId); setError(""); setNotice("");
    try {
      const response = await fetch(apiUrl(`/api/exam-bank/papers/${paperId}`), { credentials: "include" });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(apiMessage(payload, t, "Could not open that paper."));
      setOpenPaper({ paper: payload.paper, questions: payload.questions ?? [], formatNotice: payload.formatNotice ?? "" });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : t("Could not open that paper."));
    } finally { setBusy(""); }
  }

  function setQuestion(index: number, patch: Partial<DraftQuestion>) {
    setDraft((current) => ({
      ...current,
      questions: current.questions.map((question, position) => position === index ? { ...question, ...patch } : question),
    }));
  }

  async function submitContribution() {
    setBusy("contribute"); setError(""); setNotice("");
    try {
      const response = await fetch(apiUrl("/api/exam-bank/contribute"), {
        method: "POST", credentials: "include", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          university: draft.university || university,
          year: draft.year || year,
          subject: draft.subject || subject,
          sourceYear: draft.sourceYear || null,
          kind: draft.kind,
          contributorLabel: draft.contributorLabel || null,
          questions: draft.questions.map((question) => ({
            stem: question.stem,
            options: question.options.filter((option) => option.trim()),
            correctIndex: question.options.filter((option) => option.trim()).findIndex((option) => option === question.options[question.correctIndex]),
            explanation: question.explanation,
          })),
        }),
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(apiMessage(payload, t, "Could not save that paper. Try again."));
      setNotice(payload.notice ?? t("Saved."));
      setContributing(false);
      setDraft({ university: "", year: "", subject: "", sourceYear: "", kind: "student", contributorLabel: "", questions: [blankQuestion()] });
      await loadMine();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : t("Could not save that paper. Try again."));
    } finally { setBusy(""); }
  }

  async function generate() {
    setBusy("generate"); setError(""); setNotice("");
    try {
      const response = await fetch(apiUrl("/api/exam-bank/generate"), {
        method: "POST", credentials: "include", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          university: draft.university || university,
          year: draft.year || year,
          subject: draft.subject || subject,
          topic: generateTopic,
          count: generateCount,
        }),
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(apiMessage(payload, t, "The question writer did not answer. Try again."));
      setNotice(payload.notice ?? t("Practice questions added."));
      await Promise.all([loadIndex(), loadPapers()]);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : t("The question writer did not answer. Try again."));
    } finally { setBusy(""); }
  }

  const scopeExplanation = !scope || !scope.signedIn
    ? t("Sign in to see the papers for your faculty and year.")
    : !scope.year
      ? t("Your profile has no year yet. Open your profile, set your faculty and year, then come back: the bank shows the papers for your year.")
      : t("No papers for this year and subject yet. Try another year or another subject from the lists above.");

  return (
    <main className="eb-page ed-shell">
      <><AppMast /><AppRail /></>
      <section className="eb-shell">
        <div className="eb-heading">
          <span className="eb-kicker"><Archive size={15} /> {t("PAST EXAMS, HONESTLY")}</span>
          <h1>{t("Every paper for your faculty, in one place.")}</h1>
          <p>
            {t("Choose your university, your year and your subject, and see what exists. Nothing here is a copied exam paper: every question was written by a teacher or by the app itself, and each one says which. Where nobody has confirmed how a faculty sets its paper, this page shows no format and no timing rather than a guess.")}
          </p>
          <div className="eb-totals" aria-live="polite">
            {totalsReady ? (
              <>
                <span>{tn("{n} papers", { n: totals.papers })}</span>
                <span>{tn("{n} questions", { n: totals.questions })}</span>
              </>
            ) : (
              <span className="eb-totals-waiting">{t("Counting the papers…")}</span>
            )}
          </div>
        </div>

        {error && <p className="eb-error" role="alert">{error}</p>}
        {notice && <p className="eb-notice" role="status">{notice}</p>}

        <section className="eb-panel">
          <h2><GraduationCap size={17} /> {t("Pick your paper")}</h2>
          <div className="eb-filters">
            <label>
              <span>{t("University")}</span>
              <select value={university} onChange={(event) => { setUniversity(event.target.value); void loadPapers({ university: event.target.value }); }}>
                <option value="">{t("Any university")}</option>
                {universities.map((entry) => <option key={entry.name} value={entry.name}>{entry.name}</option>)}
              </select>
            </label>
            <label>
              <span>{t("Year")}</span>
              <select value={year} onChange={(event) => { setYear(event.target.value); void loadPapers({ year: event.target.value }); }}>
                <option value="">{t("Any year")}</option>
                {years.map((entry) => <option key={entry.id} value={entry.id}>{t(entry.label)}</option>)}
              </select>
            </label>
            <label>
              <span>{t("Subject")}</span>
              <select value={subject} onChange={(event) => { setSubject(event.target.value); void loadPapers({ subject: event.target.value }); }}>
                <option value="">{t("Any subject")}</option>
                {subjectOptions.map((name) => <option key={name} value={name}>{name}</option>)}
              </select>
            </label>
          </div>
        </section>

        <section className="eb-panel">
          <h2><FileText size={17} /> {t("Papers that exist")}</h2>
          {loadingPapers ? (
            <div className="eb-empty">
              <p role="status" className="eb-waiting"><LoaderCircle size={16} className="eb-spin" /> {t("Loading the papers…")}</p>
            </div>
          ) : papers.length === 0 ? (
            <div className="eb-empty">
              <p>{!university && !year && !subject ? scopeExplanation : t("Nothing for this combination yet. That is the honest answer, not a loading state.")}</p>
              {isAdmin && (
                <button className="eb-secondary" onClick={() => { setContributing(true); setDraft((current) => ({ ...current, university: university || current.university, year: year || current.year, subject: subject || current.subject })); }}>
                  <Plus size={15} /> {t("Add the first paper for it")}
                </button>
              )}
            </div>
          ) : (
            <div className="eb-papers">
              {papers.map((paper) => (
                <article key={paper.id} className="eb-paper">
                  <div className="eb-paper-head">
                    <div>
                      <strong>{bankPaperTitle({ university: paper.university, year: paper.year, subject: paper.subject, kind: paper.provenance.kind, formatVerified: paper.provenance.formatVerified }, t) || paper.title}</strong>
                      <small>{tn("{n} questions", { n: paper.questionCount })} · {bankProvenanceLine({ university: paper.university, subject: paper.subject, kind: paper.provenance.kind, formatVerified: paper.provenance.formatVerified }, t)}</small>
                    </div>
                    <span className={`eb-tag eb-tag-${paper.provenance.kind}`}>
                      {paper.provenance.kind === "teacher" ? t("Teacher") : paper.provenance.kind === "student" ? t("Student") : t("Generated")}
                    </span>
                  </div>
                  <div className="eb-paper-meta">
                    {paper.provenance.formatVerified ? (
                      <span className="eb-verified"><BadgeCheck size={14} /> {paper.provenance.formatNote || t("Format verified")}</span>
                    ) : (
                      <span className="eb-unverified"><Info size={14} /> {t("Format not verified for this faculty")}</span>
                    )}
                    {paper.durationMinutes ? <span>{tn("{n} minutes", { n: paper.durationMinutes })}</span> : null}
                  </div>
                  <div className="eb-paper-actions">
                    <button className="eb-primary" onClick={() => startAnswering(paper.id)}>
                      <Play size={15} /> {t("Start answering")}
                    </button>
                    <button className="eb-secondary" onClick={() => void open(paper.id)} disabled={busy === paper.id}>
                      {busy === paper.id ? <><LoaderCircle className="eb-spin" size={15} /> {t("Opening…")}</> : t("Read the questions")}
                    </button>
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>

        {isAdmin && <section className="eb-panel">
          <h2><Plus size={17} /> {t("Add a paper you know")}</h2>
          <p className="eb-hint">
            {t("Type the questions yourself, from memory or from your own work. Do not upload or paste a real paper: it belongs to whoever wrote it. A reviewer publishes it before anyone else sees it.")}
          </p>
          {!contributing ? (
            <button className="eb-secondary" onClick={() => { setContributing(true); setDraft((current) => ({ ...current, university: university || current.university, year: year || current.year, subject: subject || current.subject })); }}>
              <Plus size={15} /> {t("Start a contribution")}
            </button>
          ) : (
            <div className="eb-contribute">
              <div className="eb-filters">
                <label>
                  <span>{t("University")}</span>
                  <select value={draft.university} onChange={(event) => setDraft({ ...draft, university: event.target.value })}>
                    <option value="">{t("Choose…")}</option>
                    {universities.map((entry) => <option key={entry.name} value={entry.name}>{entry.name}</option>)}
                  </select>
                </label>
                <label>
                  <span>{t("Year")}</span>
                  <select value={draft.year} onChange={(event) => setDraft({ ...draft, year: event.target.value })}>
                    <option value="">{t("Choose…")}</option>
                    {years.map((entry) => <option key={entry.id} value={entry.id}>{t(entry.label)}</option>)}
                  </select>
                </label>
                <label>
                  <span>{t("Subject")}</span>
                  <input list="eb-subjects" value={draft.subject} onChange={(event) => setDraft({ ...draft, subject: event.target.value })} placeholder={t("Pathology")} />
                  <datalist id="eb-subjects">{subjectOptions.map((name) => <option key={name} value={name} />)}</datalist>
                </label>
                <label>
                  <span>{t("Sitting year (optional)")}</span>
                  <input value={draft.sourceYear} onChange={(event) => setDraft({ ...draft, sourceYear: event.target.value })} placeholder="2024" />
                </label>
                <label>
                  <span>{t("Who wrote this")}</span>
                  <select value={draft.kind} onChange={(event) => setDraft({ ...draft, kind: event.target.value === "teacher" ? "teacher" : "student" })}>
                    <option value="student">{t("A student")}</option>
                    <option value="teacher">{t("A teacher")}</option>
                  </select>
                </label>
                <label>
                  <span>{t("Your line, shown on every question")}</span>
                  <input value={draft.contributorLabel} onChange={(event) => setDraft({ ...draft, contributorLabel: event.target.value })} placeholder={t("a 3rd-year student")} />
                </label>
              </div>

              <ol className="eb-questions">
                {draft.questions.map((question, index) => (
                  <li key={index}>
                    <div className="eb-question-head">
                      <strong>{tn("Question {n}", { n: index + 1 })}</strong>
                      {draft.questions.length > 1 && (
                        <button type="button" className="eb-icon" onClick={() => setDraft({ ...draft, questions: draft.questions.filter((_, position) => position !== index) })} aria-label={t("Remove this question")}>
                          <Trash2 size={14} />
                        </button>
                      )}
                    </div>
                    <textarea value={question.stem} onChange={(event) => setQuestion(index, { stem: event.target.value })} placeholder={t("The question, in the words you would ask it.")} rows={2} />
                    <div className="eb-options">
                      {question.options.map((option, optionIndex) => (
                        <label key={optionIndex} className={question.correctIndex === optionIndex ? "is-correct" : ""}>
                          <input
                            type="radio"
                            name={`correct-${index}`}
                            checked={question.correctIndex === optionIndex}
                            onChange={() => setQuestion(index, { correctIndex: optionIndex })}
                            aria-label={tn("Mark option {n} as the answer", { n: optionIndex + 1 })}
                          />
                          <input value={option} onChange={(event) => setQuestion(index, { options: question.options.map((value, position) => position === optionIndex ? event.target.value : value) })} placeholder={`${t("Option")} ${String.fromCharCode(65 + optionIndex)}`} />
                          {question.correctIndex === optionIndex && <Check size={14} />}
                        </label>
                      ))}
                    </div>
                    <textarea value={question.explanation} onChange={(event) => setQuestion(index, { explanation: event.target.value })} placeholder={t("Why that answer is right (optional, but it is what makes the question teach something).")} rows={2} />
                  </li>
                ))}
              </ol>

              <div className="eb-contribute-actions">
                <button className="eb-secondary" onClick={() => setDraft({ ...draft, questions: [...draft.questions, blankQuestion()] })}><Plus size={15} /> {t("Another question")}</button>
                <button className="eb-primary" onClick={() => void submitContribution()} disabled={busy === "contribute"}>
                  {busy === "contribute" ? <><LoaderCircle className="eb-spin" size={15} /> {t("Saving…")}</> : t("Send for review")}
                </button>
                <button className="eb-ghost" onClick={() => setContributing(false)}><X size={15} /> {t("Cancel")}</button>
              </div>
            </div>
          )}
        </section>}

        {isAdmin && <section className="eb-panel">
          <h2><Sparkles size={17} /> {t("Practice questions for this subject")}</h2>
          <p className="eb-hint">
            {t("The app writes practice questions for the subject you chose. They are not a past paper and they do not claim to follow your faculty's format; they are extra questions on the same material.")}
          </p>
          <div className="eb-generate">
            <input value={generateTopic} onChange={(event) => setGenerateTopic(event.target.value)} placeholder={t("Topic, if you want to narrow it (optional)")} />
            <select value={generateCount} onChange={(event) => setGenerateCount(Number(event.target.value))}>
              {[4, 6, 8, 10].map((value) => <option key={value} value={value}>{tn("{n} questions", { n: value })}</option>)}
            </select>
            <button className="eb-primary" onClick={() => void generate()} disabled={busy === "generate" || !(draft.university || university) || !(draft.year || year) || !(draft.subject || subject)}>
              {busy === "generate" ? <><LoaderCircle className="eb-spin" size={15} /> {t("Writing…")}</> : t("Write them")}
            </button>
          </div>
          {!(draft.university || university) && <p className="eb-hint">{t("Choose a university, a year and a subject first.")}</p>}
        </section>}

        {isAdmin && mine.length > 0 && (
          <section className="eb-panel">
            <h2><UniversityIcon size={17} /> {t("What you have contributed")}</h2>
            <div className="eb-papers">
              {mine.map((paper) => (
                <article key={paper.id} className="eb-paper">
                  <div className="eb-paper-head">
                    <div>
                      <strong>{paper.title}</strong>
                      <small>{tn("{n} questions", { n: paper.questionCount })} · {paper.provenance.label}</small>
                    </div>
                    <span className={`eb-tag ${paper.status === "PUBLISHED" ? "eb-tag-teacher" : ""}`}>
                      {paper.status === "PUBLISHED" ? t("Published") : t("In review")}
                    </span>
                  </div>
                </article>
              ))}
            </div>
          </section>
        )}
      </section>

      {openPaper && (
        <div className="eb-modal" role="dialog" aria-modal="true" aria-label={openPaper.paper.title}>
          <div className="eb-modal-body">
            <div className="eb-modal-head">
              <div>
                <h2>{bankPaperTitle({ university: openPaper.paper.university, year: openPaper.paper.year, subject: openPaper.paper.subject, kind: openPaper.paper.provenance.kind, formatVerified: openPaper.paper.provenance.formatVerified }, t) || openPaper.paper.title}</h2>
                <p>{bankProvenanceLine({ university: openPaper.paper.university, subject: openPaper.paper.subject, kind: openPaper.paper.provenance.kind, formatVerified: openPaper.paper.provenance.formatVerified }, t)}</p>
              </div>
              <button className="eb-icon" onClick={() => setOpenPaper(null)} aria-label={t("Close")}><X size={18} /></button>
            </div>
            {openPaper.paper.description && <p className="eb-hint">{openPaper.paper.description}</p>}
            <p className="eb-unverified"><Info size={14} /> {openPaper.formatNotice}</p>
            <div className="eb-modal-actions">
              <button className="eb-primary" onClick={() => startAnswering(openPaper.paper.id)}>
                <Play size={15} /> {t("Start answering this paper")}
              </button>
            </div>
            <ol className="eb-read">
              {openPaper.questions.map((question, index) => (
                <li key={question.id}>
                  <strong>{question.stem}</strong>
                  <div className="eb-read-options">
                    {question.options.map((option, optionIndex) => (
                      <span key={option.id}>{String.fromCharCode(65 + optionIndex)}. {option.text}</span>
                    ))}
                  </div>
                  <small className={`eb-provenance eb-provenance-${question.provenanceKind}`}>{question.provenanceLabel}</small>
                </li>
              ))}
            </ol>
          </div>
        </div>
      )}
    </main>
  );
}
