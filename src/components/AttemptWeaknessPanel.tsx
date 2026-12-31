import { useEffect, useState } from "react";
import { apiUrl } from "../lib/api";
import { apiMessage } from "../lib/apiMessage";
import { useLanguage } from "../lib/i18n";

/**
 * Weak topics and mistake kinds for one finished exam attempt, with a button
 * that builds a short targeted practice set from those topics.
 */

type TopicReading = {
  subject: string;
  topic: string;
  judged: number;
  correct: number;
  wrongAnswer: number;
  skipped: number;
  missedPartial: number;
  missedPoints: number;
  accuracy: number;
  weak: boolean;
};

type Analysis = {
  totals: {
    questions: number;
    judged: number;
    correct: number;
    wrongAnswer: number;
    skipped: number;
    missedPartial: number;
    missedPoints: number;
    unmarked: number;
  };
  kinds: { WRONG_ANSWER: number; SKIPPED: number; MISSED_POINTS: number };
  topics: TopicReading[];
  weakTopics: TopicReading[];
  tooEarly: boolean;
  minJudged: number;
};

type PracticeItem = {
  stem: string;
  options: string[];
  correctIndex: number;
  explanation: string | null;
  subject: string | null;
  topic: string | null;
  origin: "BANK" | "AI";
  questionId: string | null;
};

type PracticeSet = { setId: string; items: PracticeItem[]; aiShort: boolean };

const FALLBACK_ERROR = "Something went wrong. Please try again in a moment.";

export default function AttemptWeaknessPanel({ attemptId }: { attemptId: string }) {
  const { t, tn, isArabic } = useLanguage();
  const [analysis, setAnalysis] = useState<Analysis | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [practice, setPractice] = useState<PracticeSet | null>(null);
  const [building, setBuilding] = useState(false);
  const [practiceError, setPracticeError] = useState<string | null>(null);
  const [picked, setPicked] = useState<Record<number, number>>({});

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    setAnalysis(null);
    setPractice(null);
    setPicked({});
    fetch(apiUrl(`/api/weakness/attempt/${encodeURIComponent(attemptId)}`), { credentials: "include" })
      .then(async (response) => {
        const payload = await response.json().catch(() => null);
        if (!response.ok) throw new Error(apiMessage(payload, t, t(FALLBACK_ERROR)));
        if (!cancelled) setAnalysis(payload as Analysis);
      })
      .catch((cause) => {
        if (!cancelled) setError(cause instanceof Error ? cause.message : t(FALLBACK_ERROR));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [attemptId]);

  async function buildPractice() {
    setBuilding(true);
    setPracticeError(null);
    setPicked({});
    try {
      const response = await fetch(apiUrl("/api/weakness/practice"), {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ attemptId, count: 5 }),
      });
      const payload = await response.json().catch(() => null);
      if (!response.ok) throw new Error(apiMessage(payload, t, t(FALLBACK_ERROR)));
      setPractice(payload as PracticeSet);
    } catch (cause) {
      setPracticeError(cause instanceof Error ? cause.message : t(FALLBACK_ERROR));
    } finally {
      setBuilding(false);
    }
  }

  if (loading) {
    return (
      <section className="insight-panel weakness-panel" aria-busy="true">
        <p className="term-status">{t("Looking at your answers…")}</p>
      </section>
    );
  }

  if (error || !analysis) {
    return (
      <section className="insight-panel weakness-panel">
        <p className="term-status term-error" role="alert">{error ?? t(FALLBACK_ERROR)}</p>
      </section>
    );
  }

  const { totals, kinds, topics, weakTopics, tooEarly, minJudged } = analysis;

  return (
    <section className="insight-panel weakness-panel" dir={isArabic ? "rtl" : "ltr"}>
      <h3>{t("Your weak points in this exam")}</h3>

      {totals.questions === 0 && <p className="term-status">{t("There are no answers to review for this exam yet.")}</p>}

      {totals.questions > 0 && (
        <>
          <p className="weakness-summary">
            {t("Correct")}: {totals.correct} / {totals.judged} · {t("Wrong answers")}: {kinds.WRONG_ANSWER} · {t("Skipped")}: {kinds.SKIPPED} · {t("Missed marks")}: {kinds.MISSED_POINTS}
          </p>
          {totals.unmarked > 0 && (
            <p className="term-status">{t("Some answers are still waiting to be marked, so they are not counted yet.")}</p>
          )}
          {tooEarly && (
            <p className="term-status">
              {tn("Too early to judge. Answer at least {count} marked questions to see a reliable picture.", { count: minJudged })}
            </p>
          )}

          {topics.length > 0 && (
            <ul className="weakness-topics">
              {topics.map((topic) => (
                <li key={`${topic.subject}|${topic.topic}`} className={topic.weak && !tooEarly ? "weakness-topic weak" : "weakness-topic"}>
                  <span>{topic.topic}</span>
                  <span className="weakness-topic-meta">
                    {topic.judged > 0 ? `${topic.accuracy}%` : t("Not marked yet")} · {t("Correct")} {topic.correct}/{topic.judged}
                  </span>
                </li>
              ))}
            </ul>
          )}

          {!tooEarly && weakTopics.length === 0 && totals.judged > 0 && (
            <p className="term-status">{t("No weak topics stand out in this exam.")}</p>
          )}

          {!tooEarly && weakTopics.length > 0 && (
            <div className="weakness-practice">
              <button type="button" className="feature-primary-button" onClick={() => void buildPractice()} disabled={building}>
                {building ? t("Building your practice…") : t("Study my weak points")}
              </button>
              {practiceError && <p className="term-status term-error" role="alert">{practiceError}</p>}
            </div>
          )}
        </>
      )}

      {practice && (
        <div className="weakness-practice-set">
          {practice.aiShort && <p className="term-status">{t("We added a few extra questions to make up the set.")}</p>}
          {practice.items.map((item, index) => {
            const choice = picked[index];
            const revealed = choice !== undefined;
            return (
              <article key={index} className="weakness-question">
                <p><strong>{index + 1}.</strong> {item.stem}</p>
                <div className="weakness-options">
                  {item.options.map((option, optionIndex) => (
                    <button
                      key={optionIndex}
                      type="button"
                      className={
                        revealed && optionIndex === item.correctIndex
                          ? "weakness-option correct"
                          : revealed && optionIndex === choice
                            ? "weakness-option wrong"
                            : "weakness-option"
                      }
                      disabled={revealed}
                      onClick={() => setPicked((prev) => ({ ...prev, [index]: optionIndex }))}
                    >
                      {option}
                    </button>
                  ))}
                </div>
                {revealed && (
                  <p className="term-status">
                    {choice === item.correctIndex ? t("Correct.") : t("Not quite. The correct answer is highlighted.")}
                    {item.explanation ? ` ${item.explanation}` : ""}
                  </p>
                )}
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
