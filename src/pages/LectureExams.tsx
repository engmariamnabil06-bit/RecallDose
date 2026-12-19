import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowLeft, Check, ClipboardList, LoaderCircle, Play, RefreshCw, X } from "lucide-react";
import { apiUrl } from "../lib/api";
import { useLanguage } from "../lib/i18n";
import ExamQuestionNav from "../components/ExamQuestionNav";
import "./lecture-exams.css";

type SetRow = { id: string; lectureName: string; fileId: string; questionCount: number; attempts: number; bestPercent: number | null; createdAt: string };
type Upload = { id: string; originalName: string };
type Question = { id: string; stem: string; options: string[]; selectedIndex: number | null; answered: boolean };
type Attempt = { attemptId: string; total: number; questions: Question[] };
type Result = { correct: number; total: number; percent: number; breakdown: Array<{ position: number; stem: string; options: string[]; selectedIndex: number | null; correctIndex: number; isCorrect: boolean; why: string | null; quote: string | null }> };

export default function LectureExams() {
  const { t } = useLanguage();
  const [sets, setSets] = useState<SetRow[]>([]);
  const [uploads, setUploads] = useState<Upload[]>([]);
  const [fileId, setFileId] = useState("");
  const [count, setCount] = useState(8);
  const [attempt, setAttempt] = useState<Attempt | null>(null);
  const [result, setResult] = useState<Result | null>(null);
  const [currentQuestion, setCurrentQuestion] = useState(0);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  async function loadSets() {
    const response = await fetch(apiUrl("/api/lecture-exams"), { credentials: "include" });
    const payload = await response.json().catch(() => ({}));
    if (response.ok) setSets(Array.isArray(payload.sets) ? payload.sets : []);
  }

  useEffect(() => {
    void loadSets();
    fetch(apiUrl("/api/study-tools/uploads"), { credentials: "include" })
      .then(async (response) => {
        const payload = await response.json().catch(() => ({}));
        if (response.ok) setUploads(Array.isArray(payload.uploads) ? payload.uploads : []);
      })
      .catch(() => undefined);
  }, []);

  async function build(fresh: boolean) {
    if (!fileId) { setError(t("Choose one of your uploaded lectures first.")); return; }
    setBusy(fresh ? "fresh" : "build"); setError(""); setNotice("");
    try {
      const response = await fetch(apiUrl(`/api/lecture-exams/${fileId}/generate`), {
        method: "POST", credentials: "include", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ count, fresh }),
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(payload.message || t("Could not build an exam from that lecture."));
      setNotice(payload.reused ? "You already have an exam for this lecture, so the same questions were reused. Use \"Generate fresh questions\" for a new set." : `Built ${payload.questions?.length ?? 0} questions from ${payload.lectureName}.`);
      await loadSets();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : t("Could not build an exam from that lecture."));
    } finally { setBusy(""); }
  }

  async function start(setId: string) {
    setBusy(setId); setError(""); setNotice(""); setResult(null);
    try {
      const response = await fetch(apiUrl(`/api/lecture-exams/${setId}/start`), { method: "POST", credentials: "include" });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(payload.message || t("Could not start that exam."));
      setAttempt({ attemptId: payload.attemptId, total: payload.total, questions: payload.questions || [] });
      setCurrentQuestion(0);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : t("Could not start that exam."));
    } finally { setBusy(""); }
  }

  async function pick(questionId: string, selectedIndex: number) {
    if (!attempt) return;
    setAttempt((current) => current ? { ...current, questions: current.questions.map((question) => question.id === questionId ? { ...question, selectedIndex, answered: true } : question) } : current);
    try {
      const response = await fetch(apiUrl(`/api/lecture-exams/attempts/${attempt.attemptId}/answer`), {
        method: "POST", credentials: "include", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ questionId, selectedIndex }),
      });
      if (!response.ok) {
        const payload = await response.json().catch(() => ({}));
        throw new Error(payload.message || t("Could not save that answer."));
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : t("Could not save that answer."));
    }
  }

  function jumpToQuestion(index: number) {
    const target = attempt?.questions[index];
    if (!target) return;
    setCurrentQuestion(index);
    document.getElementById(`exam-q-${target.id}`)?.scrollIntoView({ behavior: "smooth", block: "center" });
  }

  async function finish() {
    if (!attempt) return;
    setBusy("finish"); setError("");
    try {
      const response = await fetch(apiUrl(`/api/lecture-exams/attempts/${attempt.attemptId}/finish`), { method: "POST", credentials: "include" });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(payload.message || t("Could not finish that exam."));
      setResult(payload as Result);
      setAttempt(null);
      await loadSets();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : t("Could not finish that exam."));
    } finally { setBusy(""); }
  }

  const answered = attempt ? attempt.questions.filter((question) => question.answered).length : 0;
  const unanswered = attempt ? attempt.total - answered : 0;

  return (
    <main className="lx-page">
      <header className="lx-top"><Link to="/exams"><ArrowLeft size={16}/> Exams</Link><span className="lx-brand"><span>R</span> RECALLDOSE</span></header>
      <section className="lx-shell">
        <div className="lx-heading">
          <span className="lx-kicker"><ClipboardList size={15}/> YOUR OWN LECTURES</span>
          <h1>An exam on <em>your</em> lecture.</h1>
          <p>Built only from one of your uploaded lectures, and kept to your account. These questions never enter the shared question bank and never appear in a published exam.</p>
        </div>

        {error && <p className="lx-error" role="alert">{error}</p>}
        {notice && <p className="lx-notice" role="status">{notice}</p>}

        {result ? (
          <section className="lx-panel">
            <div className="lx-result-head">
              <div><h2>{t(t("Your mark"))}</h2><p>{result.correct} of {result.total} correct</p></div>
              <span className="lx-score">{result.percent}%</span>
            </div>
            <ol className="lx-breakdown">
              {result.breakdown.map((row) => (
                <li key={row.position} className={row.isCorrect ? "is-right" : "is-wrong"}>
                  <div className="lx-row-head">
                    <strong>{row.position}. {row.stem}</strong>
                    {row.isCorrect ? <Check size={16}/> : <X size={16}/>}
                  </div>
                  <p className="lx-answer">Your answer: {row.selectedIndex === null ? "not answered" : row.options[row.selectedIndex]}</p>
                  {!row.isCorrect && <p className="lx-answer">Correct answer: {row.options[row.correctIndex]}</p>}
                  {row.why && <p className="lx-why">{row.why}</p>}
                  {row.quote && <p className="lx-quote">From your lecture: “{row.quote}”</p>}
                </li>
              ))}
            </ol>
            <button className="lx-primary" onClick={() => { setResult(null); setNotice(""); }}>{t(t("Back to my lecture exams"))}</button>
          </section>
        ) : attempt ? (
          <section className="lx-panel">
            <div className="lx-result-head">
              <div><h2>{t(t("Sitting this exam"))}</h2><p>{answered} of {attempt.total} answered</p></div>
              <span className="lx-score">{Math.round((answered / Math.max(1, attempt.total)) * 100)}%</span>
            </div>
            <ExamQuestionNav answered={attempt.questions.map((question) => question.answered)} current={currentQuestion} onJump={jumpToQuestion} />
            <ol className="lx-questions">
              {attempt.questions.map((question, index) => (
                <li key={question.id} id={`exam-q-${question.id}`}>
                  <strong>{index + 1}. {question.stem}</strong>
                  <div className="lx-options">
                    {question.options.map((option, optionIndex) => (
                      <button key={optionIndex} type="button" className={question.selectedIndex === optionIndex ? "is-picked" : ""} onClick={() => void pick(question.id, optionIndex)}>
                        <span>{String.fromCharCode(65 + optionIndex)}</span>{option}
                      </button>
                    ))}
                  </div>
                </li>
              ))}
            </ol>
            <button className="lx-primary" onClick={() => void finish()} disabled={busy === "finish"}>{busy === "finish" ? t("Marking…") : unanswered ? `Finish and see my mark (${unanswered} unanswered)` : t("Finish and see my mark")}</button>
          </section>
        ) : (
          <>
            <section className="lx-panel">
              <h2>{t(t("Build an exam from a lecture"))}</h2>
              <p className="lx-note">Choose one of your uploaded lectures. Building spends one AI request; the questions are then kept, so a retake uses the same ones.</p>
              <div className="lx-build">
                <select value={fileId} onChange={(event) => setFileId(event.target.value)}>
                  <option value="">{t(t("Choose a lecture…"))}</option>
                  {uploads.map((upload) => <option key={upload.id} value={upload.id}>{upload.originalName}</option>)}
                </select>
                <select value={count} onChange={(event) => setCount(Number(event.target.value))}>
                  {[4, 6, 8, 10, 12].map((value) => <option key={value} value={value}>{value} questions</option>)}
                </select>
                <button className="lx-primary" onClick={() => void build(false)} disabled={busy !== ""}>{busy === "build" ? <><LoaderCircle className="lx-spin" size={16}/> Building…</> : t("Build the exam")}</button>
              </div>
              <button className="lx-secondary" onClick={() => void build(true)} disabled={!fileId || busy !== ""}><RefreshCw size={15}/> {busy === "fresh" ? t("Generating fresh questions…") : t("Generate fresh questions (spends one AI request)")}</button>
            </section>

            <section className="lx-panel">
              <h2>{t(t("Your lecture exams"))}</h2>
              {sets.length === 0 ? <p className="lx-note">{t(t("No lecture exam yet. Build one above."))}</p> : (
                <div className="lx-list">
                  {sets.map((set) => (
                    <article key={set.id}>
                      <div><strong>{set.lectureName}</strong><small>{set.questionCount} questions · {set.attempts} sitting{set.attempts === 1 ? "" : "s"}{set.bestPercent !== null ? ` · best ${set.bestPercent}%` : ""}</small></div>
                      <button className="lx-secondary" onClick={() => void start(set.id)} disabled={busy !== ""}><Play size={15}/> {busy === set.id ? t("Starting…") : set.attempts ? t("Sit it again") : t("Sit the exam")}</button>
                    </article>
                  ))}
                </div>
              )}
            </section>
          </>
        )}
      </section>
    </main>
  );
}
