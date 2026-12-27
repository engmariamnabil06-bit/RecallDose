import { useEffect, useRef, useState } from "react";
import AppMast from "../components/AppMast";
import AppRail from "../components/AppRail";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { apiUrl } from "../lib/api";
import ShareQuestion from "../components/ShareQuestion";
import { useLanguage } from "../lib/i18n";
import { ThemeToggleButton } from "../components/ThemeProvider";
import { apiMessage } from "../lib/apiMessage";

type RecallOption = {
  id: string;
  text: string;
};

type RecallQuestion = {
  id: string;
  order: number;
  text: string;
  type: string;
  difficulty: string;
  subject: string | null;
  topic: string | null;
  answered: boolean;
  options: RecallOption[];
};

type RecallSessionData = {
  session: {
    id: string;
    status: string;
    totalQuestions: number;
    startedAt: string;
  };
  questions: RecallQuestion[];
};

type AnswerResult = {
  answer: {
    id: string;
    isCorrect: boolean;
    selectedOptionId: string;
  };
  question: {
    id: string;
    explanation: string | null;
    correctOptionId: string;
    correctAnswer: string;
  };
  session: {
    id: string;
    totalQuestions: number;
    correctAnswers: number;
    wrongAnswers: number;
    skippedAnswers: number;
  };
};

const RecallSession = () => {
  const { t, tn } = useLanguage();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const dailyDoseId = searchParams.get("dailyDoseId");
  const blockParam = searchParams.get("block");

  const [sessionData, setSessionData] =
    useState<RecallSessionData | null>(null);

  const [currentQuestionIndex, setCurrentQuestionIndex] =
    useState(0);

  const [selectedOptionId, setSelectedOptionId] =
    useState<string | null>(null);

  const [submitted, setSubmitted] = useState(false);

  const [answerResult, setAnswerResult] =
    useState<AnswerResult | null>(null);

  // Dr. Subject writes a fresh explanation from the student's own material
  // when an answer is wrong. The course explanation shows first, and the
  // generated one replaces it when it arrives, with the passages it quoted.
  const [aiExplanation, setAiExplanation] = useState<{
    text: string;
    citations: { passageId: string; noteTitle: string; quote: string }[];
    coverageNote: string;
    usedFallback: boolean;
  } | null>(null);

  const [aiExplanationState, setAiExplanationState] = useState<
    "idle" | "loading" | "ready" | "error"
  >("idle");

  const [isLoading, setIsLoading] = useState(true);

  const [sessionSummary, setSessionSummary] = useState<{
    totalQuestions: number;
    correctAnswers: number;
    wrongAnswers: number;
    skippedAnswers: number;
  } | null>(null);

  const [isSubmitting, setIsSubmitting] =
    useState(false);

  const [error, setError] = useState<string | null>(null);

  // Faculties that do hold usable questions, fetched only when the student's
  // own faculty has none. Computed server-side from the bank, never hardcoded.
  const [otherFaculties, setOtherFaculties] = useState<
    { faculty: string; subjects: string[]; questions: number }[] | null
  >(null);

  const [switchingFaculty, setSwitchingFaculty] = useState<string | null>(null);

  // One session per visit: React re-runs this effect on remount and a fast
  // double tap can fire it twice, which used to create two IN_PROGRESS
  // sessions for a single Start tap.
  const startedRef = useRef(false);

  useEffect(() => {
    if (startedRef.current) return;
    startedRef.current = true;
    const startSession = async () => {
      try {
        setIsLoading(true);
        setError(null);

        const response = await fetch(
          apiUrl("/api/recall/session"),
          {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
            },
            credentials: "include",
            body: JSON.stringify({
              count: 5,
              ...(dailyDoseId ? { dailyDoseId } : {}),
              ...(blockParam ? { block: blockParam } : {}),
            }),
          }
        );

        const data = await response.json();

        if (!response.ok) {
          throw new Error(
            data.message ||
              t("Could not start recall session.")
          );
        }

        setSessionData(data);
        const firstUnanswered = data.questions.findIndex(
          (question: RecallQuestion) => !question.answered
        );

        if (firstUnanswered < 0) {
          navigate("/dashboard", { replace: true });
          return;
        }

        setCurrentQuestionIndex(firstUnanswered);
      } catch (error) {
        console.error(
          "START RECALL SESSION ERROR:",
          error
        );

        const text =
          error instanceof Error
            ? error.message
            : t("Something went wrong while starting your recall session.");

        if (/no recall questions|no academic subjects|needs a faculty/i.test(text)) {
          try {
            const availability = await fetch(apiUrl("/api/recall/availability"), {
              credentials: "include",
            });
            if (availability.ok) {
              const payload = await availability.json();
              if (Array.isArray(payload.faculties) && payload.faculties.length > 0) {
                setOtherFaculties(payload.faculties);
              }
            }
          } catch {
            // The message still stands on its own if this check fails.
          }
        }

        if (error instanceof Error) {
          setError(error.message);
        } else {
          setError(
            t("Something went wrong while starting your recall session.")
          );
        }
      } finally {
        setIsLoading(false);
      }
    };

    startSession();
  }, []);

  const currentQuestion =
    sessionData?.questions[currentQuestionIndex];

  const handleSubmit = async () => {
    if (
      !selectedOptionId ||
      submitted ||
      !sessionData ||
      !currentQuestion
    ) {
      return;
    }

    try {
      setIsSubmitting(true);
      setError(null);

      const response = await fetch(
        apiUrl(`/api/recall/session/${sessionData.session.id}/answer`),
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          credentials: "include",
          body: JSON.stringify({
            questionId: currentQuestion.id,
            selectedOptionId,
          }),
        }
      );

      const data = await response.json();

      if (!response.ok) {
        throw new Error(
          apiMessage(data, t, "Could not submit answer.")
        );
      }

      setAnswerResult(data);
      setSubmitted(true);

      if (data.answer && data.answer.isCorrect === false) {
        setAiExplanation(null);
        setAiExplanationState("loading");

        fetch(apiUrl("/api/ai/study/mistake-explanation"), {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          credentials: "include",
          body: JSON.stringify({ questionId: currentQuestion.id }),
        })
          .then(async (aiResponse) => {
            const payload = await aiResponse.json().catch(() => ({}));
            if (!aiResponse.ok || typeof payload.text !== "string") {
              throw new Error(apiMessage(payload, t, "AI explanation unavailable"));
            }
            return {
              text: payload.text as string,
              citations: Array.isArray(payload.citations) ? payload.citations : [],
              coverageNote: typeof payload.coverageNote === "string" ? payload.coverageNote : "",
              usedFallback: Boolean(payload.usedFallback),
            };
          })
          .then((lesson) => {
            setAiExplanation(lesson);
            setAiExplanationState("ready");
          })
          .catch(() => {
            setAiExplanationState("error");
          });
      } else {
        setAiExplanation(null);
        setAiExplanationState("idle");
      }
    } catch (error) {
      console.error(
        "SUBMIT RECALL ANSWER ERROR:",
        error
      );

      if (error instanceof Error) {
        setError(error.message);
      } else {
        setError(
          t("Something went wrong while submitting your answer.")
        );
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleNext = () => {
    if (!sessionData) {
      return;
    }

    const isLastQuestion =
      currentQuestionIndex ===
      sessionData.questions.length - 1;

    if (isLastQuestion) {
      const finalSession = answerResult?.session;
      setSessionSummary({
        totalQuestions: finalSession?.totalQuestions ?? sessionData.questions.length,
        correctAnswers: finalSession?.correctAnswers ?? 0,
        wrongAnswers: finalSession?.wrongAnswers ?? 0,
        skippedAnswers: finalSession?.skippedAnswers ?? 0,
      });
      return;
    }

    setCurrentQuestionIndex(
      (currentIndex) => currentIndex + 1
    );

    setSelectedOptionId(null);
    setSubmitted(false);
    setAnswerResult(null);
    setAiExplanation(null);
    setAiExplanationState("idle");
    setError(null);
  };

  // The faculty step is a choice, not a wall: picking a faculty saves it to
  // the profile and starts the session in the same tap.
  const startSessionWithFaculty = async (faculty: string) => {
    setSwitchingFaculty(faculty);
    setError(null);

    try {
      const response = await fetch(apiUrl("/api/recall/session"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          count: 5,
          faculty,
          rememberFaculty: true,
          ...(dailyDoseId ? { dailyDoseId } : {}),
          ...(blockParam ? { block: blockParam } : {}),
        }),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(apiMessage(data, t, "Could not start recall session."));
      }

      setSessionData(data);
      const firstUnanswered = data.questions.findIndex(
        (question: RecallQuestion) => !question.answered
      );
      setCurrentQuestionIndex(firstUnanswered < 0 ? 0 : firstUnanswered);
      setError(null);
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : t("Could not start recall session.")
      );
    } finally {
      setSwitchingFaculty(null);
    }
  };

  if (isLoading) {
    return (
      <div className="recall-session-page ed-shell">
        <><AppMast /><AppRail /></>
        <div className="recall-session-inner">
          <div className="session-loading">
            <span className="session-loading-line"></span>

            <h1>{t(t("Preparing your recall session."))}</h1>

            <p>
              Selecting questions based on your current
              learning profile.
            </p>
          </div>
        </div>
      </div>
    );
  }

  const needsFaculty = Boolean(error && /needs a faculty/i.test(error));
  const facultyHasNoQuestions = Boolean(
    error && /no recall questions|no academic subjects/i.test(error)
  );
  const facultyStep = needsFaculty || facultyHasNoQuestions;

  if (error && !sessionData) {
    return (
      <div className="recall-session-page">
        <div className="recall-session-inner recall-session-inner--step">
          <div className="session-step">
            <span className="session-step-eyebrow">
              {t("RECALL ENGINE")}
            </span>

            {facultyStep ? (
              <>
                <h1>
                  {t(
                    needsFaculty
                      ? "Pick your faculty to start."
                      : "There are no questions for your faculty yet."
                  )}
                </h1>

                <p className="session-step-line">
                  {t(
                    needsFaculty
                      ? "We save it to your profile, then start the session with the questions ready for it."
                      : "Pick a faculty that has questions ready, or upload a lecture and we write the questions from it."
                  )}
                </p>

                {otherFaculties === null && (
                  <p className="session-step-note">
                    {t("Checking which faculties have questions ready…")}
                  </p>
                )}

                {otherFaculties !== null && otherFaculties.length > 0 && (
                  <div className="session-step-list">
                    {otherFaculties.map((entry) => (
                      <button
                        key={entry.faculty}
                        type="button"
                        className="session-faculty"
                        data-busy={switchingFaculty === entry.faculty}
                        disabled={switchingFaculty !== null}
                        onClick={() => startSessionWithFaculty(entry.faculty)}
                      >
                        <span className="session-faculty-name">
                          {t(entry.faculty)}
                        </span>
                        <span className="session-faculty-count">
                          {switchingFaculty === entry.faculty
                            ? t("Starting…")
                            : tn("{n} questions", { n: entry.questions })}
                        </span>
                      </button>
                    ))}
                  </div>
                )}

                {otherFaculties !== null && otherFaculties.length > 0 && (
                  <p className="session-step-note">
                    {t("Your faculty isn't listed?")}{" "}
                    <Link to="/upload-ocr">{t("Upload a lecture")}</Link>{" "}
                    {t("and RecallDose writes the questions from it.")}
                  </p>
                )}
              </>
            ) : (
              <>
                <h1>{t("We couldn't start your session.")}</h1>
                <p className="session-step-line">{t(error)}</p>
              </>
            )}

            <div className="session-step-foot">
              <Link to="/recall" className="session-step-back">
                {t("Back to Recall")}
              </Link>
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (sessionSummary) {
    const accuracy = sessionSummary.totalQuestions > 0
      ? Math.round((sessionSummary.correctAnswers / sessionSummary.totalQuestions) * 100)
      : 0;

    return (
      <div className="recall-session-page">
        <div className="recall-session-inner">
          <main className="question-container session-summary-card">
            <div className="rs-mast rs-mast-summary">
              <Link to="/dashboard" className="rs-brand" aria-label={t("RecallDose")}>
                <span className="rs-mark" aria-hidden="true">R</span>
                <span className="rs-word">RecallDose</span>
              </Link>
              <Link to="/dashboard" className="rs-mast-back">{t("Dashboard")}</Link>
            </div>
            <span className="feature-eyebrow">{t(t("SESSION COMPLETE"))}</span>
            <h1>{t(t("Your recall, measured."))}</h1>
            <p className="session-summary-intro">{t(t("A focused review is another step toward long-term retention."))}</p>
            <div className="session-summary-score">
              <strong>{accuracy}%</strong>
              <span>accuracy</span>
            </div>
            <div className="session-summary-stats">
              <div><strong>{sessionSummary.correctAnswers}</strong><span>{t(t("Correct"))}</span></div>
              <div><strong>{sessionSummary.wrongAnswers}</strong><span>{t(t("Incorrect"))}</span></div>
              <div><strong>{sessionSummary.skippedAnswers}</strong><span>{t(t("Skipped"))}</span></div>
              <div><strong>{sessionSummary.totalQuestions}</strong><span>{t(t("Total"))}</span></div>
            </div>
            <div className="session-summary-actions">
              <Link to="/mistakes" className="feature-secondary-button">{t(t("Review mistakes"))}</Link>
              <Link to="/dashboard" className="feature-primary-button">{t(t("Back to dashboard"))}</Link>
            </div>
          </main>
        </div>
      </div>
    );
  }

  if (!sessionData || !currentQuestion) {
    return (
      <div className="recall-session-page">
        <div className="recall-session-inner">
          <div className="session-error">
            <h1>{t(t("No questions available."))}</h1>

            <p>
              There are currently no questions available
              for your academic profile.
            </p>

            <Link
              to="/dashboard"
              className="feature-primary-button"
            >
              Back to Dashboard
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const progress =
    ((currentQuestionIndex + 1) /
      sessionData.questions.length) *
    100;

  const isCorrect =
    answerResult?.answer?.isCorrect ?? false;

  const correctOption =
    answerResult &&
    currentQuestion.options.find(
      (option) =>
        option.id === answerResult?.question?.correctOptionId
    );

  return (
    <div className="recall-session-page">
      <div className="recall-session-inner">
        <div className="rs-mast">
          <Link to="/dashboard" className="rs-brand" aria-label={t("RecallDose")}>
            <span className="rs-mark" aria-hidden="true">R</span>
            <span className="rs-word">RecallDose</span>
          </Link>
          <span className="rs-mast-actions">
            <ThemeToggleButton className="rs-theme-toggle" compact />
            <Link to="/dashboard" className="rs-mast-back">{t("Dashboard")}</Link>
          </span>
        </div>

        <header className="recall-session-header">
          <Link
            to="/recall"
            className="session-back"
          >
            ← {t("Exit session")}
          </Link>

          <div className="session-progress-info">
            <span>{t("QUESTION")}</span>

            <span dir="ltr">
              {currentQuestionIndex + 1} /{" "}
              {sessionData.questions.length}
            </span>
          </div>

          <div className="session-progress-bar">
            <span
              style={{
                width: `${progress}%`,
              }}
            ></span>
          </div>
        </header>

        <main className="question-container">
          <div className="question-meta">
            {currentQuestion.subject && (
              <span>{t(currentQuestion.subject)}</span>
            )}

            {currentQuestion.topic && (
              <span>{t(currentQuestion.topic)}</span>
            )}

            <span>{t(currentQuestion.difficulty)}</span>
          </div>

          <h1 dir="auto">{currentQuestion.text}</h1>

          <ShareQuestion questionId={currentQuestion.id} />

          {currentQuestion.options.length === 0 && (
            <div className="answer-submit-error" role="status">
              <p>
                {t("This question has no answer options yet, so it cannot be answered. Move on to the next question; it is recorded for the question bank to fix.")}
              </p>
            </div>
          )}

          <div className="question-options">
            {currentQuestion.options.map(
              (option, index) => {
                const isSelected =
                  selectedOptionId === option.id;

                const isCorrectOption =
                  submitted &&
                  option.id === correctOption?.id;

                const isWrongSelectedOption =
                  submitted &&
                  !isCorrect &&
                  isSelected;

                return (
                  <button
                    key={option.id}
                    type="button"
                    className={`question-option ${
                      isSelected ? "selected" : ""
                    } ${
                      isCorrectOption
                        ? "correct"
                        : ""
                    } ${
                      isWrongSelectedOption
                        ? "incorrect"
                        : ""
                    }`}
                    onClick={() => {
                      if (!submitted && !isSubmitting) {
                        setSelectedOptionId(
                          option.id
                        );
                      }
                    }}
                    disabled={
                      submitted || isSubmitting
                    }
                  >
                    <span className="option-letter">
                      {String.fromCharCode(65 + index)}
                    </span>

                    {/* The mark carries the meaning; the colour only supports
                        it, so the state survives for a colour-blind reader. */}
                    {isCorrectOption && (
                      <span className="option-mark option-mark-correct" aria-hidden="true">✓</span>
                    )}
                    {isWrongSelectedOption && (
                      <span className="option-mark option-mark-wrong" aria-hidden="true">✕</span>
                    )}
                    {(isCorrectOption || isWrongSelectedOption) && (
                      <span className="sr-only">
                        {isCorrectOption ? t("Correct") : t("Incorrect")}
                      </span>
                    )}

                    <span className="option-text" dir="auto">
                      {option.text}
                    </span>
                  </button>
                );
              }
            )}
          </div>

          {error && (
            <div className="answer-submit-error">
              <p>{error}</p>
            </div>
          )}

          {!submitted && currentQuestion.options.length === 0 ? (
            <button
              type="button"
              className="submit-answer-button"
              onClick={() => void handleNext()}
            >
              {t("Next question →")}
            </button>
          ) : !submitted ? (
            <button
              type="button"
              className="submit-answer-button"
              disabled={
                !selectedOptionId || isSubmitting
              }
              onClick={handleSubmit}
            >
              {isSubmitting
                ? t("Checking...")
                : t("Check Answer →")}
            </button>
          ) : (
            <div
              className={`answer-feedback ${
                isCorrect
                  ? "answer-feedback-correct"
                  : "answer-feedback-incorrect"
              }`}
            >
              <div className="answer-feedback-content">
                <strong>
                  {isCorrect
                    ? t("Correct answer.")
                    : t("Incorrect answer.")}
                </strong>

                {!isCorrect && correctOption && (
                  <p className="correct-answer-reveal">
                    <strong>{t(t("Correct answer:"))}</strong>{" "}
                    <span dir="auto">{correctOption.text}</span>
                  </p>
                )}

                {!isCorrect && aiExplanation ? (
                  <div className="answer-ai-explanation">
                    <span className="answer-ai-label">
                      {t("Dr. Subject explains")}
                    </span>
                    <p dir="auto">{aiExplanation.text}</p>
                    {aiExplanation.citations.length > 0 && (
                      <ul className="lesson-citations">
                        {aiExplanation.citations.map((citation) => (
                          <li key={citation.passageId}>
                            <span dir="auto">{citation.noteTitle}</span>
                            <q dir="auto">{citation.quote}</q>
                          </li>
                        ))}
                      </ul>
                    )}
                    {aiExplanation.coverageNote && (
                      <small className="lesson-coverage">
                        {aiExplanation.coverageNote}
                      </small>
                    )}
                    <small>
                      {aiExplanation.usedFallback
                        ? t("Your own material does not cover this point. This comes from the question's own course explanation.")
                        : aiExplanation.citations.length > 0
                          ? t("Quoted from your own material.")
                          : t("Explanation of the question above.")}
                    </small>
                  </div>
                ) : (
                  <p dir="auto">
                    {answerResult?.question?.explanation ||
                      (isCorrect
                        ? t("Good recall. Keep building on this concept.")
                        : t("This question has been added to your mistake history for review."))}
                  </p>
                )}

                {!isCorrect &&
                  aiExplanationState === "loading" && (
                    <p className="answer-ai-pending">
                      {t("Dr. Subject is writing a deeper explanation from this question…")}
                    </p>
                  )}

                {!isCorrect && aiExplanationState === "error" && (
                  <p className="answer-ai-pending">
                    {t("The AI tutor could not answer just now. The course explanation above still applies.")}
                  </p>
                )}
              </div>

              <button
                type="button"
                className="next-question-button"
                onClick={handleNext}
              >
                {currentQuestionIndex ===
                sessionData.questions.length - 1
                  ? t("Finish Session")
                  : t("Next Question →")}
              </button>
            </div>
          )}
        </main>
      </div>
    </div>
  );
};

export default RecallSession;