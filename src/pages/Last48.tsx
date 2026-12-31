import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { AlarmClock, ArrowRight, Brain, CheckCircle2, EyeOff, Info, Layers, ListChecks, LoaderCircle, Timer } from "lucide-react";
import AppMast from "../components/AppMast";
import AppRail from "../components/AppRail";
import { apiUrl } from "../lib/api";
import { apiMessage } from "../lib/apiMessage";
import { useLanguage } from "../lib/i18n";
import "./last-48.css";

type SubjectRow = { subject: string; questions: number; notes: number; examDate: string | null };
type Ranked = { questionId: string; stem: string; topic: string; difficulty: string; wrongCount: number; lastWrongAt: string | null; resolved: boolean; score: number; reason: string };
type Recurring = { topic: string; wrongQuestions: number; totalWrong: number; accuracy: number | null; reason: string };
type PathStep = { title: string; detail: string; minutes: number; action: string };
type Excluded = { label: string; count: number; reason: string };
type Plan = {
  subject: string;
  generatedAt: string;
  exam: { date: string | null; title: string | null; hoursUntil: number | null } | null;
  history: { answered: number; wrong: number; resolved: number; hasHistory: boolean };
  ranked: Ranked[];
  recurring: Recurring[];
  path: PathStep[];
  totalMinutes: number;
  excluded: Excluded[];
  method: string[];
};

/**
 * The last 48 hours.
 *
 * The page is built around one promise: it changes the order, not the amount.
 * The top half ranks what this student actually misses; the bottom half prints
 * the counts of everything the ranking is not showing, so nobody closes the tab
 * believing the rest of their material has gone.
 */
export default function Last48() {
  const { t, tn } = useLanguage();
  const [subjects, setSubjects] = useState<SubjectRow[]>([]);
  const [subject, setSubject] = useState("");
  const [plan, setPlan] = useState<Plan | null>(null);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [showMethod, setShowMethod] = useState(false);

  async function loadSubjects() {
    const response = await fetch(apiUrl("/api/last-48/subjects"), { credentials: "include" });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) { setError(apiMessage(payload, t, "Could not work out your last 48 hours. Try again.")); return; }
    const rows: SubjectRow[] = Array.isArray(payload.subjects) ? payload.subjects : [];
    setSubjects(rows);
    if (!subject && rows.length) setSubject(rows[0].subject);
  }

  async function loadPlan(chosen: string) {
    setBusy("plan"); setError("");
    try {
      const response = await fetch(apiUrl(`/api/last-48?subject=${encodeURIComponent(chosen)}`), { credentials: "include" });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(apiMessage(payload, t, "Could not work out your last 48 hours. Try again."));
      setPlan(payload as Plan);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : t("Could not work out your last 48 hours. Try again."));
    } finally { setBusy(""); }
  }

  useEffect(() => { void loadSubjects(); }, []);
  useEffect(() => { if (subject) void loadPlan(subject); }, [subject]);

  // Held in a local so the countdown can be read without narrowing `plan` twice.
  const hoursUntilExam = plan?.exam?.hoursUntil ?? null;
  const examTitle = plan?.exam?.title || plan?.subject || "";

  return (
    <main className="l48-page ed-shell">
      <><AppMast /><AppRail /></>
      <section className="l48-shell">
        <div className="l48-heading">
          <span className="l48-kicker"><AlarmClock size={15} /> {t("THE LAST 48 HOURS")}</span>
          <h1>{t("Only what moves your mark from here.")}</h1>
          <p>
            {t("This page ranks your own record: the questions you missed, how often, how recently, and the topics that keep coming back. It is a different order, not a smaller syllabus. Everything it is not showing you is counted at the bottom of the page, and all of it is still in Practice.")}
          </p>
          {hoursUntilExam !== null && (
            <p className="l48-countdown">
              <Timer size={15} />
              {hoursUntilExam > 0
                ? tn("{h} hours until {title}.", { h: hoursUntilExam, title: examTitle })
                : tn("{title} is today.", { title: examTitle })}
            </p>
          )}
        </div>

        {error && <p className="l48-error" role="alert">{error}</p>}

        <section className="l48-panel">
          <div className="l48-subject-row">
            <label>
              <span>{t("Subject")}</span>
              <select value={subject} onChange={(event) => setSubject(event.target.value)}>
                <option value="">{t("Choose a subject")}</option>
                {subjects.map((row) => (
                  <option key={row.subject} value={row.subject}>
                    {row.subject}{row.examDate ? ` · ${new Date(row.examDate).toLocaleDateString()}` : ""}
                  </option>
                ))}
              </select>
            </label>
            {busy === "plan" && <span className="l48-loading"><LoaderCircle className="l48-spin" size={16} /> {t("Ranking…")}</span>}
          </div>
          {subjects.length === 0 && <p className="l48-hint">{t("Nothing of yours to rank yet. Sit a practice set or an exam and this page has something to work with.")}</p>}
        </section>

        {plan && !plan.history.hasHistory && (
          <section className="l48-panel l48-empty">
            <h2><Info size={17} /> {t("There is nothing of yours to rank yet")}</h2>
            <p>{tn("You have no answers or mistakes recorded in {subject}, so anything this page showed you would be invented. Sit one practice set and come back.", { subject: plan.subject || t("this subject") })}</p>
            <Link className="l48-primary" to="/recall">{t("Go to practice")} <ArrowRight size={15} /></Link>
          </section>
        )}

        {plan && plan.history.hasHistory && (
          <>
            <section className="l48-panel">
              <h2><ListChecks size={17} /> {t("The shortest path")} <span className="l48-minutes">{tn("{n} minutes", { n: plan.totalMinutes })}</span></h2>
              <ol className="l48-path">
                {plan.path.map((step, index) => (
                  <li key={index}>
                    <span className="l48-step-number">{index + 1}</span>
                    <div>
                      <strong>{step.title}</strong>
                      <p>{step.detail}</p>
                    </div>
                    <span className="l48-step-minutes">{tn("{n} min", { n: step.minutes })}</span>
                  </li>
                ))}
                {plan.path.length === 0 && <li><div><strong>{t("Nothing to rank in this subject yet.")}</strong></div></li>}
              </ol>
              <div className="l48-path-actions">
                <Link className="l48-secondary" to="/recall"><Brain size={15} /> {t("Practice")}</Link>
                <Link className="l48-secondary" to="/listen"><Layers size={15} /> {t("Listen to your notes")}</Link>
                <Link className="l48-secondary" to="/study-tools">{t("Flashcards")}</Link>
              </div>
            </section>

            <section className="l48-panel">
              <h2><Layers size={17} /> {t("Topics that keep coming back")}</h2>
              {plan.recurring.length === 0 ? <p className="l48-hint">{t("No topic has more than one miss in this subject yet.")}</p> : (
                <ul className="l48-topics">
                  {plan.recurring.map((topic) => (
                    <li key={topic.topic}>
                      <strong>{topic.topic}</strong>
                      <small>{topic.reason}{topic.accuracy !== null ? ` · ${tn("{n}% accuracy", { n: topic.accuracy })}` : ""}</small>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <section className="l48-panel">
              <h2><CheckCircle2 size={17} /> {t("Your highest-yield questions")} <span className="l48-minutes">{tn("{n} shown", { n: plan.ranked.length })}</span></h2>
              <ol className="l48-ranked">
                {plan.ranked.map((row, index) => (
                  <li key={row.questionId}>
                    <span className="l48-rank">{index + 1}</span>
                    <div>
                      <strong>{row.stem}</strong>
                      <small>{row.topic} · {row.reason}</small>
                    </div>
                    <span className={`l48-score l48-${row.difficulty.toLowerCase()}`}>{row.score}</span>
                  </li>
                ))}
              </ol>
            </section>

            <section className="l48-panel l48-excluded">
              <h2><EyeOff size={17} /> {t("What this is leaving out")}</h2>
              <p className="l48-hint">{t("Counted, not hidden. The rest of your material has not gone anywhere.")}</p>
              <ul>
                {plan.excluded.map((group) => (
                  <li key={group.label}>
                    <span className="l48-excluded-count">{group.count}</span>
                    <div><strong>{group.label}</strong><small>{group.reason}</small></div>
                  </li>
                ))}
              </ul>
            </section>

            <section className="l48-panel">
              <button className="l48-method-toggle" onClick={() => setShowMethod((open) => !open)} aria-expanded={showMethod}>
                {t("How this ranking works")}
              </button>
              {showMethod && (
                <ul className="l48-method">
                  {plan.method.map((line) => <li key={line}>{line}</li>)}
                </ul>
              )}
            </section>
          </>
        )}
      </section>
    </main>
  );
}
