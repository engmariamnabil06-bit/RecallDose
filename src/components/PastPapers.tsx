import { useEffect, useState } from "react";
import { ArrowRight, Check, FileText, Trash2, Upload, X } from "lucide-react";
import { apiUrl } from "../lib/api";
import { useLanguage } from "../lib/i18n";
import "../styles/past-papers.css";
import { apiMessage } from "../lib/apiMessage";

/**
 * Past papers: the second section of the exam card, so there is no second place
 * to look for an exam.
 *
 * A paper is uploaded, read into questions, and sat in exam mode. The faculty
 * gives no answer key, so the sitting ends with the student marking her own
 * answers rather than with a score the site cannot honestly compute.
 */

type Paper = { id: string; title: string; fileName: string | null; questionCount: number; uploadedAt: string };
type PaperQuestion = { stem: string; options: string[] };
type Sitting = { paper: Paper; questions: PaperQuestion[] };

export default function PastPapers() {
  const { t, tn, isArabic } = useLanguage();
  const [papers, setPapers] = useState<Paper[]>([]);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [sitting, setSitting] = useState<Sitting | null>(null);
  const [picks, setPicks] = useState<Record<number, number>>({});
  const [marks, setMarks] = useState<Record<number, boolean>>({});
  const [submitted, setSubmitted] = useState(false);

  const locale = isArabic ? "ar-EG-u-nu-latn" : "en-GB";
  const day = (iso: string) => new Date(iso).toLocaleDateString(locale, { day: "numeric", month: "short" });

  async function load() {
    try {
      const response = await fetch(apiUrl("/api/past-papers"), { credentials: "include" });
      const payload = await response.json().catch(() => ({}));
      if (response.ok) setPapers(Array.isArray(payload.papers) ? payload.papers : []);
    } catch { /* the section simply stays empty */ }
  }

  useEffect(() => { void load(); }, []);

  async function upload(file: File) {
    setBusy("upload"); setError("");
    try {
      const body = new FormData();
      body.append("file", file);
      const response = await fetch(apiUrl("/api/past-papers"), { method: "POST", credentials: "include", body });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(apiMessage(payload, t, "That upload did not go through. Try again."));
      await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : t("That upload did not go through. Try again."));
    } finally { setBusy(""); }
  }

  async function open(id: string) {
    setBusy(id); setError("");
    try {
      const response = await fetch(apiUrl(`/api/past-papers/${encodeURIComponent(id)}`), { credentials: "include" });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(apiMessage(payload, t, "Could not open that paper in exam mode."));
      setSitting({ paper: payload.paper as Paper, questions: Array.isArray(payload.paper?.questions) ? payload.paper.questions : [] });
      setPicks({}); setMarks({}); setSubmitted(false);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : t("Could not open that paper in exam mode."));
    } finally { setBusy(""); }
  }

  async function remove(id: string) {
    setBusy(id); setError("");
    try {
      const response = await fetch(apiUrl(`/api/past-papers/${encodeURIComponent(id)}`), { method: "DELETE", credentials: "include" });
      if (!response.ok) throw new Error(t("Could not remove that paper. Try again."));
      await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : t("Could not remove that paper. Try again."));
    } finally { setBusy(""); }
  }

  if (sitting) {
    const total = sitting.questions.length;
    const answered = Object.keys(picks).length;
    const marked = Object.keys(marks).length;
    const right = Object.values(marks).filter(Boolean).length;
    const missed = marked - right;
    // A score is only a score when every question has been marked. Until then
    // the paper reports what the student has done - answered, marked, right,
    // missed - because a count of ticks is not a mark the faculty gave.
    const everyOneMarked = total > 0 && marked === total;
    return <section className="insight-panel pp-panel">
      <div className="pp-head">
        <span className="pp-chip">{t("PAST PAPER")}</span>
        <span className="pp-prov">{tn("From your faculty · uploaded {date}", { date: day(sitting.paper.uploadedAt) })}</span>
        <button type="button" className="pp-close" onClick={() => setSitting(null)} aria-label={t("Close")}><X size={16} /></button>
      </div>

      {sitting.questions.map((question, index) => <article className="pp-question" key={index}>
        <strong dir="auto">{index + 1}. {question.stem}</strong>
        <div className="pp-options">
          {question.options.map((option, optionIndex) => <button
            key={optionIndex}
            type="button"
            className={`pp-option ${picks[index] === optionIndex ? "is-picked" : ""}`}
            disabled={submitted}
            onClick={() => setPicks((current) => ({ ...current, [index]: optionIndex }))}
          ><span dir="auto">{option}</span></button>)}
        </div>
        {submitted && <div className="pp-mark">
          <button type="button" className={`pp-mark-btn ${marks[index] === true ? "is-right" : ""}`} onClick={() => setMarks((current) => ({ ...current, [index]: true }))}><Check size={14} /> {t("I got it")}</button>
          <button type="button" className={`pp-mark-btn ${marks[index] === false ? "is-wrong" : ""}`} onClick={() => setMarks((current) => ({ ...current, [index]: false }))}><X size={14} /> {t("I missed it")}</button>
        </div>}
      </article>)}

      <p className="pp-foot">{t("You mark this yourself - the faculty gave no answer key.")}</p>

      {submitted ? <div className="pp-score">
        <div className="pp-tally">
          {answered > 0 && <span>{tn("Answered {answered} of {total}", { answered, total })}</span>}
          <span>{tn("Marked {marked} of {total} - {right} right, {missed} missed", { marked, total, right, missed })}</span>
        </div>
        {/* A fraction is two left-to-right runs inside a right-to-left line, so
            without an isolate the browser draws "2 / 3" as "3 / 2" and the
            student reads three out of two. Isolate it rather than swapping the
            numbers, which would break the English side. */}
        {everyOneMarked && <strong>{t("Your score")}: <span dir="ltr" style={{ unicodeBidi: "isolate" }}>{right} / {total}</span></strong>}
        <button type="button" className="feature-secondary-button" onClick={() => setSitting(null)}>{t("Close")}</button>
      </div> : <button type="button" className="feature-primary-button" onClick={() => setSubmitted(true)}>
        {t("Submit")} <ArrowRight size={16} />
      </button>}
    </section>;
  }

  return <section className="insight-panel pp-panel">
    <div className="insight-panel-title"><FileText size={19} /><h2>{t("Past papers")}</h2></div>
    <p className="insight-note">{t("We read the questions out of it and set it up for exam mode.")}</p>

    <label className={`pp-drop ${busy === "upload" ? "is-busy" : ""}`}>
      <input
        type="file"
        accept=".pdf,.png,.jpg,.jpeg,.webp,.txt,.md"
        onChange={(event) => { const file = event.target.files?.[0]; if (file) void upload(file); event.target.value = ""; }}
        hidden
      />
      <Upload size={18} aria-hidden="true" />
      <span>{busy === "upload" ? t("Reading the paper…") : t("Upload an old paper - photo or PDF")}</span>
      <small>{t("PDF, photo or text")} · {tn("Up to {m} MB", { m: 4 })}</small>
    </label>

    {error && <p className="insight-error" role="alert">{error}</p>}

    {papers.length === 0 ? <p className="insight-empty">{t("No past papers yet. Upload one and it becomes exam mode.")}</p> : <div className="pp-list">
      {papers.map((paper) => <article className="pp-row" key={paper.id}>
        <div className="pp-row-copy">
          <strong dir="auto">{paper.title}</strong>
          <small>{tn("{n} questions", { n: paper.questionCount })} · {tn("Uploaded {date}", { date: day(paper.uploadedAt) })}</small>
        </div>
        <div className="pp-row-actions">
          <button type="button" className="feature-secondary-button" disabled={busy === paper.id} onClick={() => void open(paper.id)}>{busy === paper.id ? t("Reading the paper…") : t("Sit")}</button>
          <button type="button" className="pp-trash" aria-label={t("Delete this paper")} disabled={busy === paper.id} onClick={() => void remove(paper.id)}><Trash2 size={15} /></button>
        </div>
      </article>)}
    </div>}

    <p className="pp-note">{t("This paper is yours only. Nobody else sees it.")}</p>
  </section>;
}
