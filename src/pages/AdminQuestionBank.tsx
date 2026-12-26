import { useEffect, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import AppMast from "../components/AppMast";
import AppRail from "../components/AppRail";
import { ArrowLeft, BookOpenCheck, CheckCircle2, ClipboardList, PenLine, Plus, ShieldCheck } from "lucide-react";
import { apiUrl } from "../lib/api";
import "./admin-question-bank.css";

type QuestionRecord = {
  id: string;
  text: string;
  subject: string | null;
  topic: string | null;
  difficulty: string;
  type?: string;
  markingPoints?: string[] | null;
  faculty?: string | null;
  year?: string | null;
  reviewStatus: "DRAFT" | "APPROVED" | "ARCHIVED";
  sourceTitle: string | null;
  sourceReference: string | null;
  sourcePage: string | null;
  options: Array<{ id: string; text: string; isCorrect: boolean }>;
};

const emptyOptions = ["", "", "", ""];

export default function AdminQuestionBank() {
  const [questions, setQuestions] = useState<QuestionRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [allowed, setAllowed] = useState<boolean | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [text, setText] = useState("");
  const [explanation, setExplanation] = useState("");
  const [subject, setSubject] = useState("");
  const [topic, setTopic] = useState("");
  const [faculty, setFaculty] = useState("");
  const [year, setYear] = useState("");
  const [difficulty, setDifficulty] = useState("MEDIUM");
  const [sourceTitle, setSourceTitle] = useState("");
  const [sourceReference, setSourceReference] = useState("");
  const [sourcePage, setSourcePage] = useState("");
  const [options, setOptions] = useState(emptyOptions);
  const [correctIndex, setCorrectIndex] = useState(0);
  // The bank is meant to be filled per faculty and year, so the list has to be
  // filterable the same way an exam is scoped.
  const [filterFaculty, setFilterFaculty] = useState("");
  const [filterYear, setFilterYear] = useState("");
  const [wText, setWText] = useState("");
  const [wSubject, setWSubject] = useState("");
  const [wTopic, setWTopic] = useState("");
  const [wDifficulty, setWDifficulty] = useState("MEDIUM");
  const [wModelAnswer, setWModelAnswer] = useState("");
  const [wExplanation, setWExplanation] = useState("");
  const [wPoints, setWPoints] = useState(["", ""]);
  const [wSourceTitle, setWSourceTitle] = useState("");
  const [wSourceReference, setWSourceReference] = useState("");
  const [wSourcePage, setWSourcePage] = useState("");

  async function loadQuestions() {
    setLoading(true);
    setError("");
    try {
      const meResponse = await fetch(apiUrl("/api/auth/me"), { credentials: "include" });
      const me = await meResponse.json().catch(() => ({}));
      if (!meResponse.ok) throw new Error(me.message || "Please sign in.");
      if (me.user?.role !== "ADMIN") {
        setAllowed(false);
        return;
      }
      setAllowed(true);
      const response = await fetch(apiUrl("/api/admin/questions"), { credentials: "include" });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(payload.message || "Could not load the question bank.");
      setQuestions(Array.isArray(payload.questions) ? payload.questions : []);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not load the admin workspace.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { void loadQuestions(); }, []);

  const shownQuestions = questions.filter((question) => {
    const faculty = filterFaculty.trim().toLowerCase();
    const year = filterYear.trim().toLowerCase();
    const matchesFaculty = !faculty || (question.faculty || "").toLowerCase().includes(faculty);
    const matchesYear = !year || (question.year || "").toLowerCase().includes(year);
    return matchesFaculty && matchesYear;
  });

  async function createDraft(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    setBusy(true); setError(""); setNotice("");
    try {
      const response = await fetch(apiUrl("/api/admin/questions"), {
        method: "POST", credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          text, explanation, subject, topic, faculty, year, difficulty, sourceTitle, sourceReference, sourcePage,
          options: options.map((option, index) => ({ text: option, isCorrect: index === correctIndex })),
        }),
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(payload.message || "Could not create this question.");
      setNotice(payload.message || "Draft saved. It is not visible to students until approved.");
      setText(""); setExplanation(""); setOptions(emptyOptions); setSourceTitle(""); setSourceReference(""); setSourcePage("");
      await loadQuestions();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not save this draft.");
    } finally { setBusy(false); }
  }

  async function createWritten(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    setBusy(true); setError(""); setNotice("");
    try {
      const response = await fetch(apiUrl("/api/admin/questions/written"), {
        method: "POST", credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          text: wText, subject: wSubject, topic: wTopic, difficulty: wDifficulty,
          modelAnswer: wModelAnswer, explanation: wExplanation,
          markingPoints: wPoints.map((point) => point.trim()).filter(Boolean),
          sourceTitle: wSourceTitle, sourceReference: wSourceReference, sourcePage: wSourcePage,
        }),
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(payload.message || "Could not create this written question.");
      setNotice(payload.message || "Written question drafted. Approve it before it can appear in an exam.");
      setWText(""); setWModelAnswer(""); setWExplanation(""); setWPoints(["", ""]);
      setWSourceTitle(""); setWSourceReference(""); setWSourcePage("");
      await loadQuestions();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not save this written question.");
    } finally { setBusy(false); }
  }

  async function moderate(id: string, action: "approve" | "archive") {
    if (busy) return;
    setBusy(true); setError(""); setNotice("");
    try {
      const response = await fetch(apiUrl(`/api/admin/questions/${id}/${action}`), {
        method: "POST", credentials: "include",
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(payload.message || "Could not update this question.");
      setNotice(payload.message || "Question status updated.");
      await loadQuestions();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not update this question.");
    } finally { setBusy(false); }
  }

  return <main className="aq-page ed-shell">
      <><AppMast /><AppRail /></>
    <div className="admin-crumbs"><Link to="/dashboard"><ArrowLeft size={16}/> Dashboard</Link><Link to="/admin/exams">Exam Builder →</Link></div>
    <div className="aq-shell">
      <section className="aq-heading"><span className="aq-kicker"><BookOpenCheck size={16}/> CONTENT QUALITY WORKSPACE</span><h1>Question bank <em>review.</em></h1><p>Create source-linked questions, check their answers, and approve them before they become available to learners.</p></section>
      {allowed === false ? <section className="aq-panel aq-denied"><ShieldCheck size={24}/><h2>Administrator access required</h2><p>This area is restricted to accounts with the ADMIN role.</p><Link to="/dashboard">Return to dashboard</Link></section> : <>
        {error && <p className="aq-error" role="alert">{error}</p>}
        {notice && <p className="aq-notice" role="status">{notice}</p>}
        <section className="aq-panel">
          <div className="aq-panel-title"><Plus size={19}/><div><h2>Create a multiple-choice draft</h2><p>New questions remain unpublished until a source is recorded and an administrator approves them.</p></div></div>
          <form className="aq-form" onSubmit={(event) => void createDraft(event)}>
            <label>Question<textarea required minLength={10} maxLength={6000} value={text} onChange={(event) => setText(event.target.value)} rows={3} placeholder="Write one clear single-best-answer question…"/></label>
            <div className="aq-grid">
              <label>Subject<input required maxLength={120} value={subject} onChange={(event) => setSubject(event.target.value)} placeholder="e.g. Pharmacology"/></label>
              <label>Topic<input required maxLength={160} value={topic} onChange={(event) => setTopic(event.target.value)} placeholder="e.g. Beta blockers"/></label>
              <label>Faculty<input maxLength={120} value={faculty} onChange={(event) => setFaculty(event.target.value)} placeholder="Blank = every faculty"/></label>
              <label>Year<input maxLength={60} value={year} onChange={(event) => setYear(event.target.value)} placeholder="e.g. 3rd Year; blank = every year"/></label>
              <label>Difficulty<select value={difficulty} onChange={(event) => setDifficulty(event.target.value)}><option value="EASY">Easy</option><option value="MEDIUM">Medium</option><option value="HARD">Hard</option></select></label>
            </div>
            <fieldset className="aq-options"><legend>Answer options · choose exactly one correct answer</legend>{options.map((option, index) => <div className="aq-option" key={index}><input aria-label={`Option ${index + 1}`} required maxLength={1200} value={option} onChange={(event) => setOptions((current) => current.map((item, itemIndex) => itemIndex === index ? event.target.value : item))}/><label><input type="radio" name="correct-option" checked={correctIndex === index} onChange={() => setCorrectIndex(index)}/> Correct</label></div>)}</fieldset>
            <label>Explanation<textarea required minLength={10} maxLength={6000} value={explanation} onChange={(event) => setExplanation(event.target.value)} rows={3} placeholder="Explain why the correct answer is right and what the learner should understand…"/></label>
            <div className="aq-grid aq-source-grid">
              <label>Source title<input required maxLength={240} value={sourceTitle} onChange={(event) => setSourceTitle(event.target.value)} placeholder="Textbook, guideline, lecture…"/></label>
              <label>Source page / section<input maxLength={80} value={sourcePage} onChange={(event) => setSourcePage(event.target.value)} placeholder="Page, chapter or section"/></label>
            </div>
            <label>Source reference<input required maxLength={1000} value={sourceReference} onChange={(event) => setSourceReference(event.target.value)} placeholder="ISBN, DOI, stable URL or institutional reference"/></label>
            <button className="aq-primary" type="submit" disabled={busy}>{busy ? "Saving…" : "Save as unpublished draft"}</button>
          </form>
        </section>
        <section className="aq-panel">
          <div className="aq-panel-title"><PenLine size={19}/><div><h2>Create a written question draft</h2><p>The model answer and the marking points stay on the server. The student sees only the question, and after submitting, their own marked answer.</p></div></div>
          <form className="aq-form" onSubmit={(event) => void createWritten(event)}>
            <label>Question<textarea required minLength={10} maxLength={4000} value={wText} onChange={(event) => setWText(event.target.value)} rows={3} placeholder="Write one question the student answers in their own words…"/></label>
            <div className="aq-grid">
              <label>Subject<input required maxLength={120} value={wSubject} onChange={(event) => setWSubject(event.target.value)} placeholder="e.g. Pharmacology"/></label>
              <label>Topic<input required maxLength={120} value={wTopic} onChange={(event) => setWTopic(event.target.value)} placeholder="e.g. Beta blockers"/></label>
              <label>Difficulty<select value={wDifficulty} onChange={(event) => setWDifficulty(event.target.value)}><option value="EASY">Easy</option><option value="MEDIUM">Medium</option><option value="HARD">Hard</option></select></label>
            </div>
            <label>Model answer<textarea required minLength={10} maxLength={6000} value={wModelAnswer} onChange={(event) => setWModelAnswer(event.target.value)} rows={3} placeholder="The answer a marker should expect. Never shown to the student before they submit."/></label>
            <fieldset className="aq-options"><legend>Marking points · 2 to 8 · what a good answer has to contain</legend>{wPoints.map((point, index) => <div className="aq-option" key={index}><input aria-label={`Marking point ${index + 1}`} value={point} onChange={(event) => setWPoints((current) => current.map((item, itemIndex) => itemIndex === index ? event.target.value : item))} maxLength={300} placeholder={index === 0 ? "e.g. Blocks beta-1 receptors in the heart" : "Another point the answer must make"}/>{wPoints.length > 2 && <button type="button" className="aq-archive" onClick={() => setWPoints((current) => current.filter((_, itemIndex) => itemIndex !== index))}>Remove</button>}</div>)}{wPoints.length < 8 && <button type="button" className="aq-secondary" onClick={() => setWPoints((current) => [...current, ""])}><Plus size={15}/> Add a marking point</button>}</fieldset>
            <label>Explanation shown after marking<textarea maxLength={4000} value={wExplanation} onChange={(event) => setWExplanation(event.target.value)} rows={2} placeholder="Optional. Shown with the result, never before submitting."/></label>
            <div className="aq-grid aq-source-grid">
              <label>Source title<input required maxLength={240} value={wSourceTitle} onChange={(event) => setWSourceTitle(event.target.value)} placeholder="Textbook, guideline, lecture…"/></label>
              <label>Source page / section<input maxLength={80} value={wSourcePage} onChange={(event) => setWSourcePage(event.target.value)} placeholder="Page, chapter or section"/></label>
            </div>
            <label>Source reference<input required maxLength={1000} value={wSourceReference} onChange={(event) => setWSourceReference(event.target.value)} placeholder="ISBN, DOI, stable URL or institutional reference"/></label>
            <button className="aq-primary" type="submit" disabled={busy}>{busy ? "Saving…" : "Save as unpublished draft"}</button>
          </form>
        </section>
        <section className="aq-panel">
          <div className="aq-panel-title"><ClipboardList size={19}/><div><h2>Review queue</h2><p>{questions.length} questions in the bank</p></div></div>
          <div className="aq-filters">
            <label>Filter by faculty<input maxLength={120} value={filterFaculty} onChange={(event) => setFilterFaculty(event.target.value)} placeholder="Any faculty"/></label>
            <label>Filter by year<input maxLength={60} value={filterYear} onChange={(event) => setFilterYear(event.target.value)} placeholder="Any year"/></label>
            <small>{shownQuestions.length} of {questions.length} questions</small>
          </div>
          {loading ? <p className="aq-empty">Loading questions…</p> : questions.length === 0 ? <p className="aq-empty">No questions have been added yet.</p> : <div className="aq-list">{shownQuestions.map((question) => <article className="aq-question" key={question.id}>
            <div className="aq-question-meta"><span>{question.subject || "Uncategorized"} · {question.topic || "General"} · {[question.faculty, question.year].filter(Boolean).join(" · ") || "All students"}</span><b className={`aq-status aq-${question.reviewStatus.toLowerCase()}`}>{question.reviewStatus}</b></div>
            <h3>{question.text}</h3>
            <p>{question.sourceTitle || "No source title"}{question.sourcePage ? ` · ${question.sourcePage}` : ""}</p>
            <small>{question.sourceReference || "Source reference missing"} · {question.type === "SHORT_ANSWER" ? `written · ${question.markingPoints?.length ?? 0} marking points` : `${question.options.length} options`}</small>
            <div className="aq-actions">
              {question.reviewStatus === "DRAFT" && <button type="button" disabled={busy} onClick={() => void moderate(question.id, "approve")}><CheckCircle2 size={15}/> Approve & publish</button>}
              {question.reviewStatus !== "ARCHIVED" && <button type="button" className="aq-archive" disabled={busy} onClick={() => void moderate(question.id, "archive")}>Archive</button>}
            </div>
          </article>)}</div>}
        </section>
      </>}
    </div>
  </main>;
}
