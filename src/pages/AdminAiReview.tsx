import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import AppMast from "../components/AppMast";
import AppRail from "../components/AppRail";
import { apiUrl } from "../lib/api";
import "./admin-ai-review.css";

type Row = {
  at: string;
  student: string;
  mode: string;
  reasons: string[];
  question: string;
  answer: string;
  engine: string | null;
  general: boolean;
};

type Review = { day: string; flagged: Row[]; sample: Row[]; answered: number };

const REASON_LABEL: Record<string, string> = {
  dose: "جرعة / dose",
  direction: "اتجاه تأثير / direction",
  interaction: "تداخل دوائي / interaction",
};

const when = (value: string) => {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
};

const yesterday = () => {
  const date = new Date();
  date.setDate(date.getDate() - 1);
  return date.toISOString().slice(0, 10);
};

/** One answered question, with the answer folded away until it is opened. */
const Turn = ({ row, index }: { row: Row; index: number }) => (
  <li className="arow">
    <div className="arow-head">
      <span className="arow-index">{index + 1}</span>
      <span className="arow-student">{row.student}</span>
      <span className="arow-time">{when(row.at)}</span>
      <span className="arow-mode">{row.mode}</span>
      {row.general && <span className="arow-tag">general</span>}
      {row.reasons.map((reason) => (
        <span key={reason} className="arow-tag arow-tag--flag">
          {REASON_LABEL[reason] ?? reason}
        </span>
      ))}
    </div>
    <p className="arow-question">{row.question}</p>
    <details className="arow-answer">
      <summary>الرد / the answer</summary>
      <p>{row.answer}</p>
      {row.engine && <small>{row.engine}</small>}
    </details>
  </li>
);

const AdminAiReview = () => {
  const [day, setDay] = useState(() => new Date().toISOString().slice(0, 10));
  const [review, setReview] = useState<Review | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    setError("");
    fetch(apiUrl(`/api/admin/ai-review?day=${day}`), { credentials: "include" })
      .then(async (response) => {
        const payload = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(payload.message || "Could not read the review.");
        setReview(payload as Review);
      })
      .catch((cause) => setError(cause instanceof Error ? cause.message : "Could not read the review."))
      .finally(() => setLoading(false));
  }, [day]);

  return (
    <main className="plans-page ed-shell ar-page">
      <><AppMast /><AppRail /></>
      <section className="plans-hero">
        <div className="retention-back"><Link to="/admin/overview" className="plans-back">Back to overview</Link></div>
        <span className="plans-eyebrow">OWNER VIEW · المدرّس الذكي</span>
        <h1>مراجعة ردود المدرّس</h1>
        <p>
          كل سؤال فيه جرعة أو اتجاه تأثير أو تداخل دوائي بيتعلّم هنا، وجنبها عينة عشوائية من ردود اليوم. الأسماء مستعارة.
        </p>
        <div className="ar-controls">
          <label htmlFor="ar-day">اليوم</label>
          <input
            id="ar-day"
            type="date"
            value={day}
            max={new Date().toISOString().slice(0, 10)}
            onChange={(event) => setDay(event.target.value || yesterday())}
          />
        </div>
      </section>
      <section className="plans-grid-wrap">

      {loading && <p className="ar-note">بقرأ…</p>}
      {error && <p className="ar-error">{error}</p>}

      {review && !loading && (
        <>
          <div className="ar-stats">
            <div className="ar-stat">
              <span>ردود اليوم</span>
              <strong>{review.answered}</strong>
            </div>
            <div className="ar-stat">
              <span>معلّمة للمراجعة</span>
              <strong>{review.flagged.length}</strong>
            </div>
            <div className="ar-stat">
              <span>العينة</span>
              <strong>{review.sample.length}</strong>
            </div>
          </div>

          <section className="ar-section">
            <h2>معلّمة للمراجعة ({review.flagged.length})</h2>
            {review.flagged.length === 0 ? (
              <p className="ar-note">مفيش أسئلة معلّمة في اليوم ده.</p>
            ) : (
              <ol className="ar-list">
                {review.flagged.map((row, index) => (
                  <Turn key={`f-${index}`} row={row} index={index} />
                ))}
              </ol>
            )}
          </section>

          <section className="ar-section">
            <h2>عينة عشوائية ({review.sample.length})</h2>
            {review.sample.length === 0 ? (
              <p className="ar-note">مفيش ردود متسجلة في اليوم ده.</p>
            ) : (
              <ol className="ar-list">
                {review.sample.map((row, index) => (
                  <Turn key={`s-${index}`} row={row} index={index} />
                ))}
              </ol>
            )}
          </section>
        </>
      )}
      </section>
    </main>
  );
};

export default AdminAiReview;
