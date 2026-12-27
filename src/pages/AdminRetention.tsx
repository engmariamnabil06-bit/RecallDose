import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import AppMast from "../components/AppMast";
import AppRail from "../components/AppRail";
import { apiUrl } from "../lib/api";
import { useLanguage } from "../lib/i18n";
import Footer from "../components/Footer";
import "./plans.css";

type Student = {
  id: string;
  name: string;
  email: string;
  signedUpAt: string | null;
  lastActiveAt: string | null;
  questionsAnswered: number;
  lecturesUploaded: number;
  activeDaysLast30: number;
};

const when = (value: string | null) => {
  if (!value) return "never";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "never";
  return date.toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
};

/** Who is still using the site, newest activity first. Owner only. */
export default function AdminRetention() {
  const { t } = useLanguage();
  const [students, setStudents] = useState<Student[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    fetch(apiUrl("/api/admin/retention"), { credentials: "include" })
      .then(async (response) => {
        const body = await response.json().catch(() => ({}));
        if (!active) return;
        if (!response.ok) throw new Error(typeof body.message === "string" ? body.message : "Could not load retention.");
        setStudents(Array.isArray(body.students) ? body.students : []);
      })
      .catch((cause) => { if (active) setError(cause instanceof Error ? cause.message : "Could not load retention."); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  return (
    <main className="plans-page ed-shell">
      <><AppMast /><AppRail /></>
      <section className="plans-hero">
        <div className="retention-back"><Link to="/admin/overview" className="plans-back">Back to overview</Link></div>
        <span className="plans-eyebrow">OWNER VIEW</span>
        <h1>Who is still here.</h1>
        <p>Every registered student, most recently active first. Last active is recorded on any signed-in request, not inferred from study activity.</p>
      </section>
      <section className="plans-grid-wrap">
        {loading && <p className="plans-note">{t("Loading…")}</p>}
        {error && <p className="plans-note" role="alert">{error}</p>}
        {!loading && !error && students.length === 0 && <p className="plans-note">No students have signed up yet.</p>}
        {students.length > 0 && (
          <div className="retention-table">
            <div className="retention-row retention-head">
              <span>Student</span><span>Signed up</span><span>Last active</span><span>Questions</span><span>Lectures</span><span>Active days / 30</span>
            </div>
            {students.map((student) => (
              <div className="retention-row" key={student.id}>
                <span><strong>{student.name}</strong><small>{student.email}</small></span>
                <span className="retention-signed">{when(student.signedUpAt)}</span>
                <span>{when(student.lastActiveAt)}</span>
                <span>{student.questionsAnswered}</span>
                <span>{student.lecturesUploaded}</span>
                <span>{student.activeDaysLast30}</span>
              </div>
            ))}
          </div>
        )}
      </section>
      <Footer />
    </main>
  );
}
