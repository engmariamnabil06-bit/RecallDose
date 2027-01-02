import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import {
  Activity, ArrowLeft, BookOpenCheck, Check, FileText, Info, LoaderCircle, RefreshCw, Sparkles, Upload, X,
} from "lucide-react";
import AppMast from "../components/AppMast";
import AppRail from "../components/AppRail";
import { apiUrl } from "../lib/api";
import { apiMessage } from "../lib/apiMessage";
import { useLanguage } from "../lib/i18n";
import "./skills.css";

/**
 * Reading an ECG strip — the second skill in «نمّي مهاراتك».
 *
 * The page has a fixed half and a material half. The fixed half is the reading
 * order, the normal values and the pattern library, and every one of them is
 * printed with the source it comes from. The material half is what the
 * student's own lecture says about each step, quoted, and the steps their
 * lecture does not cover are named rather than filled in.
 *
 * The exercise is a real strip with a known reading. The answers never leave the
 * server until the student has written their own, so the page cannot show them
 * the answer before they have read it.
 */
type Lecture = { fileId: string; name: string; readable: boolean; characters: number; uploadedAt: string };

type Bilingual = { en: string; ar: string };

type Step = { key: string; title: Bilingual; what: Bilingual; normal: Bilingual; source: string };

type Pattern = { key: string; name: Bilingual; see: Bilingual; means: Bilingual; source: string };

type Credit = { author: string; license: string; licenseUrl: string; sourceUrl: string; file: string };

type StripItem = {
  key: string;
  kind: "number" | "choice" | "text" | "multi";
  label: Bilingual;
  options: { id: string; en: string; ar: string }[] | null;
};

type Strip = { id: string; image: string; title: Bilingual; credit: Credit; items: StripItem[] };

type Guide = {
  steps: Step[];
  patterns: Pattern[];
  sources: Record<string, { label: string; short?: string; url: string }>;
  reference: { image: string; credit: Credit; printed: Bilingual };
  strips: Strip[];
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
};

export default function EcgSkill() {
  const { t, language } = useLanguage();
  const [guide, setGuide] = useState<Guide | null>(null);
  const [lectures, setLectures] = useState<Lecture[]>([]);
  const [fileId, setFileId] = useState("");
  const [pasted, setPasted] = useState("");
  const [pasteOpen, setPasteOpen] = useState(false);
  const [lesson, setLesson] = useState<Lesson | null>(null);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [stripId, setStripId] = useState("");
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [grade, setGrade] = useState<Grade | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetch(apiUrl("/api/skills/ecg/guide"), { credentials: "include" })
      .then((response) => (response.ok ? response.json() : null))
      .then((data: Guide | null) => {
        if (cancelled || !data) return;
        setGuide(data);
        if (data.strips.length > 0) setStripId(data.strips[0].id);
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
  const strip = useMemo(() => guide?.strips.find((entry) => entry.id === stripId) ?? null, [guide, stripId]);

  async function build() {
    setBusy("build"); setError("");
    try {
      const response = await fetch(apiUrl("/api/skills/ecg/lesson"), {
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
    if (!strip) return;
    const written = Object.values(answers).filter((value) => value.trim().length > 0).length;
    if (written === 0) { setError(t("Write your reading first.")); return; }
    setBusy("mark"); setError("");
    try {
      const response = await fetch(apiUrl("/api/skills/ecg/grade"), {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ stripId: strip.id, answers, language: language === "ar" ? "ar" : "en" }),
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(apiMessage(payload, t, t("The marker did not answer. Try again in a minute.")));
      setGrade(payload as Grade);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : t("The marker did not answer. Try again in a minute."));
    } finally { setBusy(""); }
  }

  function reset() {
    setAnswers({}); setGrade(null); setError("");
  }

  return (
    <main className="sk-page ed-shell">
      <><AppMast /><AppRail /></>
      <section className="sk-shell sk-rx-shell">
        <Link className="sk-back" to="/skills"><ArrowLeft size={15} /> {t("Grow your skills")}</Link>

        <header className="sk-head sk-head-left">
          <span className="sk-kicker"><Activity size={15} /> {t("READ AN ECG STRIP")}</span>
          <h1>{t("Read an ECG strip")}</h1>
          <p>
            {t("A strip is read in the same order every time: the rate, the rhythm, the axis, the intervals, and only then the name of the pattern. Learn the order here, then read three real strips and be marked on each one. The strips are openly licensed recordings, credited under each image; the values and the patterns are printed with the source they come from.")}
          </p>
        </header>

        {error && <p className="sk-error" role="alert">{error}</p>}

        <section className="sk-panel">
          <h2><FileText size={17} /> {t("Choose your material")}</h2>
          <p className="sk-hint">
            {t("The reading order below is the standard one. What your own lecture says about each step is added from this material, quoted word for word, and a step it does not cover is named.")}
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
              <span>{t("Paste your ECG lecture")}</span>
              <textarea
                value={pasted}
                onChange={(event) => { setPasted(event.target.value); setLesson(null); }}
                rows={7}
                placeholder={t("Paste the part of your material that talks about reading a strip.")}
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
            <h2><Activity size={17} /> {t("The reading order")}</h2>
            <p className="sk-hint">{t("This part is not from your lecture: it is the order every strip is read in, and each step is printed with the source of its values.")}</p>
            <div className="sk-steps">
              {guide.steps.map((step, index) => (
                <article className="sk-step" key={step.key}>
                  <span className="sk-step-n" dir="ltr">{index + 1}</span>
                  <div>
                    <h3>{step.title[language]}</h3>
                    <p>{step.what[language]}</p>
                    <p className="sk-step-normal"><span>{t("Normal")}</span> {step.normal[language]}</p>
                    <p className="sk-step-source">{step.source}</p>
                  </div>
                </article>
              ))}
            </div>
          </section>
        )}

        {guide && (
          <section className="sk-panel">
            <h2><Info size={17} /> {t("A normal strip, with the machine's own reading")}</h2>
            <figure className="sk-figure">
              <img src={guide.reference.image} alt={t("A normal 12-lead ECG")} loading="lazy" />
              <figcaption>
                {guide.reference.printed[language]}
                <span className="sk-credit">
                  {guide.reference.credit.author} · {guide.reference.credit.license} ·{" "}
                  <a href={guide.reference.credit.sourceUrl} target="_blank" rel="noreferrer">{guide.reference.credit.file}</a>
                </span>
              </figcaption>
            </figure>
          </section>
        )}

        {guide && (
          <section className="sk-panel">
            <h2><BookOpenCheck size={17} /> {t("The common patterns")}</h2>
            <div className="sk-patterns">
              {guide.patterns.map((pattern) => (
                <article className="sk-pattern" key={pattern.key}>
                  <h3>{pattern.name[language]}</h3>
                  <p><span>{t("What you see")}</span> {pattern.see[language]}</p>
                  <p><span>{t("What it means")}</span> {pattern.means[language]}</p>
                  <p className="sk-step-source">{pattern.source}</p>
                </article>
              ))}
            </div>
          </section>
        )}

        {guide && strip && (
          <section className="sk-panel">
            <h2><Check size={17} /> {t("Read a real strip")}</h2>
            <div className="sk-strip-pick">
              {guide.strips.map((entry) => (
                <button
                  key={entry.id}
                  type="button"
                  className={`sk-chip${entry.id === strip.id ? " is-on" : ""}`}
                  onClick={() => { setStripId(entry.id); reset(); }}
                >
                  {entry.title[language]}
                </button>
              ))}
            </div>

            <figure className="sk-figure">
              <img src={strip.image} alt={strip.title[language]} loading="lazy" />
              <figcaption>
                <span className="sk-credit">
                  {strip.credit.author} · {strip.credit.license} ·{" "}
                  <a href={strip.credit.sourceUrl} target="_blank" rel="noreferrer">{strip.credit.file}</a>
                </span>
              </figcaption>
            </figure>

            <div className="sk-items">
              {strip.items.map((item) => {
                const markFor = grade?.marks.find((entry) => entry.key === item.key);
                return (
                  <div className={`sk-item${markFor ? (markFor.correct ? " is-right" : " is-wrong") : ""}`} key={item.key}>
                    <label className="sk-item-label">{item.label[language]}</label>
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
                    {item.kind === "number" && (
                      <input
                        type="text"
                        inputMode="numeric"
                        value={answers[item.key] ?? ""}
                        onChange={(event) => setAnswers((current) => ({ ...current, [item.key]: event.target.value }))}
                        placeholder={t("A number")}
                      />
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
                <p className="sk-reading"><b>{t("The source's own reading")}:</b> {grade.sourceReading[language]}</p>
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
            <h2><FileText size={17} /> {t("Where every value here comes from")}</h2>
            <ul className="sk-sources">
              {Object.values(guide.sources).map((source) => (
                <li key={source.url}>
                  <a href={source.url} target="_blank" rel="noreferrer">{source.label}</a>
                </li>
              ))}
              {guide.strips.map((entry) => (
                <li key={entry.id}>
                  <a href={entry.credit.sourceUrl} target="_blank" rel="noreferrer">{entry.credit.file}</a> · {entry.credit.author} · {entry.credit.license}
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
