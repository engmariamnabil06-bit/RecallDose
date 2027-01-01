import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, CalendarDays, Clock, Info, LoaderCircle, RefreshCw, Target, Trash2 } from "lucide-react";
import AppMast from "../components/AppMast";
import AppRail from "../components/AppRail";
import { apiUrl } from "../lib/api";
import { apiMessage } from "../lib/apiMessage";
import { useLanguage } from "../lib/i18n";
import "./study-plan.css";

type PlanBlock = { subject: string; topic: string; why: string };
type PlanDay = { date: string; label: string; reviewItems: number; blocks: PlanBlock[]; minutes: number };
type StudyPlan = {
  generatedAt: string;
  examDate: string | null;
  daysLeft: number | null;
  horizonDays: number;
  days: PlanDay[];
  notes: string[];
  gaps: string[];
};
type SavedDate = { examDate: string; title: string | null; subject: string | null };

const todayIso = () => new Date().toISOString().slice(0, 10);

/**
 * The study plan.
 *
 * A week laid out from what the app already knows: the mistakes still open, the
 * topics the weakness report puts at the top, and the days left before the exam
 * the student saved. The plan itself is the planner the dashboard reads, not a
 * second one: this page only gives it a screen of its own.
 */
export default function StudyPlan() {
  const { t, isArabic } = useLanguage();
  const [plan, setPlan] = useState<StudyPlan | null>(null);
  const [dates, setDates] = useState<SavedDate[]>([]);
  const [examDate, setExamDate] = useState("");
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [saved, setSaved] = useState("");

  async function load(chosen?: string) {
    setBusy("plan");
    setError("");
    try {
      const query = chosen ? `?examDate=${encodeURIComponent(chosen)}` : "";
      const [planResponse, datesResponse] = await Promise.all([
        fetch(apiUrl(`/api/planner${query}`), { credentials: "include" }),
        fetch(apiUrl("/api/planner/dates"), { credentials: "include" }),
      ]);
      const planPayload = await planResponse.json().catch(() => ({}));
      if (!planResponse.ok) throw new Error(apiMessage(planPayload, t, "Could not build your study plan right now. Try again in a moment."));
      setPlan(planPayload as StudyPlan);
      const datesPayload = await datesResponse.json().catch(() => ({}));
      const rows: SavedDate[] = Array.isArray(datesPayload?.dates) ? datesPayload.dates : [];
      setDates(rows);
      if (!chosen) setExamDate(planPayload?.examDate || rows[0]?.examDate || "");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : t("Could not build your study plan right now. Try again in a moment."));
    } finally {
      setBusy("");
    }
  }

  useEffect(() => { load(); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, []);

  async function saveDate() {
    if (!examDate) return;
    setBusy("save");
    setError("");
    setSaved("");
    try {
      const response = await fetch(apiUrl("/api/planner/dates"), {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ examDate }),
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(apiMessage(payload, t, "Could not save that date. Try again in a moment."));
      setSaved(t("Your exam date is saved."));
      await load(examDate);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : t("Could not save that date. Try again in a moment."));
    } finally {
      setBusy("");
    }
  }

  async function removeDate(date: string) {
    setBusy(`remove-${date}`);
    setError("");
    try {
      const response = await fetch(apiUrl(`/api/planner/dates?examDate=${encodeURIComponent(date)}`), {
        method: "DELETE",
        credentials: "include",
      });
      if (!response.ok) {
        const payload = await response.json().catch(() => ({}));
        throw new Error(apiMessage(payload, t, "Could not change your exam dates. Try again in a moment."));
      }
      await load();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : t("Could not change your exam dates. Try again in a moment."));
    } finally {
      setBusy("");
    }
  }

  const dayLabel = (day: PlanDay): string => {
    const today = todayIso();
    if (day.date === today) return t("Today");
    const tomorrow = new Date(); tomorrow.setDate(tomorrow.getDate() + 1);
    if (day.date === tomorrow.toISOString().slice(0, 10)) return t("Tomorrow");
    return new Date(`${day.date}T12:00:00`).toLocaleDateString(isArabic ? "ar-EG" : "en-GB", { weekday: "long" });
  };

  const shortDate = (date: string) =>
    new Date(`${date}T12:00:00`).toLocaleDateString(isArabic ? "ar-EG" : "en-GB", { day: "numeric", month: "short" });

  const totalMinutes = useMemo(
    () => (plan?.days ?? []).reduce((sum, day) => sum + (day.minutes || 0), 0),
    [plan],
  );

  return (
    <main className="sp-page ed-shell" dir={isArabic ? "rtl" : "ltr"}>
      <AppMast />
      <AppRail />
      <div className="sp-shell">
        <header className="sp-heading">
          <span className="sp-kicker"><CalendarDays size={14} /> {t("Study plan")}</span>
          <h1>{t("A week built from what you actually miss")}</h1>
          <p>{t("Your open mistakes and the topics you are weakest in, spread over the days you have left. Nothing is invented: every block comes from your own practice.")}</p>
        </header>

        {error && <div className="sp-error">{error}</div>}

        <section className="sp-panel sp-exam">
          <h2><Target size={16} /> {t("Your exam")}</h2>
          <div className="sp-exam-row">
            <label>
              <span>{t("Exam date")}</span>
              <input type="date" value={examDate} min={todayIso()} onChange={(event) => { setExamDate(event.target.value); setSaved(""); }} />
            </label>
            <button type="button" className="sp-primary" onClick={saveDate} disabled={!examDate || busy === "save"}>
              {busy === "save" ? <LoaderCircle size={16} className="sp-spin" /> : <CalendarDays size={16} />} {t("Save date")}
            </button>
          </div>
          {plan?.daysLeft != null && (
            <p className="sp-countdown">
              {plan.daysLeft === 0 ? t("Your exam is today.") : t("{n} days left before your exam.").replace("{n}", String(plan.daysLeft))}
            </p>
          )}
          {saved && <p className="sp-saved">{saved}</p>}
          {dates.length > 0 && (
            <ul className="sp-dates">
              {dates.map((row) => (
                <li key={row.examDate}>
                  <span>{shortDate(row.examDate)}{row.title ? ` - ${row.title}` : ""}</span>
                  <button type="button" onClick={() => removeDate(row.examDate)} disabled={busy === `remove-${row.examDate}`} aria-label={t("Remove")}>
                    <Trash2 size={14} />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>

        {busy === "plan" && !plan && <p className="sp-loading"><LoaderCircle size={16} className="sp-spin" /> {t("Building your plan...")}</p>}

        {plan && (
          <>
            <div className="sp-summary">
              <span><Clock size={14} /> {t("{n} minutes over {d} days").replace("{n}", String(totalMinutes)).replace("{d}", String((plan.days ?? []).length))}</span>
              <button type="button" className="sp-secondary" onClick={() => load(examDate || undefined)} disabled={busy === "plan"}>
                {busy === "plan" ? <LoaderCircle size={14} className="sp-spin" /> : <RefreshCw size={14} />} {t("Plan again")}
              </button>
            </div>

            <ol className="sp-days">
              {(plan.days ?? []).map((day) => (
                <li key={day.date} className={`sp-day${day.date === todayIso() ? " sp-day-today" : ""}`}>
                  <div className="sp-day-head">
                    <strong>{dayLabel(day)}</strong>
                    <small>{shortDate(day.date)}</small>
                    <span className="sp-day-meta">
                      {day.reviewItems > 0 && <em>{t("{n} to review").replace("{n}", String(day.reviewItems))}</em>}
                      {day.minutes > 0 && <em><Clock size={12} /> {t("{n} min").replace("{n}", String(day.minutes))}</em>}
                    </span>
                  </div>
                  {day.blocks.length === 0 ? (
                    <p className="sp-empty">{t("Nothing is due this day. Practise a little and it will fill.")}</p>
                  ) : (
                    <ul className="sp-blocks">
                      {day.blocks.map((block, index) => (
                        <li key={`${day.date}-${index}`}>
                          <span className="sp-block-subject">{block.subject}</span>
                          <strong>{block.topic}</strong>
                          {block.why && <p>{block.why}</p>}
                        </li>
                      ))}
                    </ul>
                  )}
                </li>
              ))}
            </ol>

            {((plan.gaps ?? []).length > 0 || (plan.notes ?? []).length > 0) && (
              <section className="sp-panel sp-notes">
                <h2><Info size={16} /> {t("Worth knowing")}</h2>
                <ul>
                  {(plan.gaps ?? []).map((line, index) => <li key={`gap-${index}`}>{line}</li>)}
                  {(plan.notes ?? []).map((line, index) => <li key={`note-${index}`}>{line}</li>)}
                </ul>
              </section>
            )}

            <div className="sp-actions">
              <Link to="/recall" className="sp-primary">{t("Start practising")} <ArrowRight size={16} /></Link>
              <Link to="/weak-spots" className="sp-secondary">{t("See your weak spots")}</Link>
            </div>
          </>
        )}
      </div>
    </main>
  );
}
