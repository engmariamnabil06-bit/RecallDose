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

  return (
    <main className="plans-page ed-shell">
      <><AppMast /><AppRail /></>
      <section className="plans-hero">
        <span className="plans-eyebrow">OWNER VIEW</span>
        <h1>Who is using <em>RecallDose.</em></h1>
        <p>
          <Link to="/admin/people" className="feature-primary-button" style={{ display: "inline-flex", marginTop: 18, textDecoration: "none" }}>
            See who registered, and who only looked
          </Link>
        </p>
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
