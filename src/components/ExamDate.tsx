import { useEffect, useMemo, useState } from "react";
import { CalendarDays } from "lucide-react";
import { apiUrl } from "../lib/api";
import { useLanguage } from "../lib/i18n";
import { countWord } from "../lib/plural";
import "../styles/exam-date.css";
import { apiMessage } from "../lib/apiMessage";

/**
 * The date is a word in a sentence, not a settings field.
 *
 * Tapping it opens nine days in place, with no modal and no Save: the day is
 * saved the moment it is picked. Underneath, the sentence says what the date
 * means in plain words, and a three-row table shows what the dose becomes on
 * the first, the eighth and the fifteenth day. The table is the argument: the
 * date is not a deadline, it is a divisor.
 *
 * Once a date is saved the countdown is the hero. A 2px hairline shows how far
 * into the stretch the student is, with no red and no percentage, because the
 * only pressure the page should carry is arithmetic.
 */

type DoseRow = { day: number; date: string; dose: number };

export type Outlook = {
  examDate: string | null;
  title: string | null;
  subject: string | null;
  daysLeft: number | null;
  spanDays: number | null;
  dayNumber: number | null;
  todayDose: number | null;
  rows: DoseRow[];
  remaining: number;
  capped: boolean;
  late: number;
};

const STRIP_DAYS = 9;

export default function ExamDate({ onLoad }: { onLoad?: (outlook: Outlook) => void }) {
  const { t, tn, isArabic } = useLanguage();
  const [outlook, setOutlook] = useState<Outlook | null>(null);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  // Latin digits in both languages: they read as more professional on a page of
  // dates and doses, and the two scripts stop disagreeing about numbers.
  const locale = isArabic ? "ar-EG-u-nu-latn" : "en-GB";

  const dayWord = (n: number) => countWord(n, isArabic, {
    enOne: "day", enOther: "days",
    ar: { one: "يوم واحد", two: "يومين", few: "أيام", many: "يوم" },
  });
  const questionWord = (n: number) => countWord(n, isArabic, {
    enOne: "question", enOther: "questions",
    ar: { one: "سؤال", two: "سؤالين", few: "أسئلة", many: "سؤال" },
  });

  async function load() {
    try {
      const response = await fetch(apiUrl("/api/planner/outlook"), { credentials: "include" });
      const payload = await response.json().catch(() => ({}));
      if (response.ok) {
        setOutlook(payload as Outlook);
        onLoad?.(payload as Outlook);
      }
    } catch { /* the card is not worth an error of its own */ }
  }

  useEffect(() => { void load(); }, []);

  async function pick(date: string) {
    if (busy) return;
    setBusy(true); setError("");
    try {
      const response = await fetch(apiUrl("/api/planner/dates"), {
        method: "POST", credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ examDate: date }),
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(apiMessage(payload, t, "Could not save that date. Try again."));
      setOpen(false);
      await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : t("Could not save that date. Try again."));
    } finally { setBusy(false); }
  }

  async function clear() {
    if (busy || !outlook?.examDate) return;
    setBusy(true); setError("");
    try {
      const response = await fetch(apiUrl(`/api/planner/dates?examDate=${encodeURIComponent(outlook.examDate)}`), {
        method: "DELETE", credentials: "include",
      });
      if (!response.ok) throw new Error(t("Could not remove that date. Try again."));
      setOpen(false);
      await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : t("Could not remove that date. Try again."));
    } finally { setBusy(false); }
  }

  const days = useMemo(() => {
    const today = new Date();
    return Array.from({ length: STRIP_DAYS }, (_, index) => {
      const date = new Date(today.getFullYear(), today.getMonth(), today.getDate() + index);
      const iso = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
      return {
        iso,
        weekday: date.toLocaleDateString(locale, { weekday: "short" }),
        day: date.toLocaleDateString(locale, { day: "numeric" }),
        label: date.toLocaleDateString(locale, { weekday: "long", day: "numeric", month: "long" }),
      };
    });
  }, [locale]);

  if (!outlook) return null;

  const daysLeft = outlook.daysLeft;
  const examLabel = outlook.examDate
    ? new Date(outlook.examDate + "T00:00:00Z").toLocaleDateString(locale, { weekday: "short", day: "2-digit", month: "short", timeZone: "UTC" })
    : "";

  const countdown = daysLeft === null ? "" : daysLeft === 0
    ? t("Today")
    : daysLeft === 1 ? t("One day left")
    : daysLeft === 2 ? t("Two days left")
    : tn("{n} days left", { n: daysLeft });

  const meaning = daysLeft === null ? "" : daysLeft === 0
    ? t("Your midterm is today, so today is all review")
    : daysLeft === 1
      ? t("Your midterm is tomorrow, so today is all review")
      : tn("{n} days from today, so about {m} questions a day", { n: daysLeft, m: outlook.todayDose ?? 0 });

  const progress = outlook.spanDays && outlook.dayNumber ? Math.min(100, Math.max(2, (outlook.dayNumber / outlook.spanDays) * 100)) : 0;

  return <section className="ed-card" aria-label={t("Exam date")}>
    <div className="ed-sentence">
      <CalendarDays size={15} aria-hidden="true" />
      {outlook.examDate ? <>
        <span>{t("Your midterm is on {date}").split("{date}")[0]}</span>
        <button type="button" className="ed-date" onClick={() => setOpen((value) => !value)} disabled={busy}>{examLabel}</button>
        <span>{t("Your midterm is on {date}").split("{date}")[1]}</span>
      </> : <button type="button" className="ed-date" onClick={() => setOpen((value) => !value)} disabled={busy}>{t("Set your midterm date")}</button>}
    </div>

    {open && <div className="ed-strip" role="group" aria-label={t("Change your midterm date")}>
      {days.map((day) => <button
        key={day.iso}
        type="button"
        className={`ed-day ${day.iso === outlook.examDate ? "is-picked" : ""}`}
        aria-label={day.label}
        aria-pressed={day.iso === outlook.examDate}
        disabled={busy}
        onClick={() => void pick(day.iso)}
      >
        <small>{day.weekday}</small>
        <strong>{day.day}</strong>
      </button>)}
      {outlook.examDate && <button type="button" className="ed-clear" onClick={() => void clear()} disabled={busy}>{t("Remove this date")}</button>}
    </div>}

    {error && <p className="ed-error" role="alert">{error}</p>}

    {outlook.examDate && daysLeft !== null && <>
      <div className="ed-hero">
        <span className="ed-hero-label">{t("Midterm")}</span>
        <strong className="ed-hero-count">{countdown}</strong>
        {outlook.spanDays && outlook.dayNumber && <div className="ed-hairline" aria-hidden="true"><span style={{ width: `${progress}%` }} /></div>}
        {outlook.spanDays && outlook.dayNumber && <small className="ed-hero-step">{tn("Day {d} of {t}", { d: outlook.dayNumber, t: outlook.spanDays })}</small>}
      </div>

      <p className="ed-meaning">{meaning}</p>

      {outlook.rows.length > 1 && <div className="ed-table">
        <p className="ed-caption">{t("The dose grows as the date gets closer")}</p>
        <div className="ed-row ed-row-head"><span>{t("Day")}</span><span>{t("Dose")}</span></div>
        {outlook.rows.map((row) => <div className="ed-row" key={row.day}>
          <span>{tn("Day {d}", { d: row.day })}</span>
          <span>{row.dose} {questionWord(row.dose)}</span>
        </div>)}
      </div>}
    </>}
  </section>;
}
