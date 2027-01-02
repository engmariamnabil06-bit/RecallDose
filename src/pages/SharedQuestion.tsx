import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { ArrowRight, Check, Copy, Share2, X } from "lucide-react";
import { apiUrl } from "../lib/api";
import { useLanguage, LanguageToggle } from "../lib/i18n";
import "../styles/shared-question.css";
import { apiMessage } from "../lib/apiMessage";

/**
 * The page a stranger lands on.
 *
 * It carries one question from the bank and nothing else: no student's name, no
 * institution, no uploaded material, no answer history. The answer is not in
 * the payload before the visitor picks, so the page cannot leak what it does
 * not have yet.
 */

type Question = { stem: string; subject: string | null; options: Array<{ id: string; text: string }> };

/**
 * The same link, passed on again. Whoever opened it can drop it into another
 * group without an account, which is the whole point of the link.
 */
function PassItOn() {
  const { t } = useLanguage();
  const [copied, setCopied] = useState(false);
  const url = typeof window === "undefined" ? "" : window.location.href;

  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2200);
    } catch {
      setCopied(false);
    }
  }

  return <div className="shq-pass">
    <a
      className="shq-pass-btn"
      href={`https://wa.me/?text=${encodeURIComponent(`${t("Try this question")} · RecallDose ${url}`)}`}
      target="_blank"
      rel="noopener noreferrer"
    >
      <Share2 size={14} aria-hidden="true" /> {t("WhatsApp")}
    </a>
    <button type="button" className="shq-pass-btn" onClick={() => void copy()}>
      <Copy size={14} aria-hidden="true" /> {copied ? t("Link copied") : t("Copy link")}
    </button>
  </div>;
}
type Result = { correct: boolean; correctOptionId: string | null; explanation: string | null };

export default function SharedQuestion() {
  const { t } = useLanguage();
  const { token = "" } = useParams();
  const [question, setQuestion] = useState<Question | null>(null);
  const [picked, setPicked] = useState<string | null>(null);
  const [result, setResult] = useState<Result | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let alive = true;
    fetch(apiUrl(`/api/public/questions/${encodeURIComponent(token)}`))
      .then(async (response) => {
        const payload = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(apiMessage(payload, t, "This link does not work, or the question was removed."));
        if (alive) setQuestion(payload.question as Question);
      })
      .catch((cause) => { if (alive) setError(cause instanceof Error ? cause.message : t("This link does not work, or the question was removed.")); })
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, [token]);

  async function answer(optionId: string) {
    if (result || !question) return;
    setPicked(optionId);
    try {
      const response = await fetch(apiUrl(`/api/public/questions/${encodeURIComponent(token)}/answer`), {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ optionId }),
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(apiMessage(payload, t, "Could not check that answer. Try again."));
      setResult(payload as Result);
    } catch (cause) {
      setPicked(null);
      setError(cause instanceof Error ? cause.message : t("Could not check that answer. Try again."));
    }
  }

  return <div className="shq-page">
    <header className="shq-top">
      <Link to="/" className="shq-brand"><span>R</span> <b>RECALLDOSE</b></Link>
      <LanguageToggle />
    </header>

    <main className="shq-main">
      {loading && <p className="shq-loading">{t("Loading…")}</p>}

      {!loading && error && <div className="shq-card">
        <p className="shq-error">{t(error)}</p>
      </div>}

      {question && <div className="shq-card">
        <span className="shq-kicker">{t("A question from RecallDose")}</span>
        <h1 dir="auto">{question.stem}</h1>

        <div className="shq-options">
          {question.options.map((option) => {
            const isPicked = picked === option.id;
            const isRight = result?.correctOptionId === option.id;
            return <button
              key={option.id}
              type="button"
              className={`shq-option ${isPicked ? "is-picked" : ""} ${result ? (isRight ? "is-right" : isPicked ? "is-wrong" : "") : ""}`}
              onClick={() => void answer(option.id)}
              disabled={Boolean(result)}
            >
              <span dir="auto">{option.text}</span>
              {result && isRight && <Check size={16} aria-hidden="true" />}
              {result && isPicked && !isRight && <X size={16} aria-hidden="true" />}
            </button>;
          })}
        </div>

        {!result && <p className="shq-hint">{t("Answer first, then see the result.")}</p>}

        {result && <div className="shq-result">
          <strong className={result.correct ? "is-right" : "is-wrong"}>{result.correct ? t("Correct") : t("Not quite")}</strong>
          {result.explanation && <>
            <span className="shq-why">{t("Why")}</span>
            <p dir="auto">{result.explanation}</p>
          </>}
        </div>}

        {error && result === null && picked === null && <p className="shq-error" role="alert">{error}</p>}
      </div>}

      {result && <div className="shq-invite">
        <p>{t("Want a dose like this every day?")}</p>
        <Link to="/register" className="shq-cta">{t("Make a free account")} <ArrowRight size={15} /></Link>
        <small>{t("You are seeing one question. To practise more, make a free account.")}</small>
        <small>{t("Upload your own lecture and practise from it.")}</small>
      </div>}

      {question && <PassItOn />}
    </main>

    <footer className="shq-foot">
      <span>{t("RecallDose turns your lectures into questions you can answer, and explains what you get wrong.")}</span>
      <Link to="/register">{t("Make a free account")}</Link>
    </footer>
  </div>;
}
