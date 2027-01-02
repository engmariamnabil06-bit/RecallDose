import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import {
  ArrowLeft, BookOpenCheck, Check, FileText, FlaskConical, Info, LoaderCircle, RefreshCw, Sparkles, Upload, X,
} from "lucide-react";
import AppMast from "../components/AppMast";
import AppRail from "../components/AppRail";
import { apiUrl } from "../lib/api";
import { apiMessage } from "../lib/apiMessage";
import { useLanguage } from "../lib/i18n";
import "./skills.css";

/**
 * Reading a lab report — the third skill in «نمّي مهاراتك».
 *
 * The fixed half is what a report is made of and what the common tests mean,
 * and every range on the page is printed with the table it comes from. The
 * material half is what the student's own lecture says, quoted, with the gaps
 * named. The exercise is a report whose values are read against the ranges
 * printed on it, which is the rule the page teaches.
 */
type Lecture = { fileId: string; name: string; readable: boolean; characters: number; uploadedAt: string };
type Bilingual = { en: string; ar: string };

type Test = {
  key: string;
  name: Bilingual;
  unit: string;
  range: Bilingual;
  measures: Bilingual;
  high?: Bilingual;
  low?: Bilingual;
  source: string;
};

type ReportPart = { key: string; title: Bilingual; what: Bilingual };

type ReportItem = {
  key: string;
  kind: "number" | "choice" | "text" | "multi";
  label: Bilingual;
  options: { id: string; en: string; ar: string }[] | null;
};

type Row = { key: string; name: Bilingual; result: string; unit: string; range: string };

type Report = { id: string; title: Bilingual; patient: Bilingual; rows: Row[]; items: ReportItem[] };

type Guide = {
  parts: ReportPart[];
  tests: Test[];
  sources: Record<string, { label?: string; short: string; url: string }>;
  reports: Report[];
};

type Part = { key: string; title: string; what: string; quote?: string };
type Lesson = { parts: Part[]; notCovered: string[]; sourceTitle?: string; cached?: boolean };

type Mark = { key: string; label: string; correct: boolean; given: string; expected: string; why: string; source: string };
type Grade = {
  score: number;
  verdict: "correct" | "partial" | "incorrect";
  feedback: string;
  marks: Mark[];
  sourceReading: Bilingual;
  flags: { key: string; flag: "low" | "high" | "normal" }[];
};

export default function LabReportSkill() {
  const { t, language } = useLanguage();
  const [guide, setGuide] = useState<Guide | null>(null);
  const [lectures, setLectures] = useState<Lecture[]>([]);
  const [fileId, setFileId] = useState("");
  const [pasted, setPasted] = useState("");
  const [pasteOpen, setPasteOpen] = useState(false);
  const [lesson, setLesson] = useState<Lesson | null>(null);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [reportId, setReportId] = useState("");
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [grade, setGrade] = useState<Grade | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetch(apiUrl("/api/skills/labs/guide"), { credentials: "include" })
      .then((response) => (response.ok ? response.json() : null))
      .then((data: Guide | null) => {
        if (cancelled || !data) return;
        setGuide(data);
        if (data.reports.length > 0) setReportId(data.reports[0].id);
      })
      .catch(() => undefined);
    fetch(apiUrl("/api/study-tools/lectures"), { credentials: "include" })
      .then((response) => (response.ok ? response.json() : null))
      .then((data) => {
        if (cancelled || !data) return;
        const readable = (Array.isArray(data.lectures) ? data.lectures as Lecture[] : []).filter((lecture) => lecture.readable);
        setLectures(readable);
        if (readable.length > 0) setFileId(readable[0].fileId);
      })
      .catch(() => undefined);
    return () => { cancelled = true; };
  }, []);

  const materialReady = Boolean(fileId) || pasted.trim().length >= 200;
  const report = useMemo(() => guide?.reports.find((entry) => entry.id === reportId) ?? null, [guide, reportId]);

  async function build() {
    setBusy("build"); setError("");
    try {
      const response = await fetch(apiUrl("/api/skills/labs/lesson"), {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ fileId: fileId || undefined, text: fileId ? undefined : pasted, language: language === "ar" ? "ar" : "en" }),
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(apiMessage(payload, t, t("The lesson did not come back this time. Try again in a minute.")));
      setLesson(payload as Lesson);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : t("The lesson did not come back this time. Try again in a minute."));
    } finally { setBusy(""); }
  }

  async function mark() {
    if (!report) return;
    const written = Object.values(answers).filter((value) => value.trim().length > 0).length;
    if (written === 0) { setError(t("Write your reading first.")); return; }
    setBusy("mark"); setError("");
    try {
      const response = await fetch(apiUrl("/api/skills/labs/grade"), {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reportId: report.id, answers, language: language === "ar" ? "ar" : "en" }),
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(apiMessage(payload, t, t("The marker did not answer. Try again in a minute.")));
      setGrade(payload as Grade);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : t("The marker did not answer. Try again in a minute."));
    } finally { setBusy(""); }
  }

  function toggleMulti(key: string, id: string) {
    setAnswers((current) => {
      const chosen = new Set((current[key] ?? "").split(",").map((part) => part.trim()).filter(Boolean));
      if (chosen.has(id)) chosen.delete(id); else chosen.add(id);
      return { ...current, [key]: [...chosen].join(",") };
    });
  }

  function reset() { setAnswers({}); setGrade(null); setError(""); }

  const flagFor = (key: string) => grade?.flags.find((entry) => entry.key === key)?.flag;

  return (
    <main className="sk-page ed-shell">
      <><AppMast /><AppRail /></>
      <section className="sk-shell sk-rx-shell">
        <Link className="sk-back" to="/skills"><ArrowLeft size={15} /> {t("Grow your skills")}</Link>

        <header className="sk-head sk-head-left">
          <span className="sk-kicker"><FlaskConical size={15} /> {t("READ A LAB REPORT")}</span>
          <h1>{t("Read a lab report")}</h1>
          <p>
            {t("A report is read in a fixed order too: who it belongs to, the test, the unit, the range printed next to it, the flag, and the report before this one. Learn what the common tests mean and what a high or a low value suggests, then read three realistic reports and be marked on what is out of range and what it adds up to.")}
          </p>
        </header>

        {error && <p className="sk-error" role="alert">{error}</p>}

        <section className="sk-panel">
          <h2><FileText size={17} /> {t("Choose your material")}</h2>
          <p className="sk-hint">
            {t("The tests and the ranges below are the standard ones, printed with their source. What your own lecture says about reading a report is added from this material, quoted, and a point it does not cover is named.")}
          </p>
          {lectures.length > 0 && !pasteOpen && (
            <div className="sk-picker">
              <label className="sk-field">
                <span>{t("An uploaded lecture")}</span>
                <select value={fileId} onChange={(event) => { setFileId(event.target.value); setLesson(null); }}>
                  {lectures.map((lecture) => (
                    <option key={lecture.fileId} value={lecture.fileId}>
                      {lecture.name} · {lecture.characters.toLocaleString()} {t("characters")}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          )}

          {pasteOpen && (
            <label className="sk-field">
              <span>{t("Paste your lecture on lab tests")}</span>
              <textarea
                value={pasted}
                onChange={(event) => { setPasted(event.target.value); setLesson(null); }}
                rows={7}
                placeholder={t("Paste the part of your material that talks about reading a laboratory report.")}
              />
            </label>
          )}

          <div className="sk-actions">
            <button type="button" className="sk-primary" onClick={() => void build()} disabled={!materialReady || busy === "build"}>
              {busy === "build" ? <LoaderCircle size={16} className="sk-spin" /> : <Sparkles size={16} />}
              {busy === "build" ? t("Generating...") : lesson ? t("Build it again") : t("Build the lesson")}
            </button>
            <button type="button" className="sk-secondary" onClick={() => { setPasteOpen((open) => !open); setFileId(pasteOpen ? (lectures[0]?.fileId ?? "") : ""); }}>
              {pasteOpen ? <><Upload size={15} /> {t("Use an uploaded lecture")}</> : <><FileText size={15} /> {t("Paste it instead")}</>}
            </button>
          </div>
          {!materialReady && <p className="sk-hint">{t("Pick a lecture, or paste at least a paragraph. The lesson is written from that text and nothing else.")}</p>}
        </section>

        {lesson && lesson.parts.length > 0 && (
          <section className="sk-panel">
            <h2><BookOpenCheck size={17} /> {t("What your material says")}</h2>
            <div className="sk-parts">
              {lesson.parts.map((part) => (
                <article className="sk-part" key={part.key}>
                  <h3>{part.title}</h3>
                  <p>{part.what}</p>
                  {part.quote && <blockquote className="sk-quote">{part.quote}</blockquote>}
                </article>
              ))}
            </div>
          </section>
        )}

        {guide && (
          <section className="sk-panel">
            <h2><FileText size={17} /> {t("What a report is made of")}</h2>
            <p className="sk-hint">{t("This part is not from your lecture: it is how a report is laid out, and it is the order to read it in.")}</p>
            <div className="sk-parts">
              {guide.parts.map((part) => (
                <article className="sk-part" key={part.key}>
                  <h3>{part.title[language]}</h3>
                  <p>{part.what[language]}</p>
                </article>
              ))}
            </div>
          </section>
        )}

        {guide && (
          <section className="sk-panel">
            <h2><FlaskConical size={17} /> {t("The common tests")}</h2>
            <p className="sk-hint">
              {t("The ranges are the adult ranges in the table cited at the bottom of this page. Every laboratory sets its own, so the range printed on your own report is the one that decides.")}
            </p>
            <div className="sk-table-wrap">
              <table className="sk-table">
                <thead>
                  <tr>
                    <th>{t("Test")}</th>
                    <th>{t("Unit")}</th>
                    <th>{t("Reference range")}</th>
                    <th>{t("What it measures")}</th>
                    <th>{t("High")}</th>
                    <th>{t("Low")}</th>
                  </tr>
                </thead>
                <tbody>
                  {guide.tests.map((test) => (
                    <tr key={test.key}>
                      <th scope="row">{test.name[language]}</th>
                      <td dir="ltr">{test.unit}</td>
                      <td dir="ltr">{test.range[language]}</td>
                      <td>{test.measures[language]}</td>
                      <td>{test.high ? test.high[language] : "—"}</td>
                      <td>{test.low ? test.low[language] : "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}

        {guide && report && (
          <section className="sk-panel">
            <h2><Check size={17} /> {t("Read a real report")}</h2>
            <div className="sk-strip-pick">
              {guide.reports.map((entry) => (
                <button
                  key={entry.id}
                  type="button"
                  className={`sk-chip${entry.id === report.id ? " is-on" : ""}`}
                  onClick={() => { setReportId(entry.id); reset(); }}
                >
                  {entry.title[language]}
                </button>
              ))}
            </div>

            <div className="sk-report">
              <header className="sk-report-head">
                <span>{t("Clinical laboratory report")}</span>
                <strong>{report.title[language]}</strong>
                <p>{report.patient[language]}</p>
              </header>
              <div className="sk-table-wrap">
                <table className="sk-table sk-report-table">
                  <thead>
                    <tr>
                      <th>{t("Test")}</th>
                      <th>{t("Result")}</th>
                      <th>{t("Unit")}</th>
                      <th>{t("Reference range")}</th>
                      <th>{t("Flag")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {report.rows.map((row) => {
                      const flag = flagFor(row.key);
                      return (
                        <tr key={row.key}>
                          <th scope="row">{row.name[language]}</th>
                          <td dir="ltr">{row.result}</td>
                          <td dir="ltr">{row.unit}</td>
                          <td dir="ltr">{row.range}</td>
                          <td>
                            {flag
                              ? <span className={`sk-flag is-${flag}`}>{flag === "high" ? "H" : flag === "low" ? "L" : "·"}</span>
                              : <span className="sk-flag">·</span>}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="sk-items">
              {report.items.map((item) => {
                const markFor = grade?.marks.find((entry) => entry.key === item.key);
                const chosen = new Set((answers[item.key] ?? "").split(",").map((part) => part.trim()).filter(Boolean));
                return (
                  <div className={`sk-item${markFor ? (markFor.correct ? " is-right" : " is-wrong") : ""}`} key={item.key}>
                    <label className="sk-item-label">{item.label[language]}</label>
                    {item.kind === "multi" && item.options && (
                      <div className="sk-checks">
                        {item.options.map((option) => (
                          <label key={option.id} className={`sk-check${chosen.has(option.id) ? " is-on" : ""}`}>
                            <input
                              type="checkbox"
                              checked={chosen.has(option.id)}
                              onChange={() => toggleMulti(item.key, option.id)}
                            />
                            <span>{language === "ar" ? option.ar : option.en}</span>
                          </label>
                        ))}
                      </div>
                    )}
                    {item.kind === "choice" && item.options && (
                      <select
                        value={answers[item.key] ?? ""}
                        onChange={(event) => setAnswers((current) => ({ ...current, [item.key]: event.target.value }))}
                      >
                        <option value="">{t("Choose")}</option>
                        {item.options.map((option) => (
                          <option key={option.id} value={option.id}>{language === "ar" ? option.ar : option.en}</option>
                        ))}
                      </select>
                    )}
                    {item.kind === "text" && (
                      <input
                        type="text"
                        value={answers[item.key] ?? ""}
                        onChange={(event) => setAnswers((current) => ({ ...current, [item.key]: event.target.value }))}
                        placeholder={t("In a few words")}
                      />
                    )}
                    {markFor && (
                      <p className="sk-item-mark">
                        {markFor.correct ? <Check size={14} /> : <X size={14} />}
                        <span><b>{t("The answer")}:</b> {markFor.expected}</span>
                        <span className="sk-item-why">{markFor.why} <em>{markFor.source}</em></span>
                      </p>
                    )}
                  </div>
                );
              })}
            </div>

            <div className="sk-actions">
              <button type="button" className="sk-primary" onClick={() => void mark()} disabled={busy === "mark"}>
                {busy === "mark" ? <LoaderCircle size={16} className="sk-spin" /> : <Check size={16} />}
                {busy === "mark" ? t("Checking...") : t("Check my reading")}
              </button>
              {grade && <button type="button" className="sk-secondary" onClick={reset}><RefreshCw size={15} /> {t("Try it again")}</button>}
            </div>

            {grade && (
              <div className={`sk-grade is-${grade.verdict}`} aria-live="polite">
                <div className="sk-score">
                  <strong dir="ltr">{grade.score}%</strong>
                  <span>{grade.verdict === "correct" ? t("Read correctly") : grade.verdict === "partial" ? t("Half of it") : t("Not yet")}</span>
                </div>
                <div className="sk-bar"><i style={{ width: `${Math.max(3, Math.min(100, grade.score))}%` }} /></div>
                <p className="sk-feedback">{grade.feedback}</p>
                <p className="sk-reading"><b>{t("The report's own reading")}:</b> {grade.sourceReading[language]}</p>
              </div>
            )}
          </section>
        )}

        {lesson && lesson.notCovered.length > 0 && (
          <section className="sk-panel sk-panel-soft">
            <h2><Info size={17} /> {t("Not covered by your material")}</h2>
            <p className="sk-hint">{t("Your material does not answer these, so nothing was filled in from general medicine. Bring the lecture that covers them and the lesson will.")}</p>
            <ul className="sk-missing">{lesson.notCovered.map((line) => <li key={line}>{line}</li>)}</ul>
          </section>
        )}

        {guide && (
          <section className="sk-panel sk-panel-soft">
            <h2><FileText size={17} /> {t("Where every range here comes from")}</h2>
            <ul className="sk-sources">
              {Object.values(guide.sources).map((source) => (
                <li key={source.url}>
                  <a href={source.url} target="_blank" rel="noreferrer">{source.label ?? source.short}</a>
                </li>
              ))}
            </ul>
          </section>
        )}

        {lesson && (
          <p className="sk-foot">
            {t("Built from")} {lesson.sourceTitle ? `“${lesson.sourceTitle}”` : t("the text you pasted")}
            {lesson.cached ? ` · ${t("kept from your last visit, so it cost nothing to open")}` : ""}
          </p>
        )}
      </section>
    </main>
  );
}
