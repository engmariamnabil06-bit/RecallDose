import React, { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import AppMast from "../components/AppMast";
import AppRail from "../components/AppRail";
import { apiUrl } from "../lib/api";
import Footer from "../components/Footer";
import "./plans.css";

type Overview = {
  generatedAt: string;
  users: { total: number; students: number; admins: number; newLast7Days: number; verified: number };
  plans: { trial: number; free: number; plus: number; pro: number; lapsed: number };
  materials: { files: number; ready: number; failed: number; sharedWith: number; bytes: number };
  questions: { total: number; active: number; approved: number; pending: number; bySubject: Array<{ subject: string; count: number }> };
  study: { mistakes: number; openMistakes: number; completedSessions: number; examAttempts: number; answersRecorded: number };
  ai: { requestsThisMonth: number; studentsUsingAiThisMonth: number; month: string };
  failovers: {
    today: number;
    last7Days: number;
    lastAt: string | null;
    lastFromEngine: string | null;
    lastToEngine: string | null;
    lastReason: string | null;
  };
  notes: string[];
};

const mb = (bytes: number) => (bytes / (1024 * 1024)).toFixed(1) + " MB";

export default function AdminOverview() {
  const [data, setData] = useState<Overview | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const response = await fetch(apiUrl("/api/admin/overview"), { credentials: "include" });
        const body = await response.json().catch(() => ({}));
        if (!active) return;
        if (!response.ok) throw new Error(typeof body.message === "string" ? body.message : "Could not load the overview.");
        setData(body as Overview);
      } catch (e) {
        if (active) setError(e instanceof Error ? e.message : "Could not load the overview.");
      }
    })();
    return () => { active = false; };
  }, []);

  const [resetEmail, setResetEmail] = useState("");
  const [resetLink, setResetLink] = useState<string | null>(null);
  const [resetNote, setResetNote] = useState<string | null>(null);
  const [resetBusy, setResetBusy] = useState(false);

  /**
   * While the email provider is not configured, the owner builds the same
   * one-time link the email would carry and hands it to the student herself.
   */
  async function buildResetLink(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setResetBusy(true);
    setResetLink(null);
    setResetNote(null);
    try {
      const response = await fetch(apiUrl("/api/admin/password-reset-link"), {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: resetEmail.trim() }),
      });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(typeof body.message === "string" ? body.message : "Could not build a link.");
      if (body.found && typeof body.url === "string") setResetLink(body.url);
      else setResetNote("No active account with that email.");
    } catch (e) {
      setResetNote(e instanceof Error ? e.message : "Could not build a link.");
    } finally {
      setResetBusy(false);
    }
  }

  return (
    <main className="plans-page ed-shell">
      <><AppMast /><AppRail /></>
      <section className="plans-hero">
        <span className="plans-eyebrow">OWNER VIEW</span>
        <h1>Who is using <em>RecallDose.</em></h1>
      </section>
      <section className="plans-grid" aria-label="Password recovery">
        <div className="plan-card">
          <h2>Password reset for a student</h2>
          <p>Builds the same one-time link the recovery email would carry, so a student who forgot their password can still get back in while email is not configured.</p>
          <form onSubmit={buildResetLink}>
            <input
              type="email"
              required
              placeholder="student@example.com"
              value={resetEmail}
              onChange={(event) => setResetEmail(event.target.value)}
              aria-label="Student email"
            />
            <button type="submit" disabled={resetBusy || !resetEmail.trim()}>
              {resetBusy ? "Building…" : "Build reset link"}
            </button>
          </form>
          {resetLink && (
            <p className="rd-no-results">
              Send this to the student. It expires in 30 minutes and works once:{" "}
              <a href={resetLink}>{resetLink}</a>
            </p>
          )}
          {resetNote && <p className="rd-no-results">{resetNote}</p>}
        </div>
      </section>

      {error && <p className="rd-no-results">{error}</p>}
      {data && (
        <section className="plans-grid" aria-label="RecallDose numbers">
          <div className="plan-card">
            <h2>Students</h2>
            <ul>
              <li>{data.users.total} accounts, {data.users.students} students, {data.users.admins} owners</li>
              <li>{data.users.newLast7Days} joined in the last 7 days</li>
              <li>{data.users.verified} verified their email</li>
            </ul>
            <h2>Plans</h2>
            <ul>
              <li>{data.plans.trial} in the trial</li>
              <li>{data.plans.free} on Free, {data.plans.lapsed} lapsed to Free</li>
              <li>{data.plans.plus} on Student Plus, {data.plans.pro} on Pro</li>
            </ul>
          </div>
          <div className="plan-card">
            <h2>Materials</h2>
            <ul>
              <li>{data.materials.files} files, {data.materials.ready} ready, {data.materials.failed} failed</li>
              <li>{mb(data.materials.bytes)} stored, shared with students {data.materials.sharedWith} times</li>
            </ul>
            <h2>Questions</h2>
            <ul>
              <li>{data.questions.total} questions, {data.questions.active} active</li>
              <li>{data.questions.approved} approved, {data.questions.pending} waiting for review</li>
              {data.questions.bySubject.map((row) => <li key={row.subject}>{row.subject}: {row.count}</li>)}
            </ul>
          </div>
          <div className="plan-card">
            <h2>Study</h2>
            <ul>
              <li>{data.study.answersRecorded} answers recorded in exams</li>
              <li>{data.study.completedSessions} completed recall sessions, {data.study.examAttempts} exam attempts</li>
              <li>{data.study.mistakes} mistakes, {data.study.openMistakes} still open</li>
            </ul>
            <h2>AI, {data.ai.month}</h2>
            <ul>
              <li>{data.ai.requestsThisMonth} Free AI requests from {data.ai.studentsUsingAiThisMonth} students</li>
            </ul>
            <h2>Medical engine</h2>
            <ul>
              <li>{data.failovers.today === 0 ? "No failovers today" : `${data.failovers.today} ${data.failovers.today === 1 ? "failover" : "failovers"} today`}, {data.failovers.last7Days} in the last seven days</li>
              {data.failovers.lastAt ? <li>Last one {new Date(data.failovers.lastAt).toLocaleString()}: {data.failovers.lastFromEngine} did not answer, {data.failovers.lastToEngine} did.</li> : <li>No failover has been recorded yet.</li>}
              {data.failovers.lastReason ? <li>Reason recorded: {data.failovers.lastReason}</li> : null}
            </ul>
          </div>
          <div className="plan-card">
            <h2>What these numbers do not cover</h2>
            <ul>{data.notes.map((note) => <li key={note}>{note}</li>)}</ul>
          </div>
        </section>
      )}
      <Footer />
    </main>
  );
}
