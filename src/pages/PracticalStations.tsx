import { useCallback, useEffect, useRef, useState } from "react";
import AppMast from "../components/AppMast";
import AppRail from "../components/AppRail";
import { Check, ChevronLeft, ChevronRight, Image as ImageIcon, ListChecks, Mic, RotateCcw, Stethoscope, X } from "lucide-react";
import { apiUrl } from "../lib/api";
import { apiMessage } from "../lib/apiMessage";
import { useLanguage } from "../lib/i18n";
import "./practical-stations.css";

type Language = "ar" | "en";
type Phase = "setup" | "station" | "marked" | "summary";

type FacultyKind = { key: string; en: string; ar: string };
type Faculty = {
  key: string;
  en: string;
  ar: string;
  kinds: FacultyKind[];
  cannotGrade: { en: string; ar: string };
};

type Material = { id: string; title: string; subject: string; characters: number };

type Station = {
  id: string;
  kind: string;
  kindLabel: { en: string; ar: string };
  title: string;
  prompt: string;
  checklistCount: number;
  figureUrl: string | null;
  figurePage: number | null;
};

type Mark = {
  score: number;
  verdict: "correct" | "partial" | "incorrect";
  headline: string;
  feedback: string;
  checklist: { step: string; hit: boolean; note: string }[];
  answerKey: string;
  quote: string;
  notCovered: string[];
  engine: "model" | "rubric";
  kindLabel: { en: string; ar: string };
  figureUrl: string | null;
  figurePage: number | null;
};

type Summary = {
  total: number;
  outOf: number;
  percent: number;
  band: string;
  bandLine: string;
  stations: number;
  strengths: string[];
  missed: string[];
  plan: string[];
};

type SpeechRecognitionLike = {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  maxAlternatives: number;
  onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript?: string }>> }) => void) | null;
  onerror: ((event: { error?: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
};

const COPY = {
  en: {
    eyebrow: "PRACTICAL EXAM",
    title: "Stations, the way the ward asks them.",
    intro: "A station gives you one thing to answer: name the structure, put the steps in order, say what you would do next. You type or say it, and it is marked against your own lecture with the checklist a marker would hold.",
    material: "Your material",
    pasteOption: "Paste a lecture section instead",
    pasteLabel: "Lecture section",
    pastePlaceholder: "Paste the practical part of your lecture: the structures, the steps, the numbers.",
    materialHint: "The stations are written from this and from nothing else.",
    faculty: "Faculty",
    count: "Stations",
    start: "Build the stations",
    starting: "Writing the stations…",
    noMaterial: "You have no material long enough yet. Paste a section to start, or upload a lecture in Study tools.",
    station: "Station",
    of: "of",
    markerChecks: "{n} steps on the marker's checklist",
    fromLecture: "From your lecture, page {page}",
    yourAnswer: "Your answer",
    answerPlaceholder: "Write your answer, or tap the microphone and say it.",
    sayIt: "Say it",
    listening: "Listening… tap to stop",
    submit: "Hand in this station",
    marking: "Marking…",
    next: "Next station",
    finish: "See the set result",
    checklist: "The marker's checklist",
    answerKey: "Model answer",
    source: "From your material",
    notCovered: "Not in your material",
    notCoveredNote: "Your answer said this, and the material does not support it:",
    engineModel: "Marked by the study model",
    engineRubric: "Marked by the built-in checklist grader",
    result: "Your set result",
    missed: "Checklist steps you missed",
    strengths: "What held up",
    plan: "What to practise next",
    again: "Sit another set",
    empty: "Write or say an answer first.",
    micUnsupported: "This browser cannot hear you speak. Type the answer instead, and it is marked the same way.",
    micBlocked: "The microphone is blocked. Allow it in the address bar, then tap again. Typing works the same.",
    error: "Something went wrong. Try again.",
    notCoveredSet: "This material does not hold a practical station. Try another lecture, or paste its practical part.",
    figureAlt: "A figure from your lecture",
    light: "Marks come from the checklist and your material only.",
  },
  ar: {
    eyebrow: "امتحان عملي",
    title: "محطات، بالطريقة اللي العنبر بيسأل بيها.",
    intro: "المحطة بتديك حاجة واحدة تجاوب عليها: سمّي التركيب، رتّب الخطوات، أو قول هتعمل إيه بعدها. بتكتب أو بتقول، وبتتصحح من محاضرتك بتشيك ليست زي اللي مع الدكتور.",
    material: "مادتك",
    pasteOption: "الصق سكشن من المحاضرة بدل كده",
    pasteLabel: "سكشن من المحاضرة",
    pastePlaceholder: "الصق الجزء العملي من محاضرتك: التراكيب، الخطوات، الأرقام.",
    materialHint: "المحطات بتتكتب من ده وبس.",
    faculty: "الكلية",
    count: "عدد المحطات",
    start: "اعمل المحطات",
    starting: "بنكتب المحطات…",
    noMaterial: "مفيش عندك مادة طويلة كفاية لسه. الصق سكشن عشان تبدأ، أو ارفع محاضرة من أدوات المذاكرة.",
    station: "محطة",
    of: "من",
    markerChecks: "الدكتور عنده {n} خطوات في التشيك ليست",
    fromLecture: "من محاضرتك، صفحة {page}",
    yourAnswer: "إجابتك",
    answerPlaceholder: "اكتب إجابتك، أو دوس على المايك وقولها.",
    sayIt: "قولها",
    listening: "بسمعك… دوس توقف",
    submit: "سلّم المحطة",
    marking: "بصحح…",
    next: "المحطة اللي بعدها",
    finish: "شوف نتيجة السِت",
    checklist: "تشيك ليست الدكتور",
    answerKey: "الإجابة النموذجية",
    source: "من مادتك",
    notCovered: "مش في مادتك",
    notCoveredNote: "إجابتك قالت ده، والمادة مش بتدعمه:",
    engineModel: "التصحيح بموديل المذاكرة",
    engineRubric: "التصحيح بمصحح التشيك ليست",
    result: "نتيجة السِت",
    missed: "خطوات فاتتك في التشيك ليست",
    strengths: "اللي عدّى",
    plan: "اللي تتدرب عليه بعد كده",
    again: "سِت تاني",
    empty: "اكتب أو قول إجابة الأول.",
    micUnsupported: "المتصفح ده مش بيسمعك. اكتب الإجابة، وهتتصحح بنفس الطريقة.",
    micBlocked: "المايك مقفول. اسمح بيه من شريط العنوان ودوس تاني. والكتابة بتتصحح زيها.",
    error: "حصلت مشكلة. جرّب تاني.",
    notCoveredSet: "المادة دي مش فيها حاجة تتحوّل لمحطة عملية. جرّب محاضرة تانية، أو الصق الجزء العملي منها.",
    figureAlt: "صورة من محاضرتك",
    light: "الدرجات من التشيك ليست ومن مادتك بس.",
  },
} as const;

function Isolated({ children, block = false }: { children: React.ReactNode; block?: boolean }) {
  return block
    ? <bdi dir="auto" className="ps-isolated-block">{children}</bdi>
    : <bdi dir="auto">{children}</bdi>;
}

function recognitionCtor() {
  const w = window as unknown as {
    SpeechRecognition?: new () => SpeechRecognitionLike;
    webkitSpeechRecognition?: new () => SpeechRecognitionLike;
  };
  return w.SpeechRecognition || w.webkitSpeechRecognition || null;
}

function verdictClass(verdict: Mark["verdict"]) {
  return verdict === "correct" ? "is-good" : verdict === "partial" ? "is-partial" : "is-weak";
}

export default function PracticalStations() {
  const { language } = useLanguage();
  const copy = COPY[language];
  const [phase, setPhase] = useState<Phase>("setup");
  const [faculties, setFaculties] = useState<Faculty[]>([]);
  const [faculty, setFaculty] = useState("generic");
  const [materials, setMaterials] = useState<Material[]>([]);
  const [noteId, setNoteId] = useState("paste");
  const [pasted, setPasted] = useState("");
  const [count, setCount] = useState(4);
  const [stations, setStations] = useState<Station[]>([]);
  const [index, setIndex] = useState(0);
  const [answer, setAnswer] = useState("");
  const [mark, setMark] = useState<Mark | null>(null);
  const [marks, setMarks] = useState<{ score: number; kind: string; title: string; checklist: { step: string; hit: boolean }[] }[]>([]);
  const [summary, setSummary] = useState<Summary | null>(null);
  const [sourceNote, setSourceNote] = useState("");
  const [limitNote, setLimitNote] = useState<{ en: string; ar: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [listening, setListening] = useState(false);
  const [hasRecognition, setHasRecognition] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);

  const current = stations[index];
  const shape = faculties.find((item) => item.key === faculty) ?? null;

  useEffect(() => { setHasRecognition(Boolean(recognitionCtor())); }, []);

  useEffect(() => {
    void (async () => {
      try {
        const response = await fetch(apiUrl("/api/practical/faculties"), { credentials: "include" });
        if (response.ok) {
          const payload = await response.json();
          setFaculties(Array.isArray(payload.faculties) ? payload.faculties : []);
          if (typeof payload.defaultFaculty === "string") setFaculty(payload.defaultFaculty);
        }
      } catch { /* the setup still works with the generic shape */ }
      try {
        const response = await fetch(apiUrl("/api/practical/materials"), { credentials: "include" });
        if (response.ok) {
          const payload = await response.json();
          const list = Array.isArray(payload.materials) ? payload.materials : [];
          setMaterials(list);
          if (list.length > 0) setNoteId(list[0].id);
        }
      } catch { /* the paste box still works */ }
    })();
  }, []);

  useEffect(() => () => { recognitionRef.current?.abort(); }, []);

  // A new station starts with an empty answer: carrying the last one over would
  // hand the student their previous sentences at a different station.
  useEffect(() => { setAnswer(""); setMark(null); }, [index, stations.length]);

  const start = useCallback(async () => {
    setError("");
    setNotice("");
    setBusy(true);
    try {
      const response = await fetch(apiUrl("/api/practical/start"), {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          noteId: noteId === "paste" ? "" : noteId,
          materialText: noteId === "paste" ? pasted : "",
          faculty,
          count,
          language,
        }),
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) {
        setError(payload?.notCovered ? copy.notCoveredSet : apiMessage(payload, (text) => text, copy.error));
        return;
      }
      setStations(Array.isArray(payload.stations) ? payload.stations : []);
      setSourceNote(typeof payload.sourceNote === "string" ? payload.sourceNote : "");
      setLimitNote(payload.limitNote ?? null);
      setMarks([]);
      setSummary(null);
      setIndex(0);
      setPhase("station");
    } catch {
      setError(copy.error);
    } finally {
      setBusy(false);
    }
  }, [copy, count, faculty, language, noteId, pasted]);

  const submit = useCallback(async () => {
    if (!current) return;
    if (!answer.trim()) { setNotice(copy.empty); return; }
    setError("");
    setNotice("");
    setBusy(true);
    try {
      const response = await fetch(apiUrl("/api/practical/answer"), {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ stationId: current.id, answer, language }),
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) {
        setError(apiMessage(payload, (text) => text, copy.error));
        return;
      }
      setMark(payload as Mark);
      setMarks((previous) => [
        ...previous,
        {
          score: Number(payload.score) || 0,
          kind: current.kind,
          title: current.title,
          checklist: Array.isArray(payload.checklist) ? payload.checklist.map((item: { step: string; hit: boolean }) => ({ step: item.step, hit: item.hit })) : [],
        },
      ]);
      setPhase("marked");
    } catch {
      setError(copy.error);
    } finally {
      setBusy(false);
    }
  }, [answer, copy, current, language]);

  const finish = useCallback(async () => {
    setBusy(true);
    setError("");
    try {
      const response = await fetch(apiUrl("/api/practical/summary"), {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ results: marks, language }),
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) { setError(apiMessage(payload, (text) => text, copy.error)); return; }
      setSummary(payload as Summary);
      setPhase("summary");
    } catch {
      setError(copy.error);
    } finally {
      setBusy(false);
    }
  }, [copy, language, marks]);

  function nextStation() {
    if (index + 1 >= stations.length) { void finish(); return; }
    setIndex(index + 1);
    setPhase("station");
  }

  function reset() {
    setPhase("setup");
    setStations([]);
    setMarks([]);
    setSummary(null);
    setMark(null);
    setIndex(0);
    setAnswer("");
  }

  function toggleListening() {
    if (listening) { recognitionRef.current?.stop(); setListening(false); return; }
    const Recognition = recognitionCtor();
    if (!Recognition) { setHasRecognition(false); setNotice(copy.micUnsupported); return; }
    try {
      const recognition = new Recognition();
      recognition.lang = language === "ar" ? "ar-EG" : "en-US";
      recognition.interimResults = true;
      recognition.continuous = false;
      recognition.maxAlternatives = 1;
      recognition.onresult = (event) => {
        let said = "";
        for (let i = 0; i < event.results.length; i += 1) said += event.results[i]?.[0]?.transcript ?? "";
        if (said.trim()) setAnswer((previous) => (previous ? `${previous} ${said}` : said).trim());
      };
      recognition.onerror = (event) => {
        setListening(false);
        setNotice(event.error === "not-allowed" ? copy.micBlocked : copy.micUnsupported);
      };
      recognition.onend = () => setListening(false);
      recognitionRef.current = recognition;
      setNotice("");
      setListening(true);
      recognition.start();
    } catch {
      setListening(false);
      setNotice(copy.micUnsupported);
    }
  }

  const kindLabel = current ? current.kindLabel[language] : "";

  return (
    <div className="ed-shell ps-shell">
      <AppMast />
      <AppRail />
      <main className="ps-main">
        <header className="ps-head">
          <span className="ps-eyebrow"><Stethoscope size={14} strokeWidth={2} /> {copy.eyebrow}</span>
          <h1>{copy.title}</h1>
          <p>{copy.intro}</p>
        </header>

        {phase === "setup" && (
          <section className="ps-panel">
            <label className="ps-field">
              <span>{copy.material}</span>
              <select value={noteId} onChange={(event) => setNoteId(event.target.value)}>
                {materials.map((material) => (
                  <option key={material.id} value={material.id}>
                    {material.title}{material.subject ? ` · ${material.subject}` : ""}
                  </option>
                ))}
                <option value="paste">{copy.pasteOption}</option>
              </select>
            </label>

            {noteId === "paste" && (
              <label className="ps-field">
                <span>{copy.pasteLabel}</span>
                <textarea
                  value={pasted}
                  onChange={(event) => setPasted(event.target.value)}
                  placeholder={copy.pastePlaceholder}
                  rows={7}
                />
              </label>
            )}

            <p className="ps-hint">{copy.materialHint}</p>

            <div className="ps-row">
              <label className="ps-field">
                <span>{copy.faculty}</span>
                <select value={faculty} onChange={(event) => setFaculty(event.target.value)}>
                  {faculties.map((item) => (
                    <option key={item.key} value={item.key}>{item[language]}</option>
                  ))}
                </select>
              </label>
              <label className="ps-field">
                <span>{copy.count}</span>
                <select value={count} onChange={(event) => setCount(Number(event.target.value))}>
                  {[2, 3, 4, 5, 6].map((value) => <option key={value} value={value}>{value}</option>)}
                </select>
              </label>
            </div>

            {shape && <p className="ps-limit">{shape.cannotGrade[language]}</p>}
            {materials.length === 0 && noteId !== "paste" && <p className="ps-hint">{copy.noMaterial}</p>}

            <button type="button" className="ps-primary" onClick={() => void start()} disabled={busy}>
              {busy ? copy.starting : copy.start}
              {!busy && <ChevronRight size={16} />}
            </button>
            {error && <p className="ps-error">{error}</p>}
          </section>
        )}

        {phase !== "setup" && stations.length > 0 && (
          <div className="ps-progress">
            <span>{copy.station} {index + 1} {copy.of} {stations.length}</span>
            <div className="ps-track"><span style={{ width: `${((index + (phase === "marked" ? 1 : 0)) / stations.length) * 100}%` }} /></div>
            {sourceNote && <small>{sourceNote}</small>}
          </div>
        )}

        {(phase === "station" || phase === "marked") && current && (
          <section className="ps-station">
            <div className="ps-station-top">
              <span className="ps-kind">{kindLabel}</span>
              <span className="ps-marker"><ListChecks size={13} /> {copy.markerChecks.replace("{n}", String(current.checklistCount))}</span>
            </div>
            <h2>{current.title}</h2>
            {current.figureUrl && (
              <figure className="ps-figure">
                <img src={apiUrl(current.figureUrl)} alt={copy.figureAlt} />
                {current.figurePage ? (
                  <figcaption><ImageIcon size={12} /> {copy.fromLecture.replace("{page}", String(current.figurePage))}</figcaption>
                ) : null}
              </figure>
            )}
            <p className="ps-prompt"><Isolated block>{current.prompt}</Isolated></p>

            {phase === "station" && (
              <div className="ps-answer">
                <label className="ps-field">
                  <span>{copy.yourAnswer}</span>
                  <textarea
                    value={answer}
                    onChange={(event) => setAnswer(event.target.value)}
                    placeholder={copy.answerPlaceholder}
                    rows={5}
                  />
                </label>
                <div className="ps-answer-actions">
                  {hasRecognition && (
                    <button type="button" className={`ps-ghost${listening ? " is-recording" : ""}`} onClick={toggleListening}>
                      <Mic size={14} /> {listening ? copy.listening : copy.sayIt}
                    </button>
                  )}
                  <button type="button" className="ps-primary" onClick={() => void submit()} disabled={busy}>
                    {busy ? copy.marking : copy.submit}
                  </button>
                </div>
                {notice && <p className="ps-notice">{notice}</p>}
                {error && <p className="ps-error">{error}</p>}
              </div>
            )}

            {phase === "marked" && mark && (
              <div className="ps-mark-wrap">
                <div className={`ps-mark ${verdictClass(mark.verdict)}`}>
                  <div className="ps-score"><strong>{mark.score}</strong><small>/10</small></div>
                  <div className="ps-mark-body">
                    <h3>{mark.headline}</h3>
                    <p>{mark.feedback}</p>
                  </div>
                </div>

                <div className="ps-checklist">
                  <h4>{copy.checklist}</h4>
                  <ul>
                    {mark.checklist.map((item, position) => (
                      <li key={`${item.step}-${position}`} className={item.hit ? "is-hit" : "is-miss"}>
                        {item.hit ? <Check size={14} /> : <X size={14} />}
                        <span><Isolated block>{item.step}</Isolated>{item.note ? <em>{item.note}</em> : null}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                {mark.notCovered.length > 0 && (
                  <div className="ps-notcovered">
                    <h4>{copy.notCovered}</h4>
                    <p>{copy.notCoveredNote}</p>
                    <ul>{mark.notCovered.map((line) => <li key={line}><Isolated block>{line}</Isolated></li>)}</ul>
                  </div>
                )}

                <div className="ps-key">
                  <h4>{copy.answerKey}</h4>
                  <p><Isolated block>{mark.answerKey}</Isolated></p>
                  <div className="ps-quote">
                    <small>{copy.source}</small>
                    <p><Isolated block>{mark.quote}</Isolated></p>
                  </div>
                </div>

                <div className="ps-answer-actions">
                  <button type="button" className="ps-primary" onClick={nextStation} disabled={busy}>
                    {index + 1 >= stations.length ? copy.finish : copy.next}
                    <ChevronRight size={16} />
                  </button>
                  <span className="ps-engine">{mark.engine === "model" ? copy.engineModel : copy.engineRubric}</span>
                </div>
                {error && <p className="ps-error">{error}</p>}
              </div>
            )}
          </section>
        )}

        {phase === "summary" && summary && (
          <section className="ps-panel ps-summary">
            <div className="ps-final">
              <strong>{summary.total}</strong>
              <small>{copy.of} {summary.outOf}</small>
              <span className={`ps-band is-${summary.band}`}>{summary.percent}%</span>
            </div>
            <p className="ps-bandline">{summary.bandLine}</p>
            <div className="ps-columns">
              <div className="ps-list">
                <h4>{copy.strengths}</h4>
                <ul>{summary.strengths.map((line) => <li key={line}><Check size={14} /><span><Isolated block>{line}</Isolated></span></li>)}</ul>
              </div>
              <div className="ps-list">
                <h4>{copy.missed}</h4>
                <ul>
                  {summary.missed.length === 0
                    ? <li><Check size={14} /><span>{copy.plan}</span></li>
                    : summary.missed.map((line) => <li key={line} className="is-miss"><X size={14} /><span><Isolated block>{line}</Isolated></span></li>)}
                </ul>
              </div>
            </div>
            {summary.plan.length > 0 && (
              <div className="ps-list">
                <h4>{copy.plan}</h4>
                <ul>{summary.plan.map((line) => <li key={line}><ChevronLeft size={14} /><span><Isolated block>{line}</Isolated></span></li>)}</ul>
              </div>
            )}
            <button type="button" className="ps-primary" onClick={reset}>
              <RotateCcw size={15} /> {copy.again}
            </button>
          </section>
        )}

        {limitNote && phase !== "setup" && <p className="ps-limit">{limitNote[language]}</p>}
        <p className="ps-foot">{copy.light}</p>
      </main>
    </div>
  );
}
