import { useEffect, useMemo, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import AppMast from "../components/AppMast";
import AppRail from "../components/AppRail";
import { ArrowLeft, ClipboardList, Clock3, Edit3, PlayCircle, ShieldCheck, Shuffle } from "lucide-react";
import { apiUrl } from "../lib/api";
import { useLanguage } from "../lib/i18n";
import "./admin-exam-builder.css";

type Question = { id: string; text: string; subject: string | null; topic: string | null; difficulty: string; sourceTitle: string | null };
type Exam = {
  id: string;
  title: string;
  description: string | null;
  subject: string | null;
  topic: string | null;
  faculty?: string | null;
  year?: string | null;
  durationMinutes: number | null;
  status: string;
  questionCount: number;
  eligibleQuestionCount: number;
  maxQuestionsPerAttempt: number;
};

export default function AdminExamBuilder() {
  const { t } = useLanguage();
  const [exams, setExams] = useState<Exam[]>([]);
  const [questions, setQuestions] = useState<Question[]>([]);
  const [allowed, setAllowed] = useState<boolean | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [editingExam, setEditingExam] = useState<Exam | null>(null);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [subject, setSubject] = useState("");
  const [topic, setTopic] = useState("");
  const [block, setBlock] = useState("");
  const [blocks, setBlocks] = useState<{ block: string; count: number }[]>([]);
  // Blank means the exam is for every faculty or every year.
  const [faculty, setFaculty] = useState("");
  const [year, setYear] = useState("");
  const [durationMinutes, setDurationMinutes] = useState("30");
  const [questionSearch, setQuestionSearch] = useState("");

  async function load() {
    setLoading(true);
    setError("");
    try {
      const meResponse = await fetch(apiUrl("/api/auth/me"), { credentials: "include" });
      const me = await meResponse.json().catch(() => ({}));
      if (!meResponse.ok) throw new Error(me.message || "Please sign in.");
      if (me.user?.role !== "ADMIN") { setAllowed(false); return; }
      setAllowed(true);
      const [examResponse, questionResponse] = await Promise.all([
        fetch(apiUrl("/api/admin/exams"), { credentials: "include" }),
        fetch(apiUrl("/api/admin/exams/question-bank"), { credentials: "include" }),
      ]);
      const [examData, questionData] = await Promise.all([
        examResponse.json().catch(() => ({})),
        questionResponse.json().catch(() => ({})),
      ]);
      if (!examResponse.ok) throw new Error(examData.message || "Could not load exams.");
      if (!questionResponse.ok) throw new Error(questionData.message || "Could not load approved questions.");
      setExams(Array.isArray(examData.exams) ? examData.exams : []);
      setQuestions(Array.isArray(questionData.questions) ? questionData.questions : []);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not load the exam workspace.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { void load(); }, []);

  // Blocks that hold questions this exam can use, given the other filters.
  // Reloaded when a constraint changes, so the count never promises more than
  // the chosen subject, topic, faculty and year can deliver.
  useEffect(() => {
    let alive = true;
    const query = new URLSearchParams();
    if (subject.trim()) query.set("subject", subject.trim());
    if (topic.trim()) query.set("topic", topic.trim());
    if (faculty.trim()) query.set("faculty", faculty.trim());
    if (year.trim()) query.set("year", year.trim());
    fetch(apiUrl(`/api/admin/exams/blocks${query.toString() ? `?${query.toString()}` : ""}`), { credentials: "include" })
      .then((response) => (response.ok ? response.json() : { blocks: [] }))
      .then((data) => {
        if (!alive) return;
        const list = Array.isArray(data?.blocks) ? data.blocks : [];
        setBlocks(list);
        setBlock((current) => (current && !list.some((entry: any) => entry.block === current) ? "" : current));
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [subject, topic, faculty, year]);

  const visibleQuestions = useMemo(() => questions.filter((question) =>
    (!subject.trim() || question.subject === subject.trim()) &&
    (!topic.trim() || question.topic === topic.trim()) &&
    (!block.trim() || (question as any).block === block.trim()) &&
    (!questionSearch.trim() || (question.text + " " + (question.subject || "") + " " + (question.topic || "")).toLowerCase().includes(questionSearch.trim().toLowerCase()))
  ), [questions, subject, topic, block, questionSearch]);

  function editExam(exam: Exam) {
    setEditingExam(exam);
    setTitle(exam.title);
    setDescription(exam.description || "");
    setSubject(exam.subject || "");
    setTopic(exam.topic || "");
    setBlock((exam as any).block || "");
    setFaculty(exam.faculty || "");
    setYear(exam.year || "");
    setDurationMinutes(exam.durationMinutes ? String(exam.durationMinutes) : "");
    setQuestionSearch("");
    setError("");
    setNotice("");
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function clearForm() {
    setEditingExam(null);
    setTitle("");
    setDescription("");
    setSubject("");
    setTopic("");
    setBlock("");
    setDurationMinutes("30");
    setQuestionSearch("");
  }

  async function saveExam(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    if (!visibleQuestions.length) {
      setError("No active, approved questions match these filters. Change the subject/topic or add approved questions first.");
      return;
    }
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const editing = Boolean(editingExam);
      const url = editing ? `/api/admin/exams/${editingExam!.id}` : "/api/admin/exams";
      const response = await fetch(apiUrl(url), {
        method: editing ? "PUT" : "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title, description, subject, topic, faculty, year, block, durationMinutes }),
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(payload.message || "Could not save the exam.");
      setNotice(payload.message || `Exam saved. Up to ${payload.questionCount ?? Math.min(20, visibleQuestions.length)} questions will be selected per attempt.`);
      clearForm();
      await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not save the exam.");
    } finally {
      setBusy(false);
    }
  }

  async function setStatus(exam: Exam, action: "publish" | "unpublish") {
    if (busy) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const response = await fetch(apiUrl(`/api/admin/exams/${exam.id}/${action}`), { method: "POST", credentials: "include" });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(payload.message || "Could not change exam status.");
      setNotice(payload.message || "Exam status updated.");
      await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not update the exam.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="ae-page ed-shell">
      <><AppMast /><AppRail /></>
      <div className="admin-crumbs"><Link to="/dashboard"><ArrowLeft size={16} /> Dashboard</Link><Link to="/admin/questions">Question Bank →</Link></div>
      <div className="ae-shell">
        <section className="ae-heading"><span><ClipboardList size={16} /> EXAM BUILDER</span><h1>Build a smart exam.</h1><p>Choose a subject and topic. Every attempt draws a fresh random set of up to 20 active, approved questions that match your filters.</p></section>
        {error && <p className="ae-error" role="alert">{error}</p>}
        {notice && <p className="ae-notice" role="status">{notice}</p>}

        {allowed === false ? (
          <section className="ae-panel"><h2>Administrator access required</h2><p>This workspace is only available to ADMIN accounts.</p></section>
        ) : (
          <>
            <section className="ae-panel">
              <h2>{editingExam ? `Edit exam · ${editingExam.title}` : "Create an exam"}</h2>
              <form className="ae-form" onSubmit={(event) => void saveExam(event)}>
                <label>Exam title<input required maxLength={180} value={title} onChange={(event) => setTitle(event.target.value)} placeholder="e.g. Cardiovascular Pharmacology — Practice 1" /></label>
                <label>Description<textarea maxLength={1200} rows={3} value={description} onChange={(event) => setDescription(event.target.value)} placeholder="What will this exam cover?" /></label>
                <div className="ae-grid">
                  <label>Subject filter<input maxLength={120} value={subject} onChange={(event) => setSubject(event.target.value)} placeholder="Exact subject name; blank = all subjects" /></label>
                  <label>Topic filter<input maxLength={160} value={topic} onChange={(event) => setTopic(event.target.value)} placeholder="Exact topic name; blank = all topics" /></label>
                  <label>Block filter<select value={block} onChange={(event) => setBlock(event.target.value)}>
                    <option value="">All blocks</option>
                    {blocks.map((option) => <option key={option.block} value={option.block}>{option.block} ({option.count})</option>)}
                  </select></label>
                  <label>Faculty<input maxLength={120} value={faculty} onChange={(event) => setFaculty(event.target.value)} placeholder="Blank = every faculty" /></label>
                  <label>Year<input maxLength={60} value={year} onChange={(event) => setYear(event.target.value)} placeholder="e.g. 3rd Year; blank = every year" /></label>
                  <label>Duration in minutes<input type="number" min={1} max={240} value={durationMinutes} onChange={(event) => setDurationMinutes(event.target.value)} placeholder="Blank = untimed" /></label>
                </div>
                <div className="ae-question-picker">
                  <div className="ae-picker-head"><div><strong><Shuffle size={16} /> Random question pool</strong><span>{visibleQuestions.length} active, approved questions match the current filters · up to {Math.min(20, visibleQuestions.length)} per attempt</span></div></div>
                  <input className="ae-question-search" value={questionSearch} onChange={(event) => setQuestionSearch(event.target.value)} placeholder="Search matching questions…" />
                  <div className="ae-question-list">
                    {visibleQuestions.slice(0, 8).map((question) => (
                      <article className="ae-question-option ae-question-preview" key={question.id}>
                        <span><strong>{question.text}</strong><small>{question.subject || "Uncategorized"} · {question.topic || "General"} · {question.difficulty}{question.sourceTitle ? ` · ${question.sourceTitle}` : ""}</small></span>
                      </article>
                    ))}
                    {visibleQuestions.length > 8 && <p className="ae-empty">And {visibleQuestions.length - 8} more matching questions in the pool.</p>}
                    {visibleQuestions.length === 0 && <p className="ae-empty">No active, approved questions match these filters.</p>}
                  </div>
                </div>
                <div className="ae-form-actions"><button className="ae-primary" type="submit" disabled={busy || !title.trim() || !visibleQuestions.length}>{busy ? t("Saving…") : editingExam ? "Save exam settings" : "Publish exam"}</button>{editingExam && <button type="button" className="ae-cancel" onClick={clearForm} disabled={busy}>Cancel edit</button>}</div>
              </form>
            </section>

            <section className="ae-panel">
              <div className="ae-panel-head"><h2>Exam catalogue</h2><span>{exams.length} exams</span></div>
              {loading ? <p>{t("Loading exams…")}</p> : exams.length === 0 ? <p>No exams created yet. Add approved questions, then create an exam with matching filters.</p> : (
                <div className="ae-list">{exams.map((exam) => (
                  <article className="ae-item" key={exam.id}>
                    <div className="ae-item-top"><div><h3>{exam.title}</h3><p>{[exam.subject, exam.topic, (exam as any).block, exam.faculty, exam.year].filter(Boolean).join(" · ") || "Mixed question pool · all students"}</p></div><span className={exam.status === "PUBLISHED" ? "ae-live" : "ae-draft"}>{exam.status}</span></div>
                    <div className="ae-meta"><span><ClipboardList size={15} />{exam.questionCount} random questions / attempt</span><span><Shuffle size={15} />{exam.eligibleQuestionCount} eligible in pool</span><span><Clock3 size={15} />{exam.durationMinutes ? `${exam.durationMinutes} min` : "Untimed"}</span></div>
                    {exam.description && <p>{exam.description}</p>}
                    {exam.eligibleQuestionCount === 0 && <p className="ae-warning">No active, approved questions currently match these filters.</p>}
                    <div className="ae-actions"><button type="button" disabled={busy} onClick={() => editExam(exam)}><Edit3 size={15} /> Edit filters</button>{exam.status === "PUBLISHED" ? <button type="button" disabled={busy} onClick={() => void setStatus(exam, "unpublish")}>Unpublish</button> : <button type="button" disabled={busy || exam.eligibleQuestionCount === 0} onClick={() => void setStatus(exam, "publish")}><PlayCircle size={15} /> Publish</button>}</div>
                  </article>
                ))}</div>
              )}
            </section>
          </>
        )}
      </div>
    </main>
  );
}
