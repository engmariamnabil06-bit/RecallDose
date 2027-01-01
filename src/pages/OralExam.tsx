import { useCallback, useEffect, useRef, useState } from "react";
import AppMast from "../components/AppMast";
import AppRail from "../components/AppRail";
import { Link } from "react-router-dom";
import { ArrowLeft, ArrowRight, Check, Ear, GraduationCap, Mic, MicOff, RotateCcw, Volume2, VolumeX } from "lucide-react";
import { apiUrl } from "../lib/api";
import { useLanguage } from "../lib/i18n";
import "./oral-exam.css";
import { deviceVoiceFor } from "../lib/device-voice";
import { teacherNameEn } from "../lib/teacher-voice";
import { apiMessage } from "../lib/apiMessage";

type Language = "ar" | "en";
type Phase = "setup" | "asking" | "marked" | "summary";

type Question = {
  id: string;
  text: string;
  subject?: string | null;
  topic?: string | null;
  difficulty?: string | null;
  options: { id: string; text: string }[];
};

type Mark = {
  score: number;
  verdict: "correct" | "partial" | "incorrect";
  headline: string;
  feedback: string;
  strengths: string[];
  gaps: string[];
  followUp: string;
  correctAnswer: string;
  explanation: string;
  engine: "model" | "rubric";
  source?: "model" | "bank";
};

type Summary = {
  reportId?: string | null;
  saved?: boolean;
  total: number;
  outOf: number;
  percent: number;
  band: string;
  headline: string;
  bandLine: string;
  strengths: string[];
  gaps: string[];
  plan: string[];
  answered: number;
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
    eyebrow: "ORAL EXAM",
    title: "Sit a viva, out loud.",
    intro: "The examiner asks one question, you answer with your voice, and it marks your answer before the next question.",
    subject: "Subject",
    material: "Your material",
    materialPaste: "Paste a section instead",
    materialHint: "The examiner writes the questions from this. Nothing is borrowed from anyone else's notes.",
    pasteLabel: "Lecture section",
    pastePlaceholder: "Paste the part of your lecture that covers the topic. A few paragraphs with the facts, not just headings.",
    sourceModel: "Questions written by the examiner from your material",
    sourceBank: "Questions from your question bank",
    inviteAdd: "Add material",
    markedBank: "This question came from the question bank, not from your notes.",
    markedModel: "Written by the examiner from your own material.",
    needMaterial: "Pick one of your notes, or paste a lecture section, to start.",
    allSubjects: "All subjects",
    language: "Exam language",
    questions: "Questions",
    start: "Start the viva",
    starting: "Preparing…",
    question: "Question",
    of: "of",
    speak: "Ask it out loud",
    voiceOn: "Voice on",
    voiceOff: "Voice off",
    listening: "Listening… tap to stop",
    answerByVoice: "Answer by voice",
    answer: "Your answer",
    answerPlaceholder: "Speak, or type your answer here if the microphone is not available.",
    submit: "Submit answer",
    marking: "Marking…",
    next: "Next question",
    finish: "See my mark",
    followUp: "Follow-up",
    strengths: "What was strong",
    gaps: "What to fix",
    correct: "Answer key",
    summaryTitle: "Your viva result",
    again: "Sit another viva",
    engineModel: "Marked by the study model",
    engineRubric: "Marked by the built-in answer-key grader",
    noQuestions: "No active questions for that subject yet.",
    micUnsupported: "This browser cannot hear you speak. Type your answer instead - it is marked the same way.",
    micBlocked: "Microphone is blocked. Tap the lock icon next to the address, set Microphone to Allow, then tap Answer by voice again. You can type your answer instead.",
    micMissing: "No microphone was found on this device. Type your answer instead.",
    micAsking: "Asking for the microphone…",
    voiceUnavailable: "Voice answers are not available in this browser. Type your answer - it is marked the same way.",
    noArabicVoice: "This device has no Arabic voice. Questions will be read with the English voice.",
    emptyAnswer: "Say or type an answer first.",
    error: "Something went wrong. Try again.",
  },
  ar: {
    eyebrow: "امتحان شفوي",
    title: "امتحن نفسك بصوتك.",
    intro: "الدكتور بيسأل سؤال واحد، إنت بتجاوب بصوتك، وهو بيصحح قبل السؤال اللي بعده.",
    subject: "المادة",
    material: "مادتك",
    materialPaste: "الصقي سكشن بدل كده",
    materialHint: "الممتحن بيكتب الأسئلة من المادة دي. مفيش حاجة بتتاخد من ملازم حد تاني.",
    pasteLabel: "سكشن من المحاضرة",
    pastePlaceholder: "الصقي الجزء اللي بيشرح الموضوع. كام فقرة فيها المعلومات، مش عناوين بس.",
    sourceModel: "الأسئلة كتبها الممتحن من مادتك",
    sourceBank: "الأسئلة من بنك الأسئلة",
    inviteAdd: "أضيفي مادة",
    markedBank: "السؤال ده من بنك الأسئلة، مش من مذكراتك.",
    markedModel: "الممتحن كتبه من مادتك إنت.",
    needMaterial: "اختار ملزمة من ملازمك، أو الصقي سكشن من المحاضرة، عشان تبدأي.",
    allSubjects: "كل المواد",
    language: "لغة الامتحان",
    questions: "عدد الأسئلة",
    start: "ابدئي الامتحان",
    starting: "بنجهّز…",
    question: "سؤال",
    of: "من",
    speak: "اسمعي السؤال تاني",
    voiceOn: "الصوت شغال",
    voiceOff: "الصوت مقفول",
    listening: "بسمعك… دوسي توقفي",
    answerByVoice: "جاوبي بصوتك",
    answer: "إجابتك",
    answerPlaceholder: "اتكلمي، أو اكتب إجابتك هنا لو المايك مش متاح.",
    submit: "سلّمي الإجابة",
    marking: "بصحح…",
    next: "السؤال اللي بعده",
    finish: "شوفي درجتك",
    followUp: "سؤال متابعة",
    strengths: "اللي كان كويس",
    gaps: "اللي محتاج تصليح",
    correct: "الإجابة الصح",
    summaryTitle: "نتيجة الامتحان الشفوي",
    again: "امتحان تاني",
    engineModel: "التصحيح بموديل المذاكرة",
    engineRubric: "التصحيح بمصحح بنك الأسئلة",
    noQuestions: "مفيش أسئلة في المادة دي.",
    micUnsupported: "المتصفح ده مش بيسمعك. اكتب إجابتك، وهتتصحح بنفس الطريقة.",
    micBlocked: "المايك مقفول. من علامة القفل اللي جنب اللينك اختار Allow للمايك، وبعدين دوسي جاوبي بصوتك تاني. أو اكتب إجابتك وهتتصحح زي الصوت.",
    micMissing: "مفيش مايك على الجهاز ده. اكتب إجابتك.",
    micAsking: "بستأذن في المايك…",
    voiceUnavailable: "الإجابة بالصوت مش متاحة في المتصفح ده. اكتب إجابتك، وهتتصحح بنفس الطريقة.",
    noArabicVoice: "مفيش صوت عربي على الجهاز ده، فالسؤال هيتقرا بالإنجليزي.",
    emptyAnswer: "اتكلمي أو اكتب إجابة الأول.",
    error: "حصلت مشكلة. جرّب تاني.",
  },
} as const;

/**
 * Bidi isolation for anything that can be English or mixed inside the Arabic
 * layout. Without this, an English question in an RTL page puts its question
 * mark at the wrong end of the line, because the punctuation takes the
 * paragraph's direction instead of the sentence's.
 */
function Isolated({ children, block = false }: { children: React.ReactNode; block?: boolean }) {
  return block
    ? <bdi dir="auto" className="oe-isolated-block">{children}</bdi>
    : <bdi dir="auto">{children}</bdi>;
}

function recognitionCtor() {
  const w = window as unknown as {
    SpeechRecognition?: new () => SpeechRecognitionLike;
    webkitSpeechRecognition?: new () => SpeechRecognitionLike;
  };
  return w.SpeechRecognition || w.webkitSpeechRecognition || null;
}

export default function OralExam() {
  // The exam follows the site switch, so a student who chose Arabic does not
  // have to choose again here.
  const { t, language } = useLanguage();
  // The exam has its own language: switching it changes the questions and the
  // examiner, not the site the student is reading.
  const [examLanguage, setExamLanguage] = useState<Language>(language);
  // The site language is read from the saved profile after the first render, so
  // the exam language follows it until the student picks one for this session.
  // Without this the setup labels stayed English for an Arabic account.
  const [examLanguagePicked, setExamLanguagePicked] = useState(false);
  useEffect(() => {
    if (!examLanguagePicked) setExamLanguage(language);
  }, [language, examLanguagePicked]);
  const copy = COPY[examLanguage];
  // The page furniture (back link, eyebrow, title, intro) reads in the site
  // language; only the viva itself follows the exam language the student picked.
  const chrome = COPY[language];
  const [phase, setPhase] = useState<Phase>("setup");
  const [subjects, setSubjects] = useState<{ subject: string; count: number }[]>([]);
  const [materials, setMaterials] = useState<{ id: string; title: string; subject: string; characters: number }[]>([]);
  const [materialId, setMaterialId] = useState("paste");
  const [pasted, setPasted] = useState("");
  const [source, setSource] = useState<"model" | "bank" | "">("");
  const [sourceNote, setSourceNote] = useState("");
  const [materialNote, setMaterialNote] = useState("");
  const [invite, setInvite] = useState<{ text: string; href: string; action: string } | null>(null);
  const [subject, setSubject] = useState("");
  const [count, setCount] = useState(3);
  const [engine, setEngine] = useState<"model" | "rubric">("rubric");
  const [questions, setQuestions] = useState<Question[]>([]);
  const [index, setIndex] = useState(0);
  const [transcript, setTranscript] = useState("");
  const [interim, setInterim] = useState("");
  const [listening, setListening] = useState(false);
  const [asking, setAsking] = useState(false);
  // Some browsers ship no speech recognition at all (and in-app browsers strip
  // it). Say so up front and keep typing as the way through, rather than
  // showing a button that does nothing when tapped.
  const [hasRecognition, setHasRecognition] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [voiceOn, setVoiceOn] = useState(() => {
    try { return window.localStorage.getItem("rd-viva-voice") !== "off"; } catch { return true; }
  });
  const [mark, setMark] = useState<Mark | null>(null);
  const [marks, setMarks] = useState<{ questionId: string; topic: string; score: number; verdict: string; question: string; answer: string }[]>([]);
  const [summary, setSummary] = useState<Summary | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);

  const current = questions[index];
  // One label, no repetition: a generated question takes the material's subject,
  // and an item with nothing real to say shows no line at all.
  const cardLabel = Array.from(new Set(
    [current?.subject, current?.topic].map((value) => (value || "").trim()).filter(Boolean),
  )).join(" · ");

  useEffect(() => { setHasRecognition(Boolean(recognitionCtor())); }, []);

  useEffect(() => {
    void (async () => {
      try {
        const response = await fetch(apiUrl("/api/ai/oral-exam/subjects"), { credentials: "include" });
        if (!response.ok) return;
        const payload = await response.json();
        setSubjects(Array.isArray(payload.subjects) ? payload.subjects : []);
        if (payload.engine === "model" || payload.engine === "rubric") setEngine(payload.engine);
      } catch {
        /* the setup screen still works with the all-subjects option */
      }
      try {
        const response = await fetch(apiUrl("/api/ai/oral-exam/materials"), { credentials: "include" });
        if (!response.ok) return;
        const payload = await response.json();
        const list = Array.isArray(payload.materials) ? payload.materials : [];
        setMaterials(list);
        if (list.length > 0) setMaterialId(list[0].id);
      } catch {
        /* the paste box still works without a saved list */
      }
    })();
  }, []);

  useEffect(() => () => {
    recognitionRef.current?.abort();
    if ("speechSynthesis" in window) window.speechSynthesis.cancel();
  }, []);

  const speak = useCallback((text: string) => {
    if (!("speechSynthesis" in window) || !text.trim()) return;
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    // The examiner speaks the student's own examLanguage. An Arabic question read by an
    // English voice is worse than no voice at all, so the device's Arabic voice is
    // required and the student is told when it is missing.
    // The examiner is the student's own teacher where the device has that voice.
    const teacherVoice = deviceVoiceFor(text, teacherNameEn());
    const voices = window.speechSynthesis.getVoices();
    if (examLanguage === "ar") {
      const arabic = (teacherVoice && teacherVoice.lang.toLowerCase().startsWith("ar") ? teacherVoice : undefined)
        ?? voices.find((voice) => voice.lang.toLowerCase() === "ar-eg")
        ?? voices.find((voice) => voice.lang.toLowerCase().startsWith("ar"));
      if (!arabic) {
        setNotice(COPY.ar.noArabicVoice);
        setSpeaking(false);
        return;
      }
      utterance.voice = arabic;
      utterance.lang = arabic.lang;
    } else {
      const english = (teacherVoice && teacherVoice.lang.toLowerCase().startsWith("en") ? teacherVoice : undefined)
        ?? voices.find((voice) => voice.lang.toLowerCase().startsWith("en"));
      if (english) utterance.voice = english;
      utterance.lang = "en-US";
    }
    // A viva is read slower than a chat answer: this is a question to think about.
    utterance.rate = examLanguage === "ar" ? 0.86 : 0.95;
    utterance.pitch = 1;
    utterance.onend = () => setSpeaking(false);
    utterance.onerror = () => setSpeaking(false);
    setSpeaking(true);
    window.speechSynthesis.speak(utterance);
  }, [examLanguage]);

  // A new question is read out as soon as it appears, the way an examiner asks it.
  useEffect(() => {
    if (!voiceOn || phase !== "asking" || !current?.text) return;
    const timer = window.setTimeout(() => speak(current.text), 350);
    return () => window.clearTimeout(timer);
  }, [current?.id, current?.text, phase, voiceOn, speak]);

  function toggleVoice() {
    setVoiceOn((on) => {
      const next = !on;
      try { window.localStorage.setItem("rd-viva-voice", next ? "on" : "off"); } catch { /* private mode */ }
      if (!next && "speechSynthesis" in window) window.speechSynthesis.cancel();
      return next;
    });
  }

  function stopListening() {
    recognitionRef.current?.abort();
    recognitionRef.current = null;
    setListening(false);
    setInterim("");
  }

  function toggleListening() {
    if (listening) {
      recognitionRef.current?.stop();
      setListening(false);
      return;
    }
    const Recognition = recognitionCtor();
    if (!Recognition) {
      setHasRecognition(false);
      setNotice(copy.micUnsupported);
      return;
    }
    void beginListening(Recognition);
  }

  /**
   * Ask for the microphone at the moment the student taps, not on page load:
   * a permission prompt that appears before they asked for anything is the
   * fastest way to get a permanent deny. If the microphone is refused, say
   * exactly how to undo it and leave typing in place.
   */
  async function beginListening(Recognition: new () => SpeechRecognitionLike) {
    setNotice("");
    setAsking(true);
    try {
      if (navigator.mediaDevices?.getUserMedia) {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        stream.getTracks().forEach((track) => track.stop());
      }
    } catch (cause) {
      setAsking(false);
      const name = cause instanceof DOMException ? cause.name : "";
      setNotice(name === "NotAllowedError" || name === "SecurityError" ? copy.micBlocked
        : name === "NotFoundError" || name === "OverconstrainedError" ? copy.micMissing
        : copy.micUnsupported);
      return;
    }
    setAsking(false);
    try {
      const recognition = new Recognition();
      recognition.lang = examLanguage === "ar" ? "ar-EG" : "en-US";
      recognition.interimResults = true;
      recognition.continuous = false;
      recognition.maxAlternatives = 1;
      recognition.onresult = (event) => {
        let finalText = "";
        let pending = "";
        for (let i = 0; i < event.results.length; i += 1) {
          const result = event.results[i];
          const said = result?.[0]?.transcript ?? "";
          if (i === event.results.length - 1 && pending === "" && said) pending = said;
          finalText += said;
        }
        setInterim(pending);
        if (finalText.trim()) setTranscript((currentText) => (currentText ? `${currentText} ${finalText}` : finalText).trim());
      };
      recognition.onerror = (event) => {
        setListening(false);
        setNotice(event.error === "not-allowed" ? copy.micBlocked : copy.micUnsupported);
      };
      recognition.onend = () => { setListening(false); setInterim(""); };
      recognitionRef.current = recognition;
      setNotice("");
      setListening(true);
      recognition.start();
    } catch {
      setListening(false);
      setNotice(copy.micUnsupported);
    }
  }

  async function start() {
    setBusy(true); setError(""); setNotice("");
    try {
      const response = await fetch(apiUrl("/api/ai/oral-exam/start"), {
        method: "POST", credentials: "include", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          subject: subject || undefined,
          count,
          examLanguage,
          materialId: materialId === "paste" ? undefined : materialId,
          materialText: materialId === "paste" ? pasted : undefined,
        }),
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(apiMessage(payload, t, copy.noQuestions));
      if (!Array.isArray(payload.questions) || payload.questions.length === 0) throw new Error(copy.noQuestions);
      setQuestions(payload.questions);
      if (payload.engine) setEngine(payload.engine);
      setSource(payload.source === "model" || payload.source === "bank" ? payload.source : "");
      setSourceNote(typeof payload.sourceNote === "string" ? payload.sourceNote : "");
      setMaterialNote(typeof payload.materialNote === "string" ? payload.materialNote : "");
      setInvite(payload.invite && typeof payload.invite.text === "string" ? payload.invite : null);
      setIndex(0); setMarks([]); setMark(null); setSummary(null);
      setTranscript(""); setPhase("asking");
      window.setTimeout(() => speak(payload.questions[0].text), 350);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : copy.error);
    } finally { setBusy(false); }
  }

  async function submitAnswer() {
    if (!current) return;
    if (!transcript.trim()) { setError(copy.emptyAnswer); return; }
    stopListening();
    setBusy(true); setError("");
    try {
      const response = await fetch(apiUrl("/api/ai/oral-exam/answer"), {
        method: "POST", credentials: "include", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ questionId: current.id, transcript, examLanguage }),
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(apiMessage(payload, t, copy.error));
      const nextMark = payload as Mark;
      setMark(nextMark);
      setMarks((old) => [...old, { questionId: current.id, topic: current.topic || "", score: nextMark.score, verdict: nextMark.verdict, question: current.text, answer: transcript }]);
      setPhase("marked");
      if (nextMark.followUp) window.setTimeout(() => speak(nextMark.followUp), 300);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : copy.error);
    } finally { setBusy(false); }
  }

  async function advance() {
    stopListening();
    const nextIndex = index + 1;
    setMark(null); setTranscript(""); setInterim(""); setNotice(""); setError("");
    if (nextIndex < questions.length) {
      setIndex(nextIndex);
      setPhase("asking");
      window.setTimeout(() => speak(questions[nextIndex].text), 300);
      return;
    }
    setBusy(true);
    try {
      const response = await fetch(apiUrl("/api/ai/oral-exam/finish"), {
        method: "POST", credentials: "include", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ results: marks, examLanguage, subject: subject || null, materialTitle: materials.find((item) => item.id === materialId)?.title || null }),
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(apiMessage(payload, t, copy.error));
      setSummary(payload as Summary);
      setPhase("summary");
      window.speechSynthesis?.cancel();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : copy.error);
    } finally { setBusy(false); }
  }

  function reset() {
    window.speechSynthesis?.cancel();
    setPhase("setup"); setQuestions([]); setMarks([]); setMark(null); setSummary(null);
    setTranscript(""); setInterim(""); setNotice(""); setError(""); setIndex(0);
  }

  const scoreClass = (score: number) => (score >= 7 ? "is-good" : score >= 4 ? "is-partial" : "is-weak");

  return (
    <main className="oe-page ed-shell" dir={examLanguage === "ar" ? "rtl" : "ltr"} lang={examLanguage}>
      <><AppMast /><AppRail /></>
      <header className="oe-top">
        <Link to="/dashboard"><ArrowLeft size={16} /> {language === "ar" ? "الرئيسية" : "Dashboard"}</Link>
        <span className="oe-brand"><b>R</b> RECALLDOSE</span>
      </header>

      <section className="oe-shell">
        <div className="oe-heading">
          <span className="oe-eyebrow"><GraduationCap size={15} /> {chrome.eyebrow}</span>
          <h1>{chrome.title}</h1>
          <p>{chrome.intro}</p>
          <span className={`oe-engine ${engine === "model" ? "is-model" : ""}`}>
            {engine === "model" ? copy.engineModel : copy.engineRubric}
          </span>
          {source && (
            <p className={`oe-source ${source === "model" ? "is-model" : ""}`}>
              <strong>{source === "model" ? copy.sourceModel : copy.sourceBank}</strong>
              {sourceNote && <span>{sourceNote}</span>}
            </p>
          )}
          {source === "bank" && (materialNote || invite) && (
            <div className="oe-invite">
              {materialNote && <p>{materialNote}</p>}
              {invite && (
                <p>
                  {invite.text}{" "}
                  <Link to={invite.href}>{invite.action || copy.inviteAdd}</Link>
                </p>
              )}
            </div>
          )}
        </div>

        {phase === "setup" && (
          <div className="oe-panel">
            <label className="oe-field">
              <span>{copy.subject}</span>
              <select value={subject} onChange={(event) => setSubject(event.target.value)}>
                <option value="">{copy.allSubjects}</option>
                {subjects.map((item) => (
                  <option key={item.subject} value={item.subject}>{item.subject} ({item.count})</option>
                ))}
              </select>
            </label>
            <label className="oe-field">
              <span>{copy.material}</span>
              <select value={materialId} onChange={(event) => setMaterialId(event.target.value)}>
                {materials.map((item) => (
                  <option key={item.id} value={item.id}>{item.title} · {item.characters.toLocaleString()}</option>
                ))}
                <option value="paste">{copy.materialPaste}</option>
              </select>
              <small className="oe-hint">{copy.materialHint}</small>
              {materials.length === 0 && (
                <div className="oe-invite">
                  <p>
                    {examLanguage === "ar"
                      ? "مفيش مذكرات عندك، فالجلسة دي هتكون من بنك الأسئلة."
                      : "You have no notes yet, so this exam comes from the question bank."}{" "}
                    <Link to="/study-tools">{copy.inviteAdd}</Link>
                  </p>
                </div>
              )}
            </label>
            {materialId === "paste" && (
              <label className="oe-field">
                <span>{copy.pasteLabel}</span>
                <textarea rows={6} value={pasted} onChange={(event) => setPasted(event.target.value)} placeholder={copy.pastePlaceholder} maxLength={12000} />
              </label>
            )}
            <div className="oe-row">
              <label className="oe-field">
                <span>{copy.language}</span>
                <select value={examLanguage} onChange={(event) => { setExamLanguagePicked(true); setExamLanguage(event.target.value as Language); }}>
                  <option value="en">English</option>
                  <option value="ar">العربية المصرية</option>
                </select>
              </label>
              <label className="oe-field">
                <span>{copy.questions}</span>
                <select value={count} onChange={(event) => setCount(Number(event.target.value))}>
                  {[1, 2, 3, 4, 5].map((value) => <option key={value} value={value}>{value}</option>)}
                </select>
              </label>
            </div>
            <button className="oe-primary" onClick={() => void start()} disabled={busy}>
              {busy ? copy.starting : <>{copy.start} <ArrowRight size={16} /></>}
            </button>
          </div>
        )}

        {phase !== "setup" && phase !== "summary" && current && (
          <div className="oe-panel oe-exam">
            <div className="oe-progress">
              <span className="oe-counter">
                <span>{copy.question}</span> <bdi>{index + 1}</bdi> <span>{copy.of}</span> <bdi>{questions.length}</bdi>
              </span>
              <div className="oe-track"><span style={{ width: `${((index + (mark ? 1 : 0)) / questions.length) * 100}%` }} /></div>
            </div>

            <article className="oe-question">
              {cardLabel && <small><Isolated>{cardLabel}</Isolated></small>}
              <h2><Isolated block>{current.text}</Isolated></h2>
              <div className="oe-question-actions">
                <button type="button" className={speaking ? "oe-ghost is-active" : "oe-ghost"} onClick={() => speak(current.text)}>
                  <Volume2 size={16} /> {copy.speak}
                </button>
                <button type="button" className={voiceOn ? "oe-ghost is-active" : "oe-ghost"} onClick={toggleVoice} aria-pressed={voiceOn}>
                  {voiceOn ? <Volume2 size={16} /> : <VolumeX size={16} />} {voiceOn ? copy.voiceOn : copy.voiceOff}
                </button>
                {hasRecognition && (
                  <button type="button" className={listening ? "oe-ghost is-recording" : "oe-ghost"} onClick={toggleListening} disabled={phase === "marked" || asking}>
                    {listening ? <MicOff size={16} /> : <Mic size={16} />} {asking ? copy.micAsking : listening ? copy.listening : copy.answerByVoice}
                  </button>
                )}
              </div>
            </article>

            {phase === "asking" && (
              <div className="oe-answer">
                <label className="oe-field">
                  <span>{copy.answer}</span>
                  <textarea
                    rows={4}
                    dir="auto"
                    value={transcript}
                    onChange={(event) => setTranscript(event.target.value)}
                    placeholder={copy.answerPlaceholder}
                    maxLength={4000}
                  />
                </label>
                {!hasRecognition && <p className="oe-voice-note"><MicOff size={14} /> {copy.voiceUnavailable}</p>}
                {interim && <p className="oe-interim" dir="auto"><Ear size={14} /> <Isolated>{interim}</Isolated></p>}
                <button className="oe-primary" onClick={() => void submitAnswer()} disabled={busy}>
                  {busy ? copy.marking : <>{copy.submit} <ArrowRight size={16} /></>}
                </button>
              </div>
            )}

            {phase === "marked" && mark && (
              <article className={`oe-mark ${scoreClass(mark.score)}`}>
                <div className="oe-score"><bdi dir="ltr"><strong>{mark.score}</strong><small>/10</small></bdi></div>
                <div className="oe-mark-body">
                  <small className="oe-mark-source">
                    {mark.source === "bank" ? copy.markedBank : copy.markedModel}
                  </small>
                  <h3><Isolated block>{mark.headline}</Isolated></h3>
                  <p><Isolated block>{mark.feedback}</Isolated></p>
                  {mark.strengths.length > 0 && (
                    <div className="oe-list"><h4>{copy.strengths}</h4><ul>{mark.strengths.map((item) => <li key={item}><Check size={14} /> <Isolated>{item}</Isolated></li>)}</ul></div>
                  )}
                  {mark.gaps.length > 0 && (
                    <div className="oe-list"><h4>{copy.gaps}</h4><ul>{mark.gaps.map((item) => <li key={item}><Isolated>{item}</Isolated></li>)}</ul></div>
                  )}
                  {mark.followUp && (
                    <div className="oe-followup"><h4>{copy.followUp}</h4><p><Isolated block>{mark.followUp}</Isolated></p>
                      <button type="button" className="oe-ghost" onClick={() => speak(mark.followUp)}><Volume2 size={15} /> {copy.speak}</button>
                    </div>
                  )}
                  <button className="oe-primary" onClick={() => void advance()} disabled={busy}>
                    {index + 1 < questions.length ? <>{copy.next} <ArrowRight size={16} /></> : <>{copy.finish} <ArrowRight size={16} /></>}
                  </button>
                </div>
              </article>
            )}
          </div>
        )}

        {phase === "summary" && summary && (
          <div className="oe-panel oe-summary">
            <span className="oe-eyebrow">{copy.summaryTitle}</span>
            <div className="oe-final">
              <bdi dir="ltr"><strong>{summary.total}</strong><small>/ {summary.outOf}</small></bdi>
              <span className={`oe-band ${summary.percent >= 70 ? "is-good" : summary.percent >= 50 ? "is-partial" : "is-weak"}`}>{summary.percent}%</span>
            </div>
            <p className="oe-bandline"><Isolated block>{summary.bandLine}</Isolated></p>
            <div className="oe-columns">
              <div className="oe-list"><h4>{copy.strengths}</h4><ul>{summary.strengths.map((item) => <li key={item}><Check size={14} /> <Isolated>{item}</Isolated></li>)}</ul></div>
              <div className="oe-list"><h4>{copy.gaps}</h4><ul>{summary.gaps.map((item) => <li key={item}><Isolated>{item}</Isolated></li>)}</ul></div>
            </div>
            <div className="oe-list"><h4>{examLanguage === "ar" ? "خطة المراجعة" : "What to do next"}</h4>
              <ul>{summary.plan.map((item) => <li key={item}><Isolated>{item}</Isolated></li>)}</ul>
            </div>
            {marks.length > 0 && <div className="oe-breakdown">
              <h4>{examLanguage === "ar" ? "سؤال بسؤال" : "Question by question"}</h4>
              <ol>{marks.map((item, markIndex) => <li key={`${item.questionId}-${markIndex}`}>
                <div className="oe-breakdown-head">
                  <strong>{markIndex + 1}. {item.question}</strong>
                  <span className={`oe-band ${scoreClass(item.score)}`}>{item.score}/10</span>
                </div>
                {item.topic && <p className="oe-breakdown-topic">{item.topic}</p>}
                {item.answer && <p className="oe-breakdown-answer"><span>{examLanguage === "ar" ? "إجابتك" : "Your answer"}</span>{item.answer}</p>}
                {item.verdict && <p className="oe-breakdown-verdict">{item.verdict}</p>}
              </li>)}</ol>
            </div>}
            {summary.saved && <p className="oe-saved">{examLanguage === "ar" ? "الامتحان ده محفوظ في حسابك، وتقدري ترجعي له من صفحة حسابك." : "This viva is saved to your account, and you can come back to it from your profile."}</p>}
            <button className="oe-primary" onClick={reset}><RotateCcw size={16} /> {copy.again}</button>
          </div>
        )}

        {notice && <p className="oe-notice" role="status">{notice}</p>}
        {error && <p className="oe-error" role="alert">{error}</p>}
        <p className="oe-disclaimer">
          {examLanguage === "ar"
            ? "امتحان تدريبي، مش امتحان رسمي."
            : "Practice, not an official examination."}
        </p>
      </section>
    </main>
  );
}
