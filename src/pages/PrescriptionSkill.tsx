import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import {
  ArrowLeft, BookOpenCheck, Check, FileText, Info, LoaderCircle, Pill, RefreshCw, Sparkles, Upload, X,
} from "lucide-react";
import AppMast from "../components/AppMast";
import AppRail from "../components/AppRail";
import { apiUrl } from "../lib/api";
import { apiMessage } from "../lib/apiMessage";
import { useLanguage } from "../lib/i18n";
import "./skills.css";

/**
 * Reading a drug and a prescription — the first skill in «نمّي مهاراتك».
 *
 * The page is one lesson in four parts: what a line is made of, the shorthand it
 * is written in, one line to read and be marked on, and the things the student's
 * own material does not cover. Nothing about a drug is written here; the server
 * builds every sentence from the uploaded material and drops anything it cannot
 * quote, so the page shows what the material supports and names what it does not.
 */
type Lecture = { fileId: string; name: string; readable: boolean; characters: number; uploadedAt: string };

type Notation = { code: string; group: string; en: string; ar: string; inMaterial: boolean };

type Part = { key: string; title: string; what: string; example: string; quote?: string };

type Component = { key: string; label: string; expected: string; quote?: string };

type Lesson = {
  parts: Part[];
  line: { text: string; drug: string; components: Component[]; quote?: string } | null;
  checks: { id: string; prompt: string; expected: string; quote?: string }[];
  notCovered: string[];
  notation: Notation[];
  sourceTitle?: string;
  cached?: boolean;
};

type Grade = {
  verdict: "correct" | "partial" | "incorrect";
  score: number;
  got: { label: string; note: string }[];
  missed: { label: string; note: string }[];
  feedback: string;
  notCovered: string[];
  engine: "model" | "coverage";
};

type Exercise = { id: string; prompt: string; components: Component[] };

const GROUP_ORDER = ["frequency", "timing", "route", "form", "duration"];

export default function PrescriptionSkill() {
  const { t, language } = useLanguage();
  const [lectures, setLectures] = useState<Lecture[]>([]);
  const [fileId, setFileId] = useState("");
  const [pasted, setPasted] = useState("");
  const [pasteOpen, setPasteOpen] = useState(false);
  const [lesson, setLesson] = useState<Lesson | null>(null);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [grades, setGrades] = useState<Record<string, Grade>>({});

  useEffect(() => {
    let cancelled = false;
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

  const exercises: Exercise[] = useMemo(() => {
    if (!lesson) return [];
    const list: Exercise[] = [];
    if (lesson.line) {
      list.push({
        id: "line",
        prompt: t("Write what this line means, piece by piece."),
        components: lesson.line.components,
      });
    }
    for (const check of lesson.checks) {
      list.push({
        id: check.id,
        prompt: check.prompt,
        components: [{ key: "check", label: t("What to check"), expected: check.expected }],
      });
    }
    return list;
  }, [lesson, t]);

  async function build() {
    setBusy("build"); setError(""); setGrades({}); setAnswers({});
    try {
      const response = await fetch(apiUrl("/api/skills/prescription/lesson"), {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fileId: fileId || undefined,
          text: fileId ? undefined : pasted,
          language: language === "ar" ? "ar" : "en",
        }),
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(apiMessage(payload, t, t("The lesson did not come back this time. Try again in a minute.")));
      setLesson(payload as Lesson);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : t("The lesson did not come back this time. Try again in a minute."));
    } finally { setBusy(""); }
  }

  async function mark(exercise: Exercise) {
    const answer = (answers[exercise.id] ?? "").trim();
    if (answer.length < 3) { setError(t("Write your reading first.")); return; }
    setBusy(exercise.id); setError("");
    try {
      const response = await fetch(apiUrl("/api/skills/prescription/grade"), {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fileId: fileId || undefined,
          text: fileId ? undefined : pasted,
          line: lesson?.line?.text ?? exercise.prompt,
          components: exercise.components.map((component) => ({ label: component.label, expected: component.expected })),
          answer,
          language: language === "ar" ? "ar" : "en",
        }),
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(apiMessage(payload, t, t("The marker did not answer. Try again in a minute.")));
      // A reply that arrived without the marks is a reply the page cannot draw.
      // Said as a sentence, it is one retry; drawn as an empty result, it looks
      // like the marker marked nothing.
      if (!Array.isArray(payload.got) || !Array.isArray(payload.missed) || typeof payload.score !== "number") {
        throw new Error(t("The marker did not answer. Try again in a minute."));
      }
      setGrades((current) => ({ ...current, [exercise.id]: payload as Grade }));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : t("The marker did not answer. Try again in a minute."));
    } finally { setBusy(""); }
  }

  const notationGroups = useMemo(() => {
    if (!lesson) return [];
    return GROUP_ORDER
      .map((group) => ({ group, entries: lesson.notation.filter((entry) => entry.group === group) }))
      .filter((row) => row.entries.length > 0);
  }, [lesson]);

  return (
    <main className="sk-page ed-shell">
      <><AppMast /><AppRail /></>
      <section className="sk-shell sk-rx-shell">
        <Link className="sk-back" to="/skills"><ArrowLeft size={15} /> {t("Grow your skills")}</Link>

        <header className="sk-head sk-head-left">
          <span className="sk-kicker"><Pill size={15} /> {t("READ A DRUG AND A PRESCRIPTION")}</span>
          <h1>{t("Read a drug and a prescription")}</h1>
          <p>
            {t("A prescription is six or seven pieces of information written in a shorthand. Learn the pieces, learn the shorthand, then read a real line and be marked on it. Everything here is built from the material you choose, and anything your material does not cover is named rather than filled in.")}
          </p>
        </header>

        {error && <p className="sk-error" role="alert">{error}</p>}

        <section className="sk-panel">
          <h2><FileText size={17} /> {t("Choose your material")}</h2>
          {lectures.length > 0 && !pasteOpen && (
            <div className="sk-picker">
              <label className="sk-field">
                <span>{t("An uploaded lecture")}</span>
                <select value={fileId} onChange={(event) => { setFileId(event.target.value); setLesson(null); setGrades({}); }}>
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
              <span>{t("Paste a lecture, a drug table, or a prescription")}</span>
              <textarea
                value={pasted}
                onChange={(event) => { setPasted(event.target.value); setLesson(null); setGrades({}); }}
                rows={7}
                placeholder={t("Paste the part of your material that talks about drugs, or type a prescription exactly as it is written.")}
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
            {lectures.length === 0 && !pasteOpen && (
              <Link className="sk-secondary" to="/upload-ocr"><Upload size={15} /> {t("Upload a lecture first")}</Link>
            )}
          </div>
          {!materialReady && <p className="sk-hint">{t("Pick a lecture, or paste at least a paragraph. The lesson is written from that text and nothing else.")}</p>}
        </section>

        {lesson && (
          <>
            {lesson.parts.length > 0 && (
              <section className="sk-panel">
                <h2><BookOpenCheck size={17} /> {t("What a line is made of")}</h2>
                <div className="sk-parts">
                  {lesson.parts.map((part) => (
                    <article className="sk-part" key={part.key}>
                      <h3>{part.title}</h3>
                      <p>{part.what}</p>
                      {part.example && <p className="sk-part-example"><span>{t("Example")}</span> {part.example}</p>}
                      {part.quote && <blockquote className="sk-quote">{part.quote}</blockquote>}
                    </article>
                  ))}
                </div>
              </section>
            )}

            {notationGroups.length > 0 && (
              <section className="sk-panel">
                <h2><Info size={17} /> {t("The shorthand")}</h2>
                <p className="sk-hint">
                  {t("This is the notation itself, not a fact from your lecture: the same codes appear on every prescription in Egypt. The ones your own material uses are marked.")}
                </p>
                <div className="sk-notation">
                  {notationGroups.map(({ group, entries }) => (
                    <div className="sk-notation-group" key={group}>
                      <h3>{t(group === "frequency" ? "How often" : group === "timing" ? "Around food and sleep" : group === "route" ? "Route" : group === "form" ? "The form it comes in" : "For how long")}</h3>
                      <ul>
                        {entries.map((entry) => (
                          <li key={entry.code} className={entry.inMaterial ? "is-in-material" : undefined}>
                            <code dir="ltr">{entry.code}</code>
                            <span>{language === "ar" ? entry.ar : entry.en}</span>
                            {entry.inMaterial && <em>{t("in your lecture")}</em>}
                          </li>
                        ))}
                      </ul>
                    </div>
                  ))}
                </div>
              </section>
            )}

            {lesson.line && (
              <section className="sk-panel">
                <h2><Pill size={17} /> {t("Read this one")}</h2>
                <div className="sk-rx-pad">
                  <span className="sk-rx-mark">Rx</span>
                  {/* A prescription line mixes Latin abbreviations with Arabic
                      directions. Each piece is laid out in its own direction, so
                      an Arabic direction never reads backwards next to a Latin
                      one. */}
                  <p className="sk-rx-line">
                    {lesson.line.text.split(/\s*—\s*/).filter(Boolean).map((piece, index, all) => (
                      <span key={`${index}-${piece}`}>
                        {/* The piece keeps its own direction; the dash between
                            pieces belongs to the line, not to the Arabic run, so
                            it stays where it is written. */}
                        <bdi>{piece}</bdi>
                        {index < all.length - 1 ? <span className="sk-rx-dash"> — </span> : null}
                      </span>
                    ))}
                  </p>
                  {lesson.line.quote && <p className="sk-rx-source">{t("From your material")}: “{lesson.line.quote}”</p>}
                </div>
              </section>
            )}

            {exercises.map((exercise) => {
              const grade = grades[exercise.id];
              return (
                <section className="sk-panel" key={exercise.id}>
                  <h2><Check size={17} /> {exercise.id === "line" ? t("Your reading") : t("What would you check?")}</h2>
                  <p className="sk-prompt">{exercise.prompt}</p>
                  <textarea
                    className="sk-answer"
                    rows={4}
                    value={answers[exercise.id] ?? ""}
                    onChange={(event) => setAnswers((current) => ({ ...current, [exercise.id]: event.target.value }))}
                    placeholder={exercise.id === "line"
                      ? t("For example: the drug is ... , the dose is ... , it is taken ... times a day by ... for ... days.")
                      : t("Write what you would check, and why.")}
                  />
                  <div className="sk-actions">
                    <button type="button" className="sk-primary" onClick={() => void mark(exercise)} disabled={busy === exercise.id}>
                      {busy === exercise.id ? <LoaderCircle size={16} className="sk-spin" /> : <Check size={16} />}
                      {busy === exercise.id ? t("Checking...") : t("Check my reading")}
                    </button>
                    {grade && <button type="button" className="sk-secondary" onClick={() => {
                      setGrades((current) => { const next = { ...current }; delete next[exercise.id]; return next; });
                      setAnswers((current) => ({ ...current, [exercise.id]: "" }));
                    }}><RefreshCw size={15} /> {t("Try it again")}</button>}
                  </div>

                  {grade && (
                    <div className={`sk-grade is-${grade.verdict}`} aria-live="polite">
                      <div className="sk-score">
                        <strong dir="ltr">{grade.score}%</strong>
                        <span>{grade.verdict === "correct" ? t("Read correctly") : grade.verdict === "partial" ? t("Half of it") : t("Not yet")}</span>
                      </div>
                      <div className="sk-bar"><i style={{ width: `${Math.max(3, Math.min(100, grade.score))}%` }} /></div>
                      {grade.feedback && <p className="sk-feedback">{grade.feedback}</p>}
                      <div className="sk-marks">
                        {grade.got.length > 0 && <div>
                          <h4>{t("You read")}</h4>
                          <ul>{grade.got.map((item) => <li key={`got-${item.label}`}><Check size={14} /> <b>{item.label}</b>{item.note ? <span> — {item.note}</span> : null}</li>)}</ul>
                        </div>}
                        {grade.missed.length > 0 && <div>
                          <h4>{t("Still missing")}</h4>
                          <ul>{grade.missed.map((item) => <li key={`missed-${item.label}`}><X size={14} /> <b>{item.label}</b>{item.note ? <span> — {item.note}</span> : null}</li>)}</ul>
                        </div>}
                      </div>
                      {grade.notCovered.length > 0 && <p className="sk-not-covered-inline">
                        <Info size={14} /> {t("Your material does not answer")}: {grade.notCovered.join(" · ")}
                      </p>}
                    </div>
                  )}
                </section>
              );
            })}

            {lesson.notCovered.length > 0 && (
              <section className="sk-panel sk-panel-soft">
                <h2><Info size={17} /> {t("Not covered by your material")}</h2>
                <p className="sk-hint">{t("A prescription usually says these too, and your lecture does not. Nothing was filled in from general medicine: bring the lecture that covers them, and the lesson will.")}</p>
                <ul className="sk-missing">{lesson.notCovered.map((line) => <li key={line}>{line}</li>)}</ul>
              </section>
            )}

            <p className="sk-foot">
              {t("Built from")} {lesson.sourceTitle ? `“${lesson.sourceTitle}”` : t("the text you pasted")}
              {lesson.cached ? ` · ${t("kept from your last visit, so it cost nothing to open")}` : ""}
            </p>
          </>
        )}
      </section>
    </main>
  );
}
