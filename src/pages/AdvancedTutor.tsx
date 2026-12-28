import { useState, type FormEvent } from "react";
import AppMast from "../components/AppMast";
import AppRail from "../components/AppRail";
import { Link, useLocation, useNavigate } from "react-router-dom";
import {
  ArrowLeft, BookOpenCheck, FileText, GraduationCap, Send, Sparkles,
  Stethoscope, Upload, RotateCcw,
} from "lucide-react";
import { apiUrl } from "../lib/api";
import { useLanguage } from "../lib/i18n";
import FormattedMessage from "../components/FormattedMessage";
import VoiceControls from "../components/VoiceControls";
import "./advanced-tutor.css";
import { apiMessage } from "../lib/apiMessage";

type Mode = "oral-exam" | "lecture-grounded";
type Turn = { role: "user" | "assistant"; content: string };

function markSource(raw: string): string {
  if (/\[PAGE\s+\d+\]|\[SECTION:/i.test(raw)) return raw;
  const pages = raw.split("\f").map((page) => page.trim()).filter(Boolean);
  if (pages.length > 1) return pages.map((page, index) => `[PAGE ${index + 1}]\n${page}`).join("\n\n");
  return `[TEXT SOURCE: page boundaries unavailable]\n${raw}`;
}

export default function AdvancedTutor() {
  const { t, tn } = useLanguage();
  const location = useLocation();
  const navigate = useNavigate();
  const [mode, setMode] = useState<Mode>(location.state?.mode === "lecture-grounded" ? "lecture-grounded" : "oral-exam");
  const [source, setSource] = useState(typeof location.state?.context === "string" ? markSource(location.state.context) : "");
  const [message, setMessage] = useState(typeof location.state?.message === "string" ? location.state.message : "");
  const [history, setHistory] = useState<Turn[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const latestAnswer = [...history].reverse().find((turn) => turn.role === "assistant")?.content || "";

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const prompt = message.trim();
    if (prompt.length < 2 || busy) return;
    if (mode === "lecture-grounded" && source.trim().length < 80) {
      setError(t("Upload your lecture or paste a meaningful section first."));
      return;
    }

    setError("");
    setHistory((old) => [...old, { role: "user", content: prompt }]);
    setMessage("");
    setBusy(true);

    try {
      const response = await fetch(apiUrl("/api/ai/advanced-chat"), {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mode, message: prompt, source: source.trim(), history: history.slice(-12) }),
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(apiMessage(payload, t, `AI request failed (${response.status}). Please try again.`));
      if (typeof payload.answer !== "string" || !payload.answer.trim()) {
        throw new Error(t("The AI provider returned an empty answer. Please try again."));
      }
      setHistory((old) => [...old, { role: "assistant", content: payload.answer }]);
    } catch (cause) {
      setHistory((old) => old.length && old[old.length - 1].role === "user" && old[old.length - 1].content === prompt ? old.slice(0, -1) : old);
      setMessage(prompt);
      setError(cause instanceof Error ? cause.message : "Something went wrong. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  function changeMode(next: Mode) {
    if (busy) return;
    setMode(next);
    setHistory([]);
    setError("");
  }

  function resetSession() {
    if (busy) return;
    setHistory([]);
    setMessage("");
    setError("");
  }

  return (
    <main className="at-page ed-shell">
      <><AppMast /><AppRail /></>
      <header className="at-top">
        <Link to="/study-tools"><ArrowLeft size={16} /> {t("Study workspace")}</Link>
        <span><b>R</b> RECALLDOSE AI</span>
      </header>

      <section className="at-shell">
        <div className="at-heading">
          <span><Sparkles size={14} /> {t("ADVANCED LEARNING MODES")}</span>
          <h1>{mode === "oral-exam" ? t("Viva chat practice") : t("Lecture-Grounded Answers")}</h1>
          <p>{t("Practice your reasoning with an examiner, or ask questions using your own lecture as the source of truth.")}</p>
        </div>

        <div className="at-tabs">
          <button type="button" disabled={busy} className={mode === "oral-exam" ? "active" : ""} onClick={() => changeMode("oral-exam")}>
            <Stethoscope size={17} /> {t("Viva chat practice")}
          </button>
          <button type="button" disabled={busy} className={mode === "lecture-grounded" ? "active" : ""} onClick={() => changeMode("lecture-grounded")}>
            <BookOpenCheck size={17} /> {t("Lecture-Grounded Answers")}
          </button>
        </div>

        {mode === "oral-exam" ? (
          <div className="at-info"><GraduationCap size={19} /><div><strong>{t("One question at a time, the way a viva runs.")}</strong><p>{t("The examiner waits for your answer, evaluates how you think and asks one adaptive follow-up. Start by entering your faculty, subject and topic. You can type or use your device's voice typing.")}</p><p className="at-info-link">{t("Looking for the graded viva with a timed report?")} <Link to="/oral-exam">{t("Open the Oral exam")}</Link></p></div></div>
        ) : (
          <div className="at-info"><FileText size={19} /><div><strong>{t("Lecture first. Citations always.")}</strong><p>{t("Answers are limited to the source. PDF page markers are used only when extraction preserves page boundaries; text without reliable markers is labelled accordingly.")}</p></div></div>
        )}

        {mode === "lecture-grounded" && (
          <div className="at-source">
            <div className="at-source-head">
              <div><strong>{t("Lecture material")}</strong><small>{t("Required · do not include patient-identifiable information")}</small></div>
              <button type="button" onClick={() => navigate("/upload-ocr", { state: { returnTo: "/advanced-tutor", mode } })}><Upload size={15} /> Upload lecture</button>
            </div>
            <textarea value={source} onChange={(event) => setSource(event.target.value)} rows={8} maxLength={18000} placeholder={t("Upload a lecture or paste its text. Keep [PAGE 4] markers if available.")} />
            <small>{tn("{n} / 18,000 characters · verify OCR against the original.", { n: source.length.toLocaleString() })}</small>
          </div>
        )}

        <div className="at-chat" aria-live="polite">
          {history.length === 0 ? (
            <div className="at-empty"><p>{mode === "oral-exam" ? t("Example: start an oral exam in Pharmacology about beta blockers for a third-year student.") : t("Example: explain the mechanism on page 6 and cite the lecture section.")}</p></div>
          ) : history.map((turn, index) => (
            <article className={`at-turn ${turn.role}`} key={`${turn.role}-${index}`}>
              <span>{turn.role === "assistant" ? "DR" : "YOU"}</span>
              <div className="at-turn-content">{turn.role === "assistant" ? <FormattedMessage content={turn.content} /> : <p>{turn.content}</p>}</div>
            </article>
          ))}
          {busy && <div className="at-loading">{t("The examiner is thinking…")}</div>}
        </div>

        <form className="at-compose" onSubmit={(event) => void submit(event)}>
          <div className="at-compose-heading">
            <label htmlFor="advanced-message">{mode === "oral-exam" ? t("Your answer or exam topic") : t("Your lecture question")}</label>
            {history.length > 0 && <button className="at-reset" type="button" onClick={resetSession} disabled={busy}><RotateCcw size={13} /> {t("New session")}</button>}
          </div>
          <textarea id="advanced-message" rows={3} value={message} onChange={(event) => setMessage(event.target.value)} maxLength={4000} placeholder={mode === "oral-exam" ? t("Start an oral exam in Anatomy about the brachial plexus…") : t("Ask a question about the lecture…")} required />
          <div className="at-compose-foot"><small>{mode === "oral-exam" ? t("After the first question, answer in your own words.") : t("The AI should say when the lecture does not contain the answer.")}</small><button disabled={busy || message.trim().length < 2 || (mode === "lecture-grounded" && source.trim().length < 80)}>{busy ? t("Thinking…") : <>{t("Send")} <Send size={15} /></>}</button></div>
          <VoiceControls text={latestAnswer} onTranscript={(transcript) => setMessage((current: string) => current ? `${current} ${transcript}` : transcript)} disabled={busy} />
          {error && <p className="at-error" role="alert">{error}</p>}
        </form>

      </section>
    </main>
  );
}

