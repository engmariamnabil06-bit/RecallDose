import { Fragment, useMemo, useRef, useState } from "react";
import { Volume2 } from "lucide-react";
import { apiUrl } from "../lib/api";
import { apiMessage } from "../lib/apiMessage";
import { deviceVoiceFor } from "../lib/device-voice";
import { useLanguage } from "../lib/i18n";

/**
 * Explanation text where medical words can be tapped for an English and Arabic
 * meaning. Meanings come from the server (cached there); this component keeps
 * the answers it has already seen so a second tap is instant.
 */

type TermFound = { found: true; termEn: string; termAr: string; meaningEn: string; meaningAr: string };
type TermAnswer = TermFound | { found: false };

const STOPWORDS = new Set([
  "about", "after", "again", "against", "also", "another", "because", "before", "being", "between", "both",
  "could", "does", "during", "each", "even", "every", "from", "have", "having", "here", "into", "itself",
  "just", "like", "make", "many", "more", "most", "much", "must", "only", "other", "over", "same", "should",
  "since", "some", "such", "than", "that", "their", "theirs", "them", "then", "there", "these", "they",
  "this", "those", "through", "under", "until", "very", "were", "what", "when", "where", "which", "while",
  "whom", "will", "with", "within", "without", "would", "your", "yours", "answer", "correct", "question",
  "option", "options", "exam", "study", "student", "explanation", "because", "remember", "knowing",
]);

const cache = new Map<string, TermAnswer>();

/** Splits one sentence into plain text and tappable Latin words of four or more letters. */
function tokens(sentence: string): Array<{ text: string; term: string | null }> {
  const out: Array<{ text: string; term: string | null }> = [];
  const pattern = /[A-Za-z][A-Za-z'-]{3,}/g;
  let last = 0;
  for (const match of sentence.matchAll(pattern)) {
    const start = match.index ?? 0;
    const word = match[0];
    if (start > last) out.push({ text: sentence.slice(last, start), term: null });
    const lower = word.toLowerCase();
    out.push({ text: word, term: STOPWORDS.has(lower) ? null : lower });
    last = start + word.length;
  }
  if (last < sentence.length) out.push({ text: sentence.slice(last), term: null });
  return out;
}

function speak(text: string, arabic: boolean): boolean {
  if (typeof window === "undefined" || !("speechSynthesis" in window) || typeof SpeechSynthesisUtterance === "undefined") return false;
  const synth = window.speechSynthesis;
  synth.cancel();
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.lang = arabic ? "ar-EG" : "en-GB";
  const voice = deviceVoiceFor(text);
  if (voice) utterance.voice = voice;
  synth.speak(utterance);
  return true;
}

export function speechAvailable(): boolean {
  return typeof window !== "undefined" && "speechSynthesis" in window && typeof SpeechSynthesisUtterance !== "undefined";
}

export default function TermText({ text, className }: { text: string; className?: string }) {
  const { t, tn, isArabic } = useLanguage();
  const [active, setActive] = useState<{ term: string; context: string } | null>(null);
  const [answer, setAnswer] = useState<TermAnswer | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const requestId = useRef(0);

  const sentences = useMemo(() => String(text ?? "").split(/(?<=[.!?؟])\s+/), [text]);

  async function open(term: string, context: string) {
    if (active?.term === term && active?.context === context) {
      setActive(null);
      return;
    }
    setActive({ term, context });
    setError(null);
    const key = `${term}\u0000${context}`;
    const known = cache.get(key);
    if (known) {
      setAnswer(known);
      setLoading(false);
      return;
    }
    const current = ++requestId.current;
    setAnswer(null);
    setLoading(true);
    try {
      const response = await fetch(apiUrl("/api/terms/lookup"), {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ term, context }),
      });
      const payload = await response.json().catch(() => null);
      if (!response.ok) throw new Error(apiMessage(payload, t, t("We could not look this word up right now. Try again in a moment.")));
      const result = payload as TermAnswer;
      cache.set(key, result);
      if (current === requestId.current) setAnswer(result);
    } catch (cause) {
      if (current === requestId.current) {
        setError(cause instanceof Error ? cause.message : t("We could not look this word up right now. Try again in a moment."));
      }
    } finally {
      if (current === requestId.current) setLoading(false);
    }
  }

  const found = answer && answer.found ? answer : null;

  return (
    <>
      <p className={className}>
        {sentences.map((sentence, sentenceIndex) => (
          <Fragment key={sentenceIndex}>
            {sentenceIndex > 0 ? " " : null}
            {tokens(sentence).map((piece, index) =>
              piece.term ? (
                <button
                  type="button"
                  key={index}
                  className="term-tap"
                  aria-label={tn("Meaning of {word}", { word: piece.text })}
                  onClick={() => void open(piece.term as string, sentence)}
                >
                  {piece.text}
                </button>
              ) : (
                <Fragment key={index}>{piece.text}</Fragment>
              ),
            )}
          </Fragment>
        ))}
      </p>
      {active && (
        <div className="term-popover" role="dialog" aria-label={t("Word meaning")} dir={isArabic ? "rtl" : "ltr"}>
          <div className="term-popover-head">
            <strong>{active.term}</strong>
            <button type="button" className="term-close" onClick={() => setActive(null)} aria-label={t("Close")}>×</button>
          </div>
          {loading && <p className="term-status">{t("Looking up this word…")}</p>}
          {error && <p className="term-status term-error" role="alert">{error}</p>}
          {answer && !answer.found && !loading && (
            <p className="term-status">{t("We could not find a clear meaning for this word in this sentence.")}</p>
          )}
          {found && (
            <div className="term-meaning">
              <p><strong>{found.termEn}</strong> · <span dir="rtl">{found.termAr}</span></p>
              <p><span className="term-label">{t("English")}:</span> {found.meaningEn}</p>
              <p dir="rtl"><span className="term-label">{t("Arabic")}:</span> {found.meaningAr}</p>
              <div className="term-speak">
                <button
                  type="button"
                  className="feature-secondary-button"
                  disabled={!speechAvailable()}
                  onClick={() => speak(found.termEn, false)}
                >
                  <Volume2 size={15} /> {t("Hear in English")}
                </button>
                <button
                  type="button"
                  className="feature-secondary-button"
                  disabled={!speechAvailable()}
                  onClick={() => speak(found.termAr, true)}
                >
                  <Volume2 size={15} /> {t("Hear in Arabic")}
                </button>
              </div>
              {!speechAvailable() && <p className="term-status">{t("Pronunciation is not available on this device.")}</p>}
            </div>
          )}
        </div>
      )}
    </>
  );
}
