import { useEffect, useRef, useState, type ReactNode, type FormEvent } from "react";
import { Link, useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { AlertTriangle, ArrowLeft, ArrowRight, Brain, CheckCircle2, Clock3, CalendarClock, LogOut, Repeat, RotateCcw, Target, TrendingUp } from "lucide-react";
import { apiUrl } from "../lib/api";
import PastPapers from "../components/PastPapers";
import { examTitle, examDescription } from "../lib/examCopy";
import { useDateFormat } from "../lib/dates";
import { useLanguage, LanguageToggle } from "../lib/i18n";
import AppMast from "../components/AppMast";
import AppRail from "../components/AppRail";
import { subjectIcon, accuracyTone } from "../components/SubjectVisual";
import "../components/subject-visual.css";
import ExamQuestionNav from "../components/ExamQuestionNav";
import { TeacherVoicePicker } from "../components/TeacherVoicePicker";
import { hasEnoughForPercent } from "../lib/accuracy";
import { asArray, asNumber } from "../lib/safe-payload";
import { apiMessage } from "../lib/apiMessage";

type SubjectSummary = {
  subject: string;
  questionsSolved: number;
  correctAnswers: number;
  wrongAnswers: number;
  accuracy: number;
};

type WeakSpot = {
  id: string;
  subject: string;
  topic: string;
  accuracy: number;
  mistakeCount: number;
  priority: number;
};

type Mistake = {
  id: string;
  questionId: string;
  questionText: string;
  explanation: string | null;
  type: string;
  selectedAnswer: string | null;
  correctAnswer: string | null;
  reviewCount: number;
  resolved: boolean;
  createdAt: string;
  explanationSource?: string | null;
  /** "LECTURE_EXAM" for a wrong answer from the student's own lecture paper. */
  source?: string | null;
};

type DashboardPayload = {
  stats: {
    recallStrength: number;
    questionsRecalled: number;
    correctAnswers: number;
    wrongAnswers: number;
    weakSpots: number;
    dayStreak: number;
  };
  subjects: SubjectSummary[];
  weakSpots: WeakSpot[];
  allMistakes: Mistake[];
  sessions: { total: number; completed: number };
};

type User = {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  role: string;
  emailVerified: boolean;
};

type DailyDose = {
  id: string;
  type: string;
  status: string;
  title: string;
  description: string | null;
  subject: string | null;
  topic: string | null;
  targetCount: number | null;
  completedCount: number;
  scheduledDate: string;
};

type RecallTwin = {
  overview: {
    totalQuestions: number;
    totalCorrect: number;
    totalWrong: number;
    overallAccuracy: number;
  };
  knowledgeStates: {
    mastered: number;
    stable: number;
    struggling: number;
    critical: number;
  };
  strongestAreas: Array<{
    subject: string;
    topic: string | null;
    accuracy: number;
    knowledgeState: string;
  }>;
  weakestAreas: Array<{
    subject: string;
    topic: string;
    accuracy: number;
    mistakeCount: number;
    priority: number;
    knowledgeState: string;
  }>;
  riskAreas: Array<{ subject: string; topic: string | null; accuracy: number; questionsSolved: number; mistakeCount: number; knowledgeState: string; daysSinceActivity: number; riskScore: number; reason: string; nextAction: string }>;
  nextActions: Array<{ subject: string; topic: string | null; riskScore: number; reason: string; action: string; daysSinceActivity: number }>;
  generatedAt: string;
  methodology: string;
  unresolvedMistakes: number;
  weakSpotCount: number;
};

/**
 * The dashboard payload, with every part a page reads present.
 *
 * Six signed-in pages read this one response and each dereferences a different
 * part of it: stats.recallStrength, sessions.completed, items.length,
 * overview.totalQuestions. A response missing any of those blanked the page with
 * no message, which is the worst failure there is - the student cannot tell
 * whether the site broke or they did. Normalising once, here, means a missing
 * block reads as zero and the page still says something true.
 */
function normalizeDashboard(raw: unknown): Record<string, any> {
  const source = (raw && typeof raw === "object" ? raw : {}) as Record<string, any>;
  const num = (value: unknown) => (typeof value === "number" && Number.isFinite(value) ? value : 0);
  const arr = (value: unknown) => (Array.isArray(value) ? value : []);
  return {
    ...source,
    stats: {
      recallStrength: num(source.stats?.recallStrength),
      questionsRecalled: num(source.stats?.questionsRecalled),
      correctAnswers: num(source.stats?.correctAnswers),
      wrongAnswers: num(source.stats?.wrongAnswers),
      weakSpots: num(source.stats?.weakSpots),
      dayStreak: num(source.stats?.dayStreak),
      flashcards: num(source.stats?.flashcards),
      notes: num(source.stats?.notes),
      subjectsTracked: num(source.stats?.subjectsTracked),
      availableQuestions: num(source.stats?.availableQuestions),
    },
    sessions: { completed: num(source.sessions?.completed), started: num(source.sessions?.started) },
    overview: {
      totalQuestions: num(source.overview?.totalQuestions),
      overallAccuracy: num(source.overview?.overallAccuracy),
      examsCompleted: num(source.overview?.examsCompleted),
    },
    knowledgeStates: {
      mastered: num(source.knowledgeStates?.mastered),
      learning: num(source.knowledgeStates?.learning),
      untouched: num(source.knowledgeStates?.untouched),
    },
    unresolvedMistakes: num(source.unresolvedMistakes),
    weakSpotCount: num(source.weakSpotCount),
    mistakes: arr(source.mistakes),
    allMistakes: arr(source.allMistakes),
    subjects: arr(source.subjects),
    weakSpots: arr(source.weakSpots),
    items: arr(source.items),
    payloadIncomplete: !source.stats || !Array.isArray(source.mistakes),
  };
}

/** One line where a page would otherwise look complete but be quietly missing data. */
function IncompleteNotice({ data }: { data: any }) {
  const { t } = useLanguage();
  if (!data?.payloadIncomplete) return null;
  return (
    <p className="insight-note" role="status">
      {t("Some of your numbers did not load. The rest of the page still works - reload when you can.")}
    </p>
  );
}

/**
 * The mistake-bank payload, with every list and number present.
 *
 * This page read data.byTopic.length and data.repeated.length straight off the
 * response, so a payload without them left the page blank rather than saying
 * anything. A missing list is now an empty list, which the page already knows how
 * to render honestly.
 */
function normalizeMistakes(raw: unknown): Record<string, any> {
  const source = (raw && typeof raw === "object" ? raw : {}) as Record<string, any>;
  const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : 0);
  const arr = (v: unknown) => (Array.isArray(v) ? v : []);
  return {
    ...source,
    totals: {
      answered: num(source.totals?.answered),
      correct: num(source.totals?.correct),
      wrong: num(source.totals?.wrong),
      // These four were dropped here while the server sent them, so the "Topics
      // with misses" and "Missed more than once" cards read a missing number and
      // rendered empty above a list that filled correctly.
      distinctQuestionsWrong: num(source.totals?.distinctQuestionsWrong),
      topicsWrong: num(source.totals?.topicsWrong),
      repeatedQuestions: num(source.totals?.repeatedQuestions),
      unresolved: num(source.totals?.unresolved),
    },
    totalMistakes: num(source.totalMistakes),
    openMistakes: num(source.openMistakes),
    byTopic: arr(source.byTopic),
    repeated: arr(source.repeated),
    recent: arr(source.recent),
    payloadIncomplete: !Array.isArray(source.byTopic) || !Array.isArray(source.repeated),
  };
}

/** The recall-twin payload, same rule: missing becomes empty, never blank. */
function normalizeRecallTwin(raw: unknown): Record<string, any> {
  const source = (raw && typeof raw === "object" ? raw : {}) as Record<string, any>;
  const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : 0);
  const arr = (v: unknown) => (Array.isArray(v) ? v : []);
  return {
    ...source,
    overview: {
      totalQuestions: num(source.overview?.totalQuestions),
      overallAccuracy: num(source.overview?.overallAccuracy),
    },
    knowledgeStates: {
      mastered: num(source.knowledgeStates?.mastered),
      stable: num(source.knowledgeStates?.stable),
      learning: num(source.knowledgeStates?.learning),
    },
    unresolvedMistakes: num(source.unresolvedMistakes),
    weakSpotCount: num(source.weakSpotCount),
    strongestAreas: arr(source.strongestAreas),
    weakestAreas: arr(source.weakestAreas),
    nextActions: arr(source.nextActions),
    methodology: typeof source.methodology === "string" ? source.methodology : "",
    strength: num(source.strength ?? source.recallStrength),
    sessions: num(source.sessions),
    predictions: arr(source.predictions),
    timeline: arr(source.timeline),
    topics: arr(source.topics),
    // The twin payload carries overview, knowledge states, areas and next actions;
    // it has never carried predictions or topics, so testing for those marked a
    // complete payload as broken and showed the warning on every load.
    payloadIncomplete: !source.overview || !Array.isArray(source.riskAreas),
  };
}

function useApiData<T>(path: string) {
  const { t } = useLanguage();
  const [data, setData] = useState<T | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;

    async function load() {
      try {
        const response = await fetch(apiUrl(path), {
          credentials: "include",
        });
        const payload = await response.json().catch(() => ({}));

        if (!response.ok) {
          throw new Error(apiMessage(payload, t, "Could not load this page."));
        }

        // Every page that reads /api/dashboard gets the same shape back, whether
        // the response carried it or not. A missing block becomes zeros and empty
        // lists here, once, instead of blanking six pages in six different ways.
        if (!cancelled) {
          const shaped =
            path === "/api/dashboard" ? normalizeDashboard(payload)
            : path === "/api/insights/mistakes" ? normalizeMistakes(payload)
            : path === "/api/recall-twin" ? normalizeRecallTwin(payload)
            : payload;
          setData(shaped as T);
        }
      } catch (cause) {
        if (!cancelled) {
          setError(cause instanceof Error ? cause.message : "Something went wrong.");
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    void load();
    return () => {
      cancelled = true;
    };
  }, [path]);

  return { data, loading, error };
}

/** A stable accent per page, derived from the route rather than hand-picked. */
function pageAccent(pathname: string) {
  const known: Record<string, string> = {
    "/weak-spots": "violet",
    "/mistakes": "rose",
    "/dr-recall": "teal",
    "/progress": "amber",
    "/exams": "indigo",
    "/review-schedule": "sky",
    "/profile": "slate",
    "/daily-dose": "lime",
  };
  return known[pathname] ?? "violet";
}

function PageShell({
  eyebrow,
  title,
  description,
  children,
  withMast = false,
}: {
  eyebrow: string;
  title: string;
  description: string;
  children: ReactNode;
  /** Pages that have taken the shared row render it instead of the old strip. */
  withMast?: boolean;
}) {
  const { t } = useLanguage();
  // Each page gets its own accent from its own route, so two pages stop looking
  // like the same page with different words in it.
  const { pathname } = useLocation();
  const accent = pageAccent(pathname);
  return (
    <main className={withMast ? "insight-page ed-shell" : "insight-page"} data-accent={accent}>
      {/* AppRail was mounted twice here, so every page on this shell rendered two
          identical rails stacked at the same coordinates: one visible, two in the
          tab order and the accessibility tree. */}
      {withMast && <><AppMast /><AppRail /></>}
      <div className="insight-page-inner">
        {!withMast && <div className="insight-page-topbar">
          <Link to="/dashboard" className="feature-back">
            <ArrowLeft size={16} /> {t("Back to Dashboard")}
          </Link>
          <LanguageToggle />
        </div>}
        <header className="insight-page-heading">
          <span className="feature-eyebrow">{t(eyebrow)}</span>
          <h1>{t(title)}</h1>
          <p>{t(description)}</p>
        </header>
        {children}
      </div>
    </main>
  );
}

function LoadState({ loading, error }: { loading: boolean; error: string | null }) {
  if (loading) {
    return <div className="insight-state" role="status">Loading your learning data…</div>;
  }
  if (error) {
    return (
      <div className="insight-state insight-state-error" role="alert">
        <p>{error}</p>
        <Link to="/login" className="feature-primary-button">Return to login</Link>
      </div>
    );
  }
  return null;
}

export function ProgressPage() {
  const { t, tn } = useLanguage();
  const { data, loading, error } = useApiData<DashboardPayload>("/api/dashboard");

  return (
    <PageShell withMast
      eyebrow={t("YOUR PROGRESS")}
      title={t("Evidence of what you remember.")}
      description={t("These figures come from your saved recall answers, not demo counters.")}
    >
      <LoadState loading={loading} error={error} />
      <IncompleteNotice data={data} />
      {data && (
        <>
          <section className="insight-stat-grid">
            <article className="insight-stat"><span>{t("Recall accuracy")}</span>{hasEnoughForPercent(data.stats.questionsRecalled) ? (<><strong>{data.stats.recallStrength}%</strong><small>{tn("{n} correct answers", { n: data.stats.correctAnswers })}</small></>) : (<><strong>{data.stats.questionsRecalled}</strong><small>{data.stats.questionsRecalled === 1 ? t("1 answer so far") : tn("{n} answers so far", { n: data.stats.questionsRecalled })}</small></>)}</article>
            <article className="insight-stat"><span>{t("Questions answered")}</span><strong>{data.stats.questionsRecalled}</strong><small>{t("Across all recorded topics")}</small></article>
            <article className="insight-stat"><span>{t("Recall sessions completed")}</span><strong>{data.sessions.completed}</strong><small>{tn("{n} recall sessions started", { n: data.sessions.total })}</small></article>
            <article className="insight-stat"><span>{t("Active weak spots")}</span><strong>{data.stats.weakSpots}</strong><small>{t("Topics to revisit")}</small></article>
            <article className="insight-stat"><span>{t("Current study streak")}</span><strong>{data.stats.dayStreak}</strong><small>{t("Consecutive active days")}</small></article>
          </section>
          <section className="insight-panel">
            <div className="insight-panel-title"><TrendingUp size={19} /><h2>{t("Subject performance")}</h2></div>
            {asArray(data.subjects).length === 0 ? (
              <p className="insight-empty">{t("Your subject report will appear after you answer your first recall question.")}</p>
            ) : data.subjects.map((subject) => (
              <div className="insight-subject" key={subject.subject}>
                <div className="insight-subject-top"><strong>{t(subject.subject)}</strong><span>{hasEnoughForPercent(subject.questionsSolved) ? tn("{a}% accuracy · {n} answered", { a: subject.accuracy, n: subject.questionsSolved }) : subject.questionsSolved === 1 ? t("1 answer so far") : tn("{n} answers so far", { n: subject.questionsSolved })}</span></div>
                {/* No meter either: a bar filled to 0% is a verdict, not information. */}
                {hasEnoughForPercent(subject.questionsSolved) && <div className="insight-meter"><span style={{ width: `${subject.accuracy}%` }} /></div>}
              </div>
            ))}
          </section>
          <p className="insight-note">{t("A day counts when you record recall or exam activity. The calendar follows the learner timezone configured by the platform.")}</p>
        </>
      )}
    </PageShell>
  );
}

export function WeakSpotsPage() {
  const { t, tn } = useLanguage();
  const { data, loading, error } = useApiData<DashboardPayload>("/api/dashboard");

  return (
    <PageShell withMast
      eyebrow={t("MEMORY MAP")}
      title={t("Topics that need another pass.")}
      description={t("Weak spots are based on your recorded accuracy and repeated wrong answers.")}
    >
      <LoadState loading={loading} error={error} />
      <IncompleteNotice data={data} />
      {data && (
        <section className="insight-panel ws-panel">
          <div className="insight-panel-title"><Target size={19} /><h2>{t("Active weak spots")}</h2></div>
          {asArray(data.weakSpots).length === 0 ? (
            <div className="insight-empty">
              <CheckCircle2 size={24} />
              <p>{t("No active weak spots yet. Answer more questions and this list will build from your results.")}</p>
            </div>
          ) : data.weakSpots.map((spot) => {
            const Icon = subjectIcon(spot.subject);
            const tone = accuracyTone(spot.accuracy, Math.max(1, spot.mistakeCount));
            return (
              <article className={`insight-weakspot tone-${tone}`} key={spot.id}>
                <div className="insight-weakspot-top">
                  <div className="insight-weakspot-name">
                    <span className="insight-subject-chip"><Icon size={16} /></span>
                    <div><strong>{t(spot.topic)}</strong><span>{t(spot.subject)}</span></div>
                  </div>
                  <span className="insight-priority">{tn("Priority {n}/100", { n: spot.priority })}</span>
                </div>
                <div className="insight-bar">{spot.accuracy <= 0 ? <em className="insight-bar-zero">{t("no correct answer yet")}</em> : null}<span style={{ width: `${Math.max(0, Math.min(100, spot.accuracy))}%` }} /></div>
                <div className="insight-weakspot-foot"><strong>{spot.accuracy}%</strong><small>{tn("{n} recorded wrong answers", { n: spot.mistakeCount })}</small></div>
              </article>
            );
          })}
          <div className="insight-tone-legend">
            <span><i style={{ background: "#ff6b81" }} />{t("Under 50%")}</span>
            <span><i style={{ background: "#f2b23c" }} />{t("50-74%")}</span>
            <span><i style={{ background: "#31c48d" }} />{t("75%+")}</span>
          </div>
          <p className="insight-caveat">{t("Weak spots come from your recorded accuracy and repeated wrong answers. A topic with only a few answers can look worse than it is, and the figures steady as you answer more.")}</p>
          <Link to="/recall" className="feature-primary-button">{t("Practice recall")} <ArrowRight size={16} /></Link>
        </section>
      )}
    </PageShell>
  );
}


type MistakePicture = {
  totals: { answered: number; correct: number; wrong: number; distinctQuestionsWrong: number; topicsWrong: number; repeatedQuestions: number; unresolved: number };
  byTopic: { subject: string; topic: string; wrong: number; questions: number; share: number; daysSince: number | null }[];
  repeated: { questionId: string; text: string; topic: string; times: number; selectedAnswer: string; correctAnswer: string }[];
  next: { subject: string; topic: string; wrong: number; questions: number; why: string; daysSince?: number | null }[];
};

function MistakesPicturePanel() {
  const { t, tn } = useLanguage();
  const { data, loading, error } = useApiData<MistakePicture>("/api/insights/mistakes");
  const [showAllTopics, setShowAllTopics] = useState(false);
  if (loading) return <div className="insight-panel insight-empty"><p>{t("Reading your attempts…")}</p></div>;
  if (error) return <div className="insight-panel insight-empty"><p>{error}</p></div>;
  if (!data || data.totals.answered === 0) {
    return (
      <div className="insight-panel insight-empty">
        <p>{t("Nothing to draw yet. Answer a recall session and this page shows which topics you get wrong, with the score beside them.")}</p>
      </div>
    );
  }
  return (
    <>
      <section className="insight-panel">
        <div className="insight-panel-title"><Target size={19} /><h2>{t("What you actually get wrong")}</h2></div>
        <div className="insight-stat-grid">
          <article className="insight-stat"><span>{t("Answers recorded")}</span><strong>{data.totals.answered}</strong></article>
          <article className="insight-stat"><span>{t("Wrong")}</span><strong>{data.totals.wrong}</strong></article>
          <article className="insight-stat"><span>{t("Topics with misses")}</span><strong>{data.totals.topicsWrong}</strong></article>
          <article className="insight-stat"><span>{t("Missed more than once")}</span><strong>{data.totals.repeatedQuestions}</strong></article>
        </div>
      </section>

      <section className="insight-panel">
        <div className="insight-panel-title"><RotateCcw size={19} /><h2>{t("Revise these next")}</h2></div>
        <div className="insight-review-list">
          {data.next.map((item) => (
            <article className="insight-weakspot" key={`${item.subject}-${item.topic}`}>
              <div className="insight-weakspot-top">
                <div><strong>{t(item.topic || item.subject)}</strong><span>{t(item.subject)}</span></div>
                <b>{item.wrong}</b>
              </div>
              <small>
                {item.daysSince === null || item.daysSince === undefined
                  ? tn("Wrong answers on {n} questions.", { n: item.questions })
                  : item.daysSince === 0
                    ? tn("Wrong answers on {n} questions, the last one today.", { n: item.questions })
                    : tn("Wrong answers on {n} questions, the last one {d} days ago.", { n: item.questions, d: item.daysSince })}
              </small>
            </article>
          ))}
        </div>
      </section>

      <section className="insight-panel">
        <div className="insight-panel-title"><AlertTriangle size={19} /><h2>{t("Where your misses sit")}</h2></div>
        <div className="insight-review-list">
          {(showAllTopics ? data.byTopic : data.byTopic.slice(0, 5)).map((item) => (
            <div className="insight-subject" key={`${item.subject}-${item.topic}`}>
              <div className="insight-subject-top">
                <strong>{t(item.topic || item.subject)}</strong>
                <span>{tn("{wrong} wrong · {questions} questions · {share}% of your misses", { wrong: item.wrong, questions: item.questions, share: item.share })}</span>
              </div>
              <div className="insight-meter"><span style={{ width: `${Math.max(4, item.share)}%` }} /></div>
            </div>
          ))}
          {data.byTopic.length > 5 ? (
            <button type="button" className="insight-more" onClick={() => setShowAllTopics((value) => !value)}>
              {showAllTopics ? t("Show fewer topics") : tn("Show all {n} topics", { n: data.byTopic.length })}
            </button>
          ) : null}
        </div>
      </section>

      {data.repeated.length > 0 && (
        <section className="insight-panel">
          <div className="insight-panel-title"><Repeat size={19} /><h2>{t("Questions you keep missing")}</h2></div>
          <div className="insight-review-list">
            {data.repeated.map((item) => (
              <article className="insight-weakspot" key={item.questionId}>
                <div className="insight-weakspot-top">
                  <div><strong>{item.text}</strong><span>{[item.topic].filter(Boolean).join(" · ")}</span></div>
                  <b>{item.times}×</b>
                </div>
                {item.selectedAnswer && <small>{t("You answered:")} {item.selectedAnswer}</small>}
                {item.correctAnswer && <small>{t("Correct:")} {item.correctAnswer}</small>}
              </article>
            ))}
          </div>
        </section>
      )}
    </>
  );
}

type LessonCitation = { passageId: string; noteTitle: string; quote: string };

type AiLesson = {
  state: "loading" | "ready" | "error";
  text?: string;
  coverage?: "covered" | "partial" | "not-covered";
  coverageNote?: string;
  citations?: LessonCitation[];
  usedFallback?: boolean;
  message?: string;
};

export function MistakesPage() {
  const [showAllMistakes, setShowAllMistakes] = useState(false);
  const { t, tn } = useLanguage();
  const { date } = useDateFormat();
  const { data, loading, error } = useApiData<DashboardPayload>("/api/dashboard");

  // Dr. Subject lessons are generated on demand from the saved question, so a
  // card only asks the model when the student opens that mistake. The lesson
  // carries the passages it was built from, quoted from her own material.
  const [aiLessons, setAiLessons] = useState<Record<string, AiLesson>>({});

  const explainMistake = (questionId: string) => {
    setAiLessons((current) => ({ ...current, [questionId]: { state: "loading" } }));
    fetch(apiUrl("/api/ai/study/mistake-explanation"), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify({ questionId }),
    })
      .then(async (response) => {
        const payload = await response.json().catch(() => ({}));
        if (!response.ok || typeof payload.text !== "string") {
          throw new Error(apiMessage(payload, t, "The AI tutor could not answer just now."));
        }
        return {
          text: payload.text as string,
          coverage: payload.coverage as AiLesson["coverage"],
          coverageNote: typeof payload.coverageNote === "string" ? payload.coverageNote : "",
          citations: Array.isArray(payload.citations) ? (payload.citations as LessonCitation[]) : [],
          usedFallback: Boolean(payload.usedFallback),
        };
      })
      .then((lesson) => setAiLessons((current) => ({ ...current, [questionId]: { state: "ready", ...lesson } })))
      .catch((cause: unknown) => setAiLessons((current) => ({
        ...current,
        [questionId]: {
          state: "error",
          message: cause instanceof Error ? cause.message : "The AI tutor could not answer just now.",
        },
      })));
  };

  return (
    <PageShell
      withMast
      eyebrow={t("MISTAKE BANK")}
      title={t("Wrong answers worth revisiting.")}
      description={t("Your unresolved mistakes stay visible so you can revisit the underlying concept.")}
    >
      <MistakesPicturePanel />
      <LoadState loading={loading} error={error} />
      <IncompleteNotice data={data} />
      {data && (
        <section className="insight-mistake-list">
          {data.allMistakes.length === 0 ? (
            <div className="insight-panel insight-empty">
              <CheckCircle2 size={24} />
              <p>{t("No unresolved mistakes recorded. Your next recall session will help build this bank.")}</p>
            </div>
          ) : (showAllMistakes ? data.allMistakes : data.allMistakes.slice(0, 5)).map((mistake) => (
            <article className="insight-panel insight-mistake" key={mistake.id}>
              <div className="insight-panel-title"><AlertTriangle size={18} /><span>{mistake.type.replaceAll("_", " ")}</span><small>{date(mistake.createdAt)}</small></div>
              <h2 dir="auto">{mistake.questionText}</h2>
              {mistake.selectedAnswer && <p><strong>{t("Your answer:")}</strong> {mistake.selectedAnswer}</p>}
              {mistake.correctAnswer && <p><strong>{t("Correct answer:")}</strong> {mistake.correctAnswer}</p>}
              {mistake.explanation && (
                <>
                  <p className="insight-explanation">{mistake.explanation}</p>
                  {mistake.explanationSource && (
                    <small className="insight-explanation-source">
                      {mistake.explanationSource === "YOUR_MATERIAL"
                        ? t("From your own lecture.")
                        : mistake.explanationSource === "GENERAL"
                          ? t("General medicine, not from your lecture.")
                          : t("From the question's own note.")}
                    </small>
                  )}
                </>
              )}
              <div className="insight-ai-lesson">
                {mistake.source === "LECTURE_EXAM" ? (
                  // A lecture question is not in the bank, so the bank's lesson
                  // route cannot find it; the paper's own explanation is shown
                  // above instead of a button that would fail.
                  null
                ) : aiLessons[mistake.questionId]?.text ? (
                  <>
                    <span className="answer-ai-label">{t("Dr. Subject explains")}</span>
                    <p>{aiLessons[mistake.questionId].text}</p>
                    {(aiLessons[mistake.questionId].citations?.length ?? 0) > 0 && (
                      <ul className="lesson-citations">
                        {aiLessons[mistake.questionId].citations!.map((citation) => (
                          <li key={citation.passageId}>
                            <span dir="auto">{citation.noteTitle}</span>
                            <q dir="auto">{citation.quote}</q>
                          </li>
                        ))}
                      </ul>
                    )}
                    {aiLessons[mistake.questionId].coverageNote && (
                      <small className="lesson-coverage">{aiLessons[mistake.questionId].coverageNote}</small>
                    )}
                    <small>
                      {aiLessons[mistake.questionId].usedFallback
                        ? t("Your own material does not cover this point. This comes from the question's own course explanation.")
                        : (aiLessons[mistake.questionId].citations?.length ?? 0) > 0
                          ? t("Quoted from your own material.")
                          : t("Explanation of the question above.")}
                    </small>
                  </>
                ) : (
                  <button
                    type="button"
                    className="feature-secondary-button"
                    disabled={aiLessons[mistake.questionId]?.state === "loading"}
                    onClick={() => explainMistake(mistake.questionId)}
                  >
                    {aiLessons[mistake.questionId]?.state === "loading"
                      ? t("Dr. Subject is writing your lesson…")
                      : t("Explain this with Dr. Subject")}
                  </button>
                )}
                {aiLessons[mistake.questionId]?.state === "error" && (
                  <small className="insight-ai-error">{aiLessons[mistake.questionId]?.message}</small>
                )}
              </div>
            </article>
          ))}
          {data.allMistakes.length > 5 ? (
            <button type="button" className="insight-more" onClick={() => setShowAllMistakes((value) => !value)}>
              {showAllMistakes ? t("Show fewer mistakes") : tn("Show all {n} mistakes", { n: data.allMistakes.length })}
            </button>
          ) : null}
        </section>
      )}
    </PageShell>
  );
}

export function DailyDosePage() {
  const { t, tn } = useLanguage();
  const { data, loading, error } = useApiData<{ dose: DailyDose }>("/api/daily-dose");
  const navigate = useNavigate();
  const [starting, setStarting] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  async function startDose() {
    if (!data?.dose || starting) return;
    setStarting(true);
    setActionError(null);
    try {
      const response = await fetch(apiUrl(`/api/daily-dose/${data.dose.id}/start`), {
        method: "POST",
        credentials: "include",
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(apiMessage(payload, t, "Could not start today's dose."));
      navigate(`/recall/session?dailyDoseId=${encodeURIComponent(data.dose.id)}`);
    } catch (cause) {
      setActionError(cause instanceof Error ? cause.message : "Could not start today's dose.");
      setStarting(false);
    }
  }

  return (
    <PageShell withMast
      eyebrow={t("DAILY DOSE")}
      title={t("A focused session for today.")}
      description={t("Your dose is selected from the learning data currently recorded for your account.")}
    >
      <LoadState loading={loading} error={error} />
      <IncompleteNotice data={data} />
      {data?.dose && (
        <section className="insight-panel insight-dose">
          <span className="feature-eyebrow">{t(data.dose.type.replaceAll("_", " "))}</span>
          <h2>{t(data.dose.title)}</h2>
          <p>{data.dose.description ? t(data.dose.description) : t("A short session to keep your recall active.")}</p>
          <div className="insight-dose-meta">
            <span><Target size={16} /> {tn("{n} questions", { n: data.dose.targetCount ?? 5 })}</span>
            {data.dose.subject && <span>{data.dose.subject}</span>}
            {data.dose.topic && <span>{data.dose.topic}</span>}
            <span><Clock3 size={16} /> {t(data.dose.status.replaceAll("_", " "))}</span>
          </div>
          {actionError && <p className="insight-error" role="alert">{actionError}</p>}
          {data.dose.status === "COMPLETED" ? (
            <p className="insight-success"><CheckCircle2 size={18} /> {t("Today's dose is complete. Come back tomorrow for the next one.")}</p>
          ) : (
            <button type="button" className="feature-primary-button" onClick={startDose} disabled={starting}>
              {starting ? t("Preparing session…") : data.dose.status === "IN_PROGRESS" ? t("Continue today's dose") : t("Start today's dose")}
              <ArrowRight size={16} />
            </button>
          )}
        </section>
      )}
    </PageShell>
  );
}

export function RecallTwinPage() {
  const { t, tn } = useLanguage();
  const { data, loading, error } = useApiData<RecallTwin>("/api/recall-twin");
  const aiContext = data ? JSON.stringify({
    overview: data.overview,
    knowledgeStates: data.knowledgeStates,
    strongestAreas: data.strongestAreas,
    priorityAreas: data.weakestAreas,
    riskAreas: data.riskAreas,
    nextActions: data.nextActions,
    unresolvedMistakes: data.unresolvedMistakes,
    methodology: data.methodology,
  }, null, 2) : "";

  return (
    <PageShell withMast
      eyebrow={t("RECALL TWIN")}
      title={t("A clearer picture of your recall.")}
      description={t("Your learning profile combines saved performance with transparent study-priority indicators. Ask AI to turn it into a personal action plan.")}
    >
      <LoadState loading={loading} error={error} />
      <IncompleteNotice data={data} />
      {data && (
        <>
          {asNumber(data.overview?.totalQuestions) === 0 && data.unresolvedMistakes === 0 && data.weakSpotCount === 0 && data.knowledgeStates.mastered + data.knowledgeStates.stable === 0 ? (
            <p className="insight-empty">{t("Nothing recorded yet. Answer a few recall questions and this page fills in: your accuracy, the mistakes worth revisiting, the topics that need work, and what you have already mastered.")}</p>
          ) : (
          <section className="insight-stat-grid">
            <article className="insight-stat"><span>{t("Overall accuracy")}</span><strong>{asNumber(data.overview?.overallAccuracy)}%</strong><small>{tn("{n} answered", { n: asNumber(data.overview?.totalQuestions) })}</small></article>
            <article className="insight-stat"><span>{t("Unresolved mistakes")}</span><strong>{data.unresolvedMistakes}</strong><small>{t("Recorded wrong answers")}</small></article>
            <article className="insight-stat"><span>{t("Active weak spots")}</span><strong>{data.weakSpotCount}</strong><small>{t("Topics prioritized for review")}</small></article>
            <article className="insight-stat"><span>{t("Areas mastered or stable")}</span><strong>{data.knowledgeStates.mastered + data.knowledgeStates.stable}</strong><small>{t("Topics you can now answer reliably")}</small></article>
          </section>
          )}
          <section className="insight-two-column">
            <div className="insight-panel">
              <div className="insight-panel-title"><Brain size={19}/><h2>{t("Strongest areas")}</h2></div>
              {data.strongestAreas.length ? data.strongestAreas.map((area,index)=><div className="insight-compact-row" key={`${area.subject}-${area.topic}-${index}`}><div><strong>{area.topic||area.subject}</strong><span>{area.subject} · {area.knowledgeState.toLowerCase()}</span></div><b>{area.accuracy}%</b></div>) : <p className="insight-empty">{t("Answer more questions to identify stable topics.")}</p>}
            </div>
            <div className="insight-panel">
              <div className="insight-panel-title"><AlertTriangle size={19}/><h2>{t("Priority areas")}</h2></div>
              {data.weakestAreas.length ? data.weakestAreas.map((area,index)=><div className="insight-compact-row" key={`${area.subject}-${area.topic}-${index}`}><div><strong>{area.topic}</strong><span>{tn("{s} · {w} wrong · priority {n}/100", { s: area.subject, w: area.mistakeCount, n: area.priority })}</span></div><b>{area.accuracy}%</b></div>) : <p className="insight-empty">{t("No weak topics detected yet.")}</p>}
            </div>
          </section>
          <section className="insight-panel">
            <div className="insight-panel-title"><Target size={19}/><h2>{t("Recall risk & next best actions")}</h2></div>
            {data.nextActions.length ? <div className="insight-review-list">{data.nextActions.map((item,index)=><article className="insight-review-item" key={`${item.subject}-${item.topic}-${index}`}><div className="insight-review-copy"><span className="feature-eyebrow">{item.subject} · {tn("priority indicator {n}/100", { n: item.riskScore })}</span><h3>{t(item.topic||item.subject)}</h3><p>{item.reason} · {tn("{n} days since last activity", { n: item.daysSinceActivity })}</p><p>{item.action}</p></div></article>)}</div> : <p className="insight-empty">{t("Complete a few recall questions in each subject to build a useful topic history.")}</p>}
            <p className="insight-note">{data.methodology}</p>
          </section>
          <div className="insight-recall-actions">
            <Link to="/ai-tutor" state={{ mode: "recall-plan", context: aiContext }} className="feature-primary-button">{t("Build my AI study plan")} <ArrowRight size={16}/></Link>
            <Link to="/recall" className="feature-secondary-button">{t("Start a recall session")} <ArrowRight size={16}/></Link>
          </div>
        </>
      )}
    </PageShell>
  );
}

export function ProfilePage() {
  const { t } = useLanguage();
  type ProfilePayload = {
    user: User;
    profile: { university: string; faculty: string; year: string; specialization: string };
  };
  const { data, loading, error } = useApiData<ProfilePayload>("/api/auth/profile");
  const navigate = useNavigate();
  const [form, setForm] = useState({ firstName: "", lastName: "", university: "", faculty: "", year: "", specialization: "" });
  const [saving, setSaving] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [message, setMessage] = useState("");
  const [actionError, setActionError] = useState("");
  const [reports, setReports] = useState<Array<{ id: string; subject: string | null; materialTitle: string | null; score: number; total: number; percent: number; band: string; bandLine: string; questionCount: number; takenAt: string }>>([]);
  const [openReport, setOpenReport] = useState<string | null>(null);
  const [reportDetail, setReportDetail] = useState<{ id: string; questions: Array<{ position: number; questionText: string; topic: string | null; answerText: string | null; score: number; maxScore: number; verdict: string | null }> } | null>(null);
  const [reportsError, setReportsError] = useState("");
  const [closingAccount, setClosingAccount] = useState(false);
  const [closePassword, setClosePassword] = useState("");
  const [closeConfirm, setCloseConfirm] = useState("");
  const [closeError, setCloseError] = useState("");

  useEffect(() => {
    if (!data) return;
    setForm({
      firstName: data.user.firstName || "",
      lastName: data.user.lastName || "",
      university: data.profile.university || "",
      faculty: data.profile.faculty || "",
      year: data.profile.year || "",
      specialization: data.profile.specialization || "",
    });
  }, [data]);

  useEffect(() => {
    let cancelled = false;
    fetch(apiUrl("/api/ai/oral-exam/reports"), { credentials: "include" })
      .then(async (response) => {
        const payload = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(apiMessage(payload, t, "Could not load your oral exam reports."));
        if (!cancelled) setReports(Array.isArray(payload.reports) ? payload.reports : []);
      })
      .catch((cause) => { if (!cancelled) setReportsError(cause instanceof Error ? cause.message : t("Could not load your oral exam reports.")); });
    return () => { cancelled = true; };
  }, []);

  async function openViva(id: string) {
    if (openReport === id) { setOpenReport(null); setReportDetail(null); return; }
    setOpenReport(id); setReportDetail(null); setReportsError("");
    try {
      const response = await fetch(apiUrl(`/api/ai/oral-exam/reports/${id}`), { credentials: "include" });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(apiMessage(payload, t, "Could not open that report."));
      setReportDetail({ id, questions: Array.isArray(payload.questions) ? payload.questions : [] });
    } catch (cause) {
      setReportsError(cause instanceof Error ? cause.message : t("Could not open that report."));
    }
  }

  async function saveProfile(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    setSaving(true); setMessage(""); setActionError("");
    try {
      const response = await fetch(apiUrl("/api/auth/profile"), {
        method: "PUT", credentials: "include", headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form),
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(apiMessage(payload, t, "Could not save your profile."));
      setMessage(apiMessage(payload, t, "Profile saved."));
    } catch (cause) {
      setActionError(cause instanceof Error ? cause.message : t("Could not save your profile."));
    } finally { setSaving(false); }
  }

  async function closeAccount(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (closingAccount) return;
    setCloseError("");
    setClosingAccount(true);
    try {
      const response = await fetch(apiUrl("/api/auth/account"), {
        method: "DELETE", credentials: "include", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password: closePassword, confirm: closeConfirm }),
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(apiMessage(payload, t, "Could not close the account."));
      navigate("/", { replace: true });
    } catch (cause) {
      setCloseError(cause instanceof Error ? cause.message : t("Could not close the account."));
    } finally {
      setClosingAccount(false);
    }
  }

  async function signOut() {
    setSigningOut(true); setActionError("");
    try {
      const response = await fetch(apiUrl("/api/auth/logout"), { method: "POST", credentials: "include" });
      if (!response.ok) throw new Error(t("Could not sign out. Please try again."));
      // Signing out has to take the student's own notes and flashcards with it:
      // they live in localStorage and would otherwise stay readable on a shared
      // laptop or a phone passed to a friend.
      try {
        localStorage.removeItem("recalldose.study-tools.notes.v1");
        localStorage.removeItem("recalldose.study-tools.flashcards.v1");
      } catch {}
      navigate("/login", { replace: true });
    } catch (cause) {
      setActionError(cause instanceof Error ? cause.message : t("Could not sign out."));
      setSigningOut(false);
    }
  }

  return (
    <PageShell withMast eyebrow={t("YOUR ACCOUNT")} title={t("Your learning profile.")} description={t("Keep your academic context current so your learning space can be organized around your program.")}>
      <LoadState loading={loading} error={error} />
      <IncompleteNotice data={data} />
      {data?.user && <>
        <form className="insight-panel insight-profile" onSubmit={(event) => void saveProfile(event)}>
          <div className="insight-profile-avatar">{(form.firstName[0] ?? form.lastName[0] ?? "R").toUpperCase()}</div>
          <div><h2>{form.firstName || data.user.firstName} {form.lastName || data.user.lastName}</h2><p>{data.user.email}</p></div>
          <div className="insight-profile-form">
            <label>{t("First name")}<input required maxLength={80} value={form.firstName} onChange={(event) => setForm((current) => ({ ...current, firstName: event.target.value }))}/></label>
            <label>{t("Last name")}<input required maxLength={80} value={form.lastName} onChange={(event) => setForm((current) => ({ ...current, lastName: event.target.value }))}/></label>
            <label>{t("University / institution")}<input maxLength={160} value={form.university} onChange={(event) => setForm((current) => ({ ...current, university: event.target.value }))}/></label>
            <label>{t("Faculty / program")}<input maxLength={160} value={form.faculty} onChange={(event) => setForm((current) => ({ ...current, faculty: event.target.value }))}/></label>
            <label>{t("Academic year")}<input maxLength={160} value={form.year} onChange={(event) => setForm((current) => ({ ...current, year: event.target.value }))}/></label>
            <label>{t(t("Specialization"))}<input maxLength={160} value={form.specialization} onChange={(event) => setForm((current) => ({ ...current, specialization: event.target.value }))}/></label>
          </div>
          <dl><div><dt>{t("Account role")}</dt><dd>{data.user.role}</dd></div><div><dt>{t("Email status")}</dt><dd>{data.user.emailVerified ? t("Verified") : t("Not verified")}</dd></div></dl>
          {message && <p className="insight-success" role="status">{message}</p>}
          {actionError && <p className="insight-error" role="alert">{actionError}</p>}
          <div className="insight-profile-actions"><button type="submit" className="feature-primary-button" disabled={saving}>{saving ? t("Saving…") : t("Save profile")}</button><button type="button" className="feature-secondary-button" onClick={() => void signOut()} disabled={signingOut}><LogOut size={16}/>{signingOut ? t("Signing out…") : t("Sign out")}</button></div>
        </form>
        <p className="insight-note">{t("Your login email is read-only here. Email verification and changing the account email need a separate verified-email workflow.")}</p>
        <TeacherVoicePicker />
        <section className="insight-panel">
          <h2>{t("Your oral exam reports")}</h2>
          {reportsError && <p className="insight-error" role="alert">{reportsError}</p>}
          {reports.length === 0 ? <p className="insight-note">{t("No viva is saved yet. Sit an oral exam and its report will be kept here.")}</p> : <div className="insight-viva-list">
            {reports.map((report) => <article key={report.id} className="insight-viva">
              <button type="button" className="insight-viva-head" onClick={() => void openViva(report.id)}>
                <span className="insight-viva-when">{new Date(report.takenAt).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" })}</span>
                <strong>{report.subject || report.materialTitle || t("Oral exam")}</strong>
                <span className="insight-viva-score"><span dir="ltr" style={{ unicodeBidi: "isolate" }}>{report.score}/{report.total}</span> · {report.percent}%</span>
                <span className={`insight-viva-band is-${report.band}`}>{report.band.replace("-", " ")}</span>
              </button>
              {openReport === report.id && <div className="insight-viva-body">
                <p className="insight-note">{report.bandLine}</p>
                {!reportDetail && <p className="insight-note">{t("Opening the breakdown…")}</p>}
                {reportDetail && reportDetail.id === report.id && <ol className="insight-viva-questions">
                  {reportDetail.questions.map((question) => <li key={`${report.id}-${question.position}`}>
                    <div><strong>{question.position}. {question.questionText}</strong><span dir="ltr" style={{ unicodeBidi: "isolate" }}>{question.score}/{question.maxScore}</span></div>
                    {question.topic && <p className="insight-note">{question.topic}</p>}
                    {question.answerText && <p className="insight-viva-answer">{question.answerText}</p>}
                    {question.verdict && <p className="insight-note">{question.verdict}</p>}
                  </li>)}
                </ol>}
              </div>}
            </article>)}
          </div>}
        </section>
        <form className="insight-panel insight-danger" onSubmit={(event) => void closeAccount(event)}>
          <h2>{t("Close your account")}</h2>
          {data.user.role === "ADMIN" && <p className="insight-note">{t("An admin account cannot be closed from here. Add a second admin first, then close this one from that account.")}</p>}
          {data.user.role !== "ADMIN" && <p className="insight-note">{t("This removes your account and everything inside it: your notes, flashcards, uploaded material, exam attempts, mistakes, review schedule and progress. It cannot be undone, and the same email can be used to start again from nothing.")}</p>}
          {data.user.role !== "ADMIN" && <>
            <div className="insight-profile-form">
              <label>{t(t("Your password"))}<input type="password" autoComplete="current-password" required value={closePassword} onChange={(event) => setClosePassword(event.target.value)}/></label>
              <label>{t(t("Type DELETE to confirm"))}<input required value={closeConfirm} onChange={(event) => setCloseConfirm(event.target.value)} placeholder="DELETE"/></label>
            </div>
            {closeError && <p className="insight-error" role="alert">{closeError}</p>}
            <div className="insight-profile-actions">
              <button type="submit" className="feature-secondary-button insight-danger-button" disabled={closingAccount || closeConfirm.trim() !== "DELETE" || !closePassword}>
                {closingAccount ? t("Closing your account…") : t("Close my account permanently")}
              </button>
            </div>
          </>}
        </form>
      </>}
    </PageShell>
  );
}

export function ExamsPage() {
  const { t, tn } = useLanguage();
  const { date, dateTime } = useDateFormat();
  type Exam = { kind?: string; id: string; title: string; description: string | null; subject: string | null; topic: string | null; faculty?: string | null; year?: string | null; durationMinutes: number | null; questionCount?: number; eligibleQuestionCount?: number };
  type ActiveAttempt = Exam & { attemptId: string; examId: string; startedAt: string; totalQuestions: number };
  type ExamQuestion = { id: string; text: string; type?: string; subject: string | null; topic: string | null; selectedOptionId?: string | null; textAnswer?: string | null; options: Array<{ id: string; text: string }> };
  type Result = { score: number; correctAnswers: number; wrongAnswers: number; skippedAnswers: number; totalQuestions: number; review?: Array<{questionId:string;text:string;subject:string|null;topic:string|null;explanation:string|null;selectedAnswer:string|null;correctAnswer:string|null;isCorrect:boolean;skipped:boolean;sourceTitle:string|null;sourceReference:string|null;reviewed:boolean}> };
  const [exams, setExams] = useState<Exam[]>([]);
  const [showAllExams, setShowAllExams] = useState(false);
  // The exams a student sees are the ones written for their faculty and year,
  // so the page has to know what those are set to.
  const [studentScope, setStudentScope] = useState<{ faculty: string | null; year: string | null }>({ faculty: null, year: null });
  const [examHistory, setExamHistory] = useState<Array<{attemptId:string;title:string;subject:string|null;topic:string|null;score:number|null;pendingMarking?:boolean;writtenPoints?:number|null;writtenMaxPoints?:number|null;correctAnswers:number;wrongAnswers:number;skippedAnswers:number;totalQuestions:number;completedAt:string}>>([]);
  const [examAnalytics, setExamAnalytics] = useState<{totalExams:number;averageScore:number|null;bestScore:number|null;pendingExams?:number;bySubject:Array<{subject:string;exams:number;averageScore:number}>}>({totalExams:0,averageScore:null,bestScore:null,bySubject:[]});
  const [activeAttempts, setActiveAttempts] = useState<ActiveAttempt[]>([]);
  const [activeLoaded, setActiveLoaded] = useState(false);
  const [exam, setExam] = useState<Exam | null>(null);
  const [attemptId, setAttemptId] = useState<string | null>(null);
  const [questions, setQuestions] = useState<ExamQuestion[]>([]);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [currentQuestion, setCurrentQuestion] = useState(0);
  const [written, setWritten] = useState<Record<string, string>>({});
  const [writtenMarks, setWrittenMarks] = useState<Record<string, { state: string; awarded: number | null; maxScore: number; feedback: string; hit?: string[]; missed?: string[] }>>({});
  const [startedAt, setStartedAt] = useState<number | null>(null);
  const [now, setNow] = useState(Date.now());
  const [result, setResult] = useState<Result | null>(null);
  // A written answer is marked separately from the choice questions, so the
  // percentage alone would read as a zero on an exam made only of written answers.
  // Answers stay changeable until the exam is submitted, so the count of blank
  // questions is what the submit button reports.
  const unansweredCount = questions.filter((question) => !answers[question.id]).length;
  const writtenCount = questions.filter((question) => question.type === "SHORT_ANSWER").length;
  const choiceCount = questions.length - writtenCount;
  const markedWritten = Object.values(writtenMarks);
  const writtenAwarded = markedWritten.reduce((sum, mark) => sum + (mark.awarded ?? 0), 0);
  const writtenMax = markedWritten.reduce((sum, mark) => sum + (mark.maxScore ?? 0), 0);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    fetch(apiUrl("/api/exams"), { credentials: "include" }).then(async (response) => {
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(apiMessage(payload, t, "Could not load exams."));
      if (active) {
        setExams(Array.isArray(payload.exams) ? payload.exams : []);
        setStudentScope({ faculty: payload.student?.faculty || null, year: payload.student?.year || null });
      }
    }).catch((cause) => { if (active) setError(cause instanceof Error ? cause.message : "Could not load exams."); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);
  useEffect(() => {
    let active = true;
    fetch(apiUrl("/api/exams/active"), { credentials: "include" })
      .then(async (response) => {
        const payload = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(apiMessage(payload, t, "Could not load active exam attempts."));
        if (active) setActiveAttempts(Array.isArray(payload.attempts) ? payload.attempts : []);
      })
      .catch((cause) => {
        if (active) setError(cause instanceof Error ? cause.message : "Could not load active exam attempts.");
      })
      .finally(() => { if (active) setActiveLoaded(true); });
    return () => { active = false; };
  }, []);
  // Re-run when a result is left, so the analytics and history on the list page
  // show the exam the student just finished instead of the state from page load.
  const [historyRefresh, setHistoryRefresh] = useState(0);
  useEffect(() => {
    let active = true;
    fetch(apiUrl("/api/exams/history"), { credentials: "include" })
      .then(async response => {
        const payload = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(apiMessage(payload, t, "Could not load exam analytics."));
        if (active) {
          setExamHistory(Array.isArray(payload.attempts) ? payload.attempts : []);
          setExamAnalytics(payload.analytics || { totalExams: 0, averageScore: 0, bestScore: 0, bySubject: [] });
        }
      })
      .catch(cause => { if (active) setError(cause instanceof Error ? cause.message : "Could not load exam analytics."); });
    return () => { active = false; };
  }, [historyRefresh]);
  useEffect(() => {
    if (!startedAt || result) return;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [startedAt, result]);

  const remainingSeconds = exam?.durationMinutes && startedAt
    ? Math.max(0, exam.durationMinutes * 60 - Math.floor((now - startedAt) / 1000)) : null;

  async function startExam(item: Exam) {
    setBusy(true); setError(null); setSuccess(null); setResult(null);
    try {
      const response = await fetch(apiUrl(`/api/exams/${item.id}/start`), { method: "POST", credentials: "include" });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(apiMessage(payload, t, "Could not start this exam."));
      setExam({ ...item, title: payload.attempt.title || item.title, durationMinutes: payload.attempt.durationMinutes ?? item.durationMinutes });
      setAttemptId(payload.attempt.id); setQuestions(payload.questions || []); setAnswers({}); setCurrentQuestion(0);
      setStartedAt(new Date(payload.attempt.startedAt).getTime() || Date.now()); setNow(Date.now());
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Could not start this exam."); }
    finally { setBusy(false); }
  }

  async function resumeAttempt(item: ActiveAttempt) {
    setBusy(true); setError(null); setSuccess(null); setResult(null);
    try {
      const response = await fetch(apiUrl(`/api/exams/${item.examId}/${item.attemptId}`), {
        credentials: "include",
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(apiMessage(payload, t, "Could not resume this exam."));
      const restoredQuestions: ExamQuestion[] = Array.isArray(payload.questions) ? payload.questions : [];
      const restoredAnswers = Object.fromEntries(
        restoredQuestions
          .filter((question) => Boolean(question.selectedOptionId))
          .map((question) => [question.id, question.selectedOptionId as string])
      );
      // The active-attempt payload carries the exam id as examId, so the exam
      // object needs its own id filled in or answering a resumed attempt posts
      // to an undefined exam.
      setExam({ ...item, id: item.examId });
      setAttemptId(item.attemptId);
      setQuestions(restoredQuestions);
      setAnswers(restoredAnswers);
      setCurrentQuestion(0);
      const parsedStart = Date.parse(payload.attempt?.startedAt || item.startedAt);
      setStartedAt(Number.isFinite(parsedStart) ? parsedStart : Date.now());
      setNow(Date.now());
      setSuccess("Your previous exam attempt has been restored.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not resume this exam.");
    } finally {
      setBusy(false);
    }
  }

  /**
   * A paper opened from the exam bank asks this page to start it on arrival.
   * The bank therefore has no runner of its own: it hands over to the same
   * start call, the same attempt and the same results as this list.
   */
  const [searchParams] = useSearchParams();
  const autoStarted = useRef<string | null>(null);
  useEffect(() => {
    const wanted = searchParams.get("start");
    if (!wanted || autoStarted.current === wanted || loading || busy || !activeLoaded) return;
    autoStarted.current = wanted;
    const running = activeAttempts.find((item) => item.examId === wanted);
    if (running) { void resumeAttempt(running); return; }
    // A bank paper for another year is not in this student's exam list, but the
    // bank shows it and they chose it, so the server is asked to start it. It
    // answers with the paper's own title, so nothing has to be guessed here.
    const listed = exams.find((item) => item.id === wanted);
    void startExam(listed ?? { id: wanted, title: "", description: null, subject: null, topic: null, durationMinutes: null } as Exam);
  }, [searchParams, loading, busy, activeLoaded, activeAttempts, exams]);

  function jumpToQuestion(index: number) {
    const target = questions[index];
    if (!target) return;
    setCurrentQuestion(index);
    document.getElementById(`exam-q-${target.id}`)?.scrollIntoView({ behavior: "smooth", block: "center" });
  }

  async function chooseAnswer(question: ExamQuestion, optionId: string) {
    if (!exam || !attemptId || busy || result) return;
    setBusy(true); setError(null);
    try {
      const response = await fetch(apiUrl(`/api/exams/${exam.id}/answer`), { method: "POST", credentials: "include", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ attemptId, questionId: question.id, selectedOptionId: optionId }) });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(apiMessage(payload, t, "Could not save this answer."));
      setAnswers((current) => ({ ...current, [question.id]: optionId }));
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Could not save this answer."); }
    finally { setBusy(false); }
  }

  async function saveWritten(question: ExamQuestion, text: string) {
    if (!exam || !attemptId || busy || result) return;
    setBusy(true); setError(null);
    try {
      const response = await fetch(apiUrl(`/api/exams/${exam.id}/${attemptId}/answer-text`), {
        method: "POST", credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ questionId: question.id, textAnswer: text }),
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(apiMessage(payload, t, "Could not save your written answer."));
      setAnswers((current) => {
        const next = { ...current };
        if (text.trim()) next[question.id] = "written"; else delete next[question.id];
        return next;
      });
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Could not save your written answer."); }
    finally { setBusy(false); }
  }

  async function remarkAnswer(questionId: string) {
    if (!exam || !attemptId || busy) return;
    setBusy(true); setError(null);
    try {
      const response = await fetch(apiUrl(`/api/exams/${exam.id}/${attemptId}/grade`), {
        method: "POST", credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ only: [questionId] }),
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(apiMessage(payload, t, "Could not mark this answer again."));
      const item = Array.isArray(payload.graded) ? payload.graded.find((entry: any) => entry.questionId === questionId) : null;
      if (item) setWrittenMarks((current) => ({ ...current, [questionId]: item }));
      else setSuccess("That answer is already marked. Nothing changed.");
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Could not mark this answer again."); }
    finally { setBusy(false); }
  }

  async function finishExam() {
    if (!exam || !attemptId || busy || result) return;
    setBusy(true); setError(null);
    try {
      const response = await fetch(apiUrl(`/api/exams/${exam.id}/${attemptId}/finish`), { method: "POST", credentials: "include" });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(apiMessage(payload, t, "Could not finish the exam."));
      setResult(payload.result);
      const writtenQuestions = questions.filter((question) => question.type === "SHORT_ANSWER");
      if (writtenQuestions.length) {
        setSuccess("Your result is saved. Marking your written answers...");
        const marking = await fetch(apiUrl(`/api/exams/${exam.id}/${attemptId}/grade`), { method: "POST", credentials: "include" });
        const marked = await marking.json().catch(() => ({}));
        if (marking.ok && Array.isArray(marked.graded)) {
          const byQuestion: Record<string, any> = {};
          for (const item of marked.graded) byQuestion[item.questionId] = item;
          setWrittenMarks(byQuestion);
          setSuccess("Your result is saved, including your written answers.");
        } else {
          setSuccess("Your result is saved. Your written answers are kept; you can mark them again from the result below.");
        }
      } else {
        setSuccess("Your result has been saved.");
      }
      setActiveAttempts((current) => current.filter((attempt) => attempt.attemptId !== attemptId));
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Could not finish the exam."); }
    finally { setBusy(false); }
  }

  function leaveExam() { setExam(null); setAttemptId(null); setQuestions([]); setAnswers({}); setCurrentQuestion(0); setStartedAt(null); setResult(null); setError(null); setSuccess(null); setHistoryRefresh((n) => n + 1); }

  return (
    <PageShell withMast eyebrow={t("EXAM SIMULATOR")} title={result ? t("Your exam result.") : exam ? examTitle(exam, t) : t("Practice under exam conditions.")} description={result ? t("Each written answer is marked against the points the question asks for, and you can ask for one to be marked again.") : exam ? t("Choice answers save as you select them; written answers save when you press Save answer. Submit when you are ready.") : t("Timed exams use published exam records and active questions in the database. No demo scores are shown.")}>
      {error && <p className="insight-error" role="alert">{error}</p>}
      {success && <p className="insight-success" role="status">{success}</p>}
      {result ? <section className="insight-panel"><div className="insight-stat-grid">{choiceCount > 0 && <article className="insight-stat"><span>{writtenCount > 0 ? "Choice score" : "Score"}</span><strong>{result.score}%</strong></article>}{writtenCount > 0 && <article className="insight-stat"><span>Written</span><strong>{markedWritten.length ? `${writtenAwarded} / ${writtenMax} points` : "Marking…"}</strong></article>}<article className="insight-stat"><span>Correct</span><strong>{result.correctAnswers}</strong></article><article className="insight-stat"><span>Incorrect</span><strong>{result.wrongAnswers}</strong></article><article className="insight-stat"><span>Skipped</span><strong>{result.skippedAnswers}</strong></article></div><p>{writtenCount > 0 && choiceCount > 0 ? "The percentage covers the choice questions only; your written answers are marked on their points below. " : ""}Review every answer below. Incorrect and skipped questions are also added to your Smart Mistake Bank.</p>
      {result.review && <div className="insight-review-list">{result.review.map((item,index)=><article className="insight-panel" key={item.questionId}>
        <div className="insight-panel-title"><span>{index+1}. {item.topic || item.subject || "Question"}</span>{item.reviewed ? <small>{t("Source reviewed")}</small> : null}</div>
        <h3>{item.text}</h3>
        <p><strong>Your answer:</strong> {item.selectedAnswer || (writtenMarks[item.questionId] ? "Written answer submitted" : "Skipped")}</p>
        {writtenMarks[item.questionId] ? (
          <div className="exam-mark">
            <p><strong>{writtenMarks[item.questionId].state === "graded" ? `Marked: ${writtenMarks[item.questionId].awarded} of ${writtenMarks[item.questionId].maxScore} points` : "Not final yet"}</strong></p>
            {writtenMarks[item.questionId].feedback && <p className="insight-explanation">{writtenMarks[item.questionId].feedback}</p>}
            {writtenMarks[item.questionId].missed && writtenMarks[item.questionId].missed!.length > 0 && (
              <div className="exam-mark-points"><strong>{writtenMarks[item.questionId].state === "graded" ? "Points missed" : "Points a good answer should contain"}</strong><ul>{writtenMarks[item.questionId].missed!.map((point) => <li key={point}>{point}</li>)}</ul></div>
            )}
            <button type="button" className="exam-option" disabled={busy} onClick={() => void remarkAnswer(item.questionId)}>Mark this answer again</button>
          </div>
        ) : (
          <p><strong>Correct answer:</strong> {item.correctAnswer || "Not configured"}</p>
        )}
        {item.explanation && <p className="insight-explanation">{item.explanation}</p>}<p className="insight-note">{item.reviewed && item.sourceReference ? "Source-linked and reviewed by RecallDose." : "Source review details are not available for this question."}{item.sourceTitle ? ` Source: ${item.sourceTitle}.` : ""}{item.sourceReference ? ` Reference: ${item.sourceReference}` : ""}</p>
        <Link to="/ai-tutor" className="feature-secondary-button" state={{mode:"subject-doctor",message:"Teach me this exam mistake step by step, then test me with a similar question.",context:[`Question: ${item.text}`,`My answer: ${item.selectedAnswer || "Skipped"}`,`Correct answer: ${item.correctAnswer || "Not available"}`,`Explanation: ${item.explanation || "No explanation supplied"}`,`Subject: ${item.subject || "Not specified"}`,`Topic: ${item.topic || "Not specified"}`].join("\\n")}}>Review with Dr. Subject <ArrowRight size={16}/></Link>
      </article>)}</div>}
      <button type="button" className="feature-primary-button" onClick={leaveExam}>Back to exam list <ArrowRight size={16} /></button><Link to="/mistakes" className="feature-secondary-button">Review mistake bank</Link></section>
      : exam ? <section className="insight-panel"><div className="insight-dose-meta"><span><Clock3 size={16} /> {remainingSeconds === null ? t("Untimed") : tn("{time} remaining", { time: `${Math.floor(remainingSeconds / 60)}:${String(remainingSeconds % 60).padStart(2,"0")}` })}</span><span><span dir="ltr" style={{ unicodeBidi: "isolate" }}>{Object.keys(answers).length}/{questions.length}</span> {tn("{n} answered", { n: `${Object.keys(answers).length}/${questions.length}` })}</span></div><ExamQuestionNav answered={questions.map((question) => Boolean(answers[question.id]))} current={currentQuestion} onJump={jumpToQuestion} />{remainingSeconds === 0 && <p className="insight-error">{t("Time is up. Submit to calculate your score.")}</p>}{questions.map((question,index) => <article className="insight-weakspot" id={`exam-q-${question.id}`} key={question.id}><div className="insight-weakspot-top"><strong dir="auto">{index + 1}. {question.text}</strong><span>{question.subject || exam.subject || t("Exam")}</span></div>{question.type === "SHORT_ANSWER" ? <div className="exam-written"><textarea aria-label={t("Your written answer")} rows={6} maxLength={4000} value={written[question.id] ?? ""} disabled={busy || result !== null} placeholder={t("Write your answer here. Marking looks for the key points, not the wording.")} onChange={(event) => setWritten((current) => ({ ...current, [question.id]: event.target.value }))} /><div className="exam-written-actions"><small>{(written[question.id] ?? "").length}/4000</small><button type="button" className="exam-option" disabled={busy || result !== null} onClick={() => void saveWritten(question, written[question.id] ?? "")}>{t("Save answer")}</button></div>{answers[question.id] ? <small>{t("Answer saved")}</small> : <small>{t("Not saved yet")}</small>}</div> : <div className="exam-option-list">{question.options.map((option) => <button type="button" key={option.id} dir="auto" className={`exam-option ${answers[question.id] === option.id ? "selected" : ""}`} disabled={busy || result !== null} onClick={() => void chooseAnswer(question,option.id)}>{option.text}</button>)}</div>}{question.type !== "SHORT_ANSWER" && answers[question.id] && <small>{t("Answer saved")}</small>}</article>)}<button type="button" className="feature-primary-button" disabled={busy} onClick={() => void finishExam()}>{busy ? t("Saving…") : unansweredCount ? tn("Submit exam and see result ({n} unanswered)", { n: unansweredCount }) : t("Submit exam and see result")} <ArrowRight size={16} /></button></section>
      : <>
      <section className="insight-panel"><div className="insight-panel-title"><h2>{t("Three kinds of exam")}</h2><p className="insight-note">{t("Each one is marked differently, so they are kept apart rather than mixed into one list.")}</p></div>
        <div className="insight-review-list">
          <article className="insight-weakspot"><div className="insight-weakspot-top"><div><strong>{t("Theoretical")}</strong><span>{t("Multiple choice · timed")}</span></div><span>{t("This page")}</span></div><p>{t("Ten to twenty single-best-answer questions. Answers save as you go, and the result with the reason for each answer appears the moment you submit.")}</p></article>
          <article className="insight-weakspot"><div className="insight-weakspot-top"><div><strong>{t("Oral")}</strong><span>{t("Viva with the AI examiner")}</span></div><span>{t("Marked on what you say")}</span></div><p>{t("You are asked to explain a topic out loud and the examiner marks the points your answer made and the ones it missed.")}</p><Link to="/oral-exam" className="feature-secondary-button">{t("Open the oral exam")} <ArrowRight size={16} /></Link></article>
          <article className="insight-weakspot"><div className="insight-weakspot-top"><div><strong>{t("Practical")}</strong><span>{t("Images and stations")}</span></div><span>{t("Being added")}</span></div><p>{t("A drug box, a specimen, a slide, an ECG or an anatomical drawing, with the question on the image. This is the next exam type going in.")}</p></article>
        </div>
      </section>
      <section className="insight-panel"><div className="insight-panel-title"><Clock3 size={19} /><h2>{t("Available exams")}</h2><p className="insight-note">{t("You can also sit an exam built only from your own uploaded lectures.")} <Link to="/lecture-exams">{t("Open your lecture exams")}</Link>.</p></div>
        {(!studentScope.faculty || !studentScope.year) && <p className="insight-note">{t("Your faculty and year decide which exams appear here.")} <Link to="/profile">{t("Set them in your profile")}</Link> {t("so you only see the exams written for your year.")}</p>}
        {(studentScope.faculty || studentScope.year) && <p className="insight-note">{tn("Showing exams for {scope}. Change them in", { scope: [studentScope.faculty, studentScope.year].filter(Boolean).join(" · ") })} <Link to="/profile">{t("your profile")}</Link>.</p>}
        {exams.length > 3 ? <button type="button" className="insight-more" onClick={() => setShowAllExams((value) => !value)}>{showAllExams ? t("Show fewer exams") : tn("Show all {n} exams", { n: exams.length })}</button> : null}
        {activeAttempts.length > 0 && <div className="insight-active-attempts"><h3>{t("Continue an active attempt")}</h3>{activeAttempts.map((item) => <article className="insight-weakspot" key={item.attemptId}><div className="insight-weakspot-top"><div><strong>{examTitle(item, t)}</strong><span>{[item.subject, item.topic].filter(Boolean).join(" · ") || t("Mixed questions")}</span></div><span>{tn("{n} questions", { n: item.totalQuestions })}</span></div><p>{dateTime(item.startedAt)} · {t("Your saved answers will be restored.")}</p><button type="button" className="feature-primary-button" disabled={busy} onClick={() => void resumeAttempt(item)}>{busy ? t("Restoring…") : t("Resume exam")} <ArrowRight size={16} /></button></article>)}</div>}{loading ? <p className="insight-empty">{t("Loading exams…")}</p> : exams.length === 0 ? <div className="insight-empty"><p>{t("No published exams are available yet. Once reviewed questions and a published exam are added to the database, they will appear here.")}</p><Link to="/recall" className="feature-primary-button">{t("Practice recall")} <ArrowRight size={16} /></Link></div> : (showAllExams ? exams : exams.slice(0, 3)).map((item) => <article className="insight-weakspot" key={item.id}><div className="insight-weakspot-top"><div><strong>{examTitle(item, t)}</strong><span>{[item.subject,item.topic,item.faculty,item.year].filter(Boolean).join(" · ") || t("Mixed questions")}</span></div><span>{item.durationMinutes ? tn("{n} min", { n: item.durationMinutes }) : t("Untimed")}</span></div><p>{examDescription(item, t, tn)}</p><small className="insight-note">{tn("{n} random questions per attempt · selected from {m} matching active, approved questions.", { n: item.questionCount ?? 20, m: item.eligibleQuestionCount ?? "the" })}</small><button type="button" className="feature-primary-button" disabled={busy} onClick={() => void startExam(item)}>{busy ? t("Preparing…") : t("Start exam")} <ArrowRight size={16} /></button></article>)}</section>
      <PastPapers />
      <section className="insight-panel"><div className="insight-panel-title"><TrendingUp size={19}/><h2>{t("Your exam analytics")}</h2></div>
        {examAnalytics.totalExams === 0 && !examAnalytics.pendingExams && examAnalytics.bySubject.length === 0 && examHistory.length === 0 ? <p className="insight-note">{t("No exam completed yet. Your scores, best result and subject breakdown appear here after your first exam.")}</p> : <>
        <div className="insight-stat-grid"><article className="insight-stat"><span>{t("Exams completed")}</span><strong>{examAnalytics.totalExams}</strong></article><article className="insight-stat"><span>{t("Average score")}</span><strong>{examAnalytics.averageScore === null ? t("Not yet") : `${examAnalytics.averageScore}%`}</strong></article><article className="insight-stat"><span>{t("Best score")}</span><strong>{examAnalytics.bestScore === null ? t("Not yet") : `${examAnalytics.bestScore}%`}</strong></article></div>{examAnalytics.pendingExams ? <p className="insight-note">{examAnalytics.pendingExams} completed {examAnalytics.pendingExams === 1 ? "exam is" : "exams are"} still being marked, so {examAnalytics.pendingExams === 1 ? "it is" : "they are"} not in these numbers yet.</p> : null}{examAnalytics.bySubject.length > 0 && <div className="insight-review-list"><h3>{t("Performance by subject")}</h3>{examAnalytics.bySubject.map(item=><div className="insight-subject" key={item.subject}><div className="insight-subject-top"><strong>{t(item.subject)}</strong><span>{item.exams === 1 ? tn("{a}% correct · {n} exam", { a: item.averageScore, n: item.exams }) : tn("{a}% correct · {n} exams", { a: item.averageScore, n: item.exams })}</span></div><div className="insight-meter"><span style={{width:`${item.averageScore}%`}}/></div></div>)}</div>}
        {examHistory.length > 0 && <div className="insight-review-list"><h3>{t("Recent exam history")}</h3>{examHistory.slice(0,8).map(item=><article className="insight-weakspot" key={item.attemptId}><div className="insight-weakspot-top"><div><strong>{examTitle(item, t)}</strong><span>{[item.subject,item.topic].filter(Boolean).join(" · ")}</span></div><b>{item.score === null ? t("Marking pending") : `${item.score}%`}</b></div><small>{tn("{c} correct · {w} wrong · {s} skipped", { c: item.correctAnswers, w: item.wrongAnswers, s: item.skippedAnswers })}{item.writtenMaxPoints ? tn(" · written {a} of {m} points", { a: item.writtenPoints ?? 0, m: item.writtenMaxPoints }) : ""} · {date(item.completedAt)}</small></article>)}</div>}
      </>}</section>
    </>}

    </PageShell>
  );
}


export function ReviewSchedulePage() {
  const { t, tn } = useLanguage();
  const [showAllReview, setShowAllReview] = useState(false);
  type SchedulePayload = {
    generatedAt: string;
    dueCount: number;
    upcomingCount: number;
    examDate?: string | null;
    examTitle?: string | null;
    daysToExam?: number | null;
    pulledForwardCount?: number;
    items: Array<{
      mistakeId: string;
      questionId: string;
      questionText: string;
      subject: string;
      topic: string;
      reviewCount: number;
      intervalDays: number;
      plannedIntervalDays?: number;
      pulledForward?: boolean;
      dueAt: string;
      dueInHours: number;
      status: "DUE" | "UPCOMING";
    }>;
  };

  const { data, loading, error } = useApiData<SchedulePayload>("/api/review-schedule");
  const [reviewingId, setReviewingId] = useState<string | null>(null);
  const [reviewActionError, setReviewActionError] = useState<string | null>(null);

  async function markReviewed(mistakeId: string) {
    setReviewingId(mistakeId);
    setReviewActionError(null);
    try {
      const response = await fetch(apiUrl(`/api/review-schedule/${mistakeId}/reviewed`), {
        method: "POST",
        credentials: "include",
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(apiMessage(payload, t, "Could not record this review."));
      window.location.reload();
    } catch (cause) {
      setReviewActionError(cause instanceof Error ? cause.message : "Could not record this review.");
      setReviewingId(null);
    }
  }

  return (
    <PageShell withMast
      eyebrow={t("SPACED REPETITION")}
      title={t("Review at the right time.")}
      description={t("A transparent schedule based on saved mistakes. Intervals are rule-based, not AI predictions.")}
    >
      <LoadState loading={loading} error={error} />
      <IncompleteNotice data={data} />
      {data && (
        <>
          {data.examDate && (
            <p className="insight-note">
              Your exam{data.examTitle ? ` (${data.examTitle})` : ""} is on {new Date(`${data.examDate}T00:00:00`).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" })}
              {typeof data.daysToExam === "number" ? `, ${data.daysToExam === 0 ? "today" : `in ${data.daysToExam} day${data.daysToExam === 1 ? "" : "s"}`}` : ""}.
              {data.pulledForwardCount ? ` ${data.pulledForwardCount} review${data.pulledForwardCount === 1 ? " is" : "s are"} pulled forward so everything is revisited before that day.` : " Every review already falls before that day."}
            </p>
          )}
          <section className="insight-stat-grid">
            <article className="insight-stat"><span>{t("Due now")}</span><strong>{data.dueCount}</strong><small>{t("Unresolved mistakes ready to revisit")}</small></article>
            <article className="insight-stat"><span>{t("Coming up")}</span><strong>{data.upcomingCount}</strong><small>{t("Scheduled for a later review")}</small></article>
          </section>
          <section className="insight-panel">
            <div className="insight-panel-title"><CalendarClock size={19} /><h2>{t("Your review queue")}</h2></div>
            {reviewActionError && <p className="insight-error" role="alert">{reviewActionError}</p>}
            {asArray(data.items).length === 0 ? (
              <p className="insight-empty">{t("No unresolved mistakes yet. Complete a recall session and your review queue will appear here.")}</p>
            ) : (
              <div className="insight-review-list">
                {(showAllReview ? asArray<any>(data.items) : asArray<any>(data.items).slice(0, 4)).map((item: any) => (
                  <article className="insight-review-item" key={item.mistakeId}>
                    <div className="insight-review-copy">
                      <span className="feature-eyebrow">{t(item.subject)} · {t(item.topic)}</span>
                      <h3 dir="auto">{item.questionText}</h3>
                      <p>{t("Review interval:")} {tn("{n} days", { n: item.intervalDays })}{item.pulledForward && item.plannedIntervalDays ? tn(" (pulled forward from {n} days to fit before your exam)", { n: item.plannedIntervalDays }) : ""} · {t("Previous reviews:")} {item.reviewCount}</p>
                    </div>
                    <div className="insight-review-actions">
                      <span className={item.status === "DUE" ? "insight-review-status is-due" : "insight-review-status"}>
                        {item.status === "DUE" ? t("Due now") : tn("Due in {n}d", { n: Math.max(1, Math.ceil(item.dueInHours / 24)) })}
                      </span>
                      <button type="button" className="feature-secondary-button" onClick={() => void markReviewed(item.mistakeId)} disabled={reviewingId === item.mistakeId}>
                        {reviewingId === item.mistakeId ? t("Saving…") : t("I reviewed this")}
                      </button>
                    </div>
                  </article>
                ))}
              </div>
            )}
            {asArray(data.items).length > 4 ? (
              <button type="button" className="insight-more" onClick={() => setShowAllReview((value) => !value)}>
                {showAllReview ? t("Show fewer") : tn("Show all {n} questions", { n: asArray(data.items).length })}
              </button>
            ) : null}
            <Link to="/recall" className="feature-primary-button">{t("Practice recall")} <ArrowRight size={16} /></Link>
          </section>
        </>
      )}
    </PageShell>
  );
}

