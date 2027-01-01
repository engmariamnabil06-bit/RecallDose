import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import AppMast from "../components/AppMast";
import AppRail from "../components/AppRail";
import Footer from "../components/Footer";
import { apiUrl } from "../lib/api";
import "./admin-people.css";

type Person = {
  id: string;
  name: string;
  email: string;
  role: string;
  isTestAccount: boolean;
  faculty: string | null;
  year: string | null;
  university: string | null;
  signedUpAt: string | null;
  emailVerified: boolean;
  lastActivityAt: string | null;
  lastSignedInAt: string | null;
  counts: {
    exams: number;
    lectureExams: number;
    flashcards: number;
    cardsReviewed: number;
    lectures: number;
    recallSessions: number;
    questionsAnswered: number;
    activeDaysLast30: number;
  };
  didAnything: boolean;
};

type PeoplePayload = {
  generatedAt: string;
  summary: {
    registered: number;
    students: number;
    admins: number;
    joinedLast7Days: number;
    activeLast7Days: number;
    neverDidAnything: number;
    testAccounts: number;
    missingFaculty: number;
    missingYear: number;
  };
  people: Person[];
  notes: string[];
};

type VisitorsPayload = {
  generatedAt: string;
  trackingSince: string | null;
  summary: {
    today: { visitors: number; visits: number };
    last7Days: { visitors: number; visits: number };
    last30Days: { visitors: number; visits: number };
    allTime: { visitors: number; visits: number };
    returning: number;
  };
  landingPages: Array<{ path: string; visits: number }>;
  topPages: Array<{ path: string; pages: number }>;
  daily: Array<{ date: string; visitors: number; visits: number }>;
  recent: Array<{ at: string; path: string }>;
  notes: string[];
};

const DAY = 24 * 60 * 60 * 1000;

function shortDate(value: string | null): string {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
}

function clock(value: string | null): string {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
}

/** "today", "3 days ago", "on 12 Dec 2026" - the shortest honest form. */
function ago(value: string | null): string {
  if (!value) return "never";
  const ms = Date.parse(value);
  if (Number.isNaN(ms)) return "never";
  const days = Math.floor((Date.now() - ms) / DAY);
  if (days <= 0) return "today";
  if (days === 1) return "yesterday";
  if (days < 30) return `${days} days ago`;
  if (days < 365) return `${Math.floor(days / 30)} months ago`;
  return shortDate(value);
}

type Filter = "all" | "done" | "nothing" | "recent" | "new";

const FILTERS: Array<{ key: Filter; label: string }> = [
  { key: "all", label: "Everyone" },
  { key: "done", label: "Did something" },
  { key: "nothing", label: "Never did anything" },
  { key: "recent", label: "Active last 7 days" },
  { key: "new", label: "Joined last 7 days" },
];

function ActivityLine({ person }: { person: Person }) {
  const parts: string[] = [];
  const { counts } = person;
  if (counts.exams) parts.push(`${counts.exams} exam ${counts.exams === 1 ? "sitting" : "sittings"}`);
  if (counts.lectureExams) parts.push(`${counts.lectureExams} lecture exam${counts.lectureExams === 1 ? "" : "s"}`);
  if (counts.flashcards) parts.push(`${counts.flashcards} flashcard${counts.flashcards === 1 ? "" : "s"}`);
  if (counts.lectures) parts.push(`${counts.lectures} lecture${counts.lectures === 1 ? "" : "s"}`);
  if (counts.recallSessions) parts.push(`${counts.recallSessions} recall session${counts.recallSessions === 1 ? "" : "s"}`);
  if (counts.questionsAnswered) parts.push(`${counts.questionsAnswered} questions answered`);
  if (!parts.length) return <p className="people-nothing">No exam, flashcard or lecture yet.</p>;
  return <p className="people-did">{parts.join(" · ")}</p>;
}

export default function AdminPeople() {
  const [tab, setTab] = useState<"people" | "visitors">(() => (
    typeof window !== "undefined" && new URLSearchParams(window.location.search).get("tab") === "visitors"
      ? "visitors"
      : "people"
  ));
  const [people, setPeople] = useState<PeoplePayload | null>(null);
  const [visitors, setVisitors] = useState<VisitorsPayload | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [visitorError, setVisitorError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<Filter>("all");

  useEffect(() => {
    let active = true;
    fetch(apiUrl("/api/admin/people"), { credentials: "include" })
      .then(async (response) => {
        const body = await response.json().catch(() => ({}));
        if (!active) return;
        if (!response.ok) throw new Error(typeof body.message === "string" ? body.message : "Could not load the people list.");
        setPeople(body as PeoplePayload);
      })
      .catch((cause) => { if (active) setError(cause instanceof Error ? cause.message : "Could not load the people list."); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (tab !== "visitors" || visitors) return;
    let active = true;
    fetch(apiUrl("/api/admin/visitors"), { credentials: "include" })
      .then(async (response) => {
        const body = await response.json().catch(() => ({}));
        if (!active) return;
        if (!response.ok) throw new Error(typeof body.message === "string" ? body.message : "Could not load the visitor view.");
        setVisitors(body as VisitorsPayload);
      })
      .catch((cause) => { if (active) setVisitorError(cause instanceof Error ? cause.message : "Could not load the visitor view."); });
    return () => { active = false; };
  }, [tab, visitors]);

  const shown = useMemo(() => {
    if (!people) return [];
    const needle = query.trim().toLowerCase();
    const weekAgo = Date.now() - 7 * DAY;
    return people.people.filter((person) => {
      if (filter === "done" && !person.didAnything) return false;
      if (filter === "nothing" && person.didAnything) return false;
      if (filter === "recent" && !(person.lastActivityAt && Date.parse(person.lastActivityAt) >= weekAgo)) return false;
      if (filter === "new" && !(person.signedUpAt && Date.parse(person.signedUpAt) >= weekAgo)) return false;
      if (!needle) return true;
      return [person.name, person.email, person.faculty, person.year, person.university]
        .filter(Boolean)
        .some((value) => String(value).toLowerCase().includes(needle));
    });
  }, [people, query, filter]);

  const peakVisitors = visitors ? Math.max(1, ...visitors.daily.map((day) => day.visitors)) : 1;
  const peakLanding = visitors ? Math.max(1, ...visitors.landingPages.map((page) => page.visits)) : 1;

  return (
    <main className="plans-page ed-shell people-page">
      <><AppMast /><AppRail /></>
      <section className="plans-hero people-hero">
        <div className="people-back"><Link to="/admin/overview" className="plans-back">Back to overview</Link></div>
        <span className="plans-eyebrow">OWNER VIEW · ONLY YOU SEE THIS</span>
        <h1>Who is here<em>.</em></h1>
        <p>Everyone who registered on RecallDose, and everyone who came without signing up.</p>
      </section>

      <section className="people-tabs-wrap">
        <div className="people-tabs" role="tablist">
          <button type="button" role="tab" aria-selected={tab === "people"} className={tab === "people" ? "active" : ""} onClick={() => setTab("people")}>
            Registered{people ? <small>{people.summary.registered}</small> : null}
          </button>
          <button type="button" role="tab" aria-selected={tab === "visitors"} className={tab === "visitors" ? "active" : ""} onClick={() => setTab("visitors")}>
            Visitors{visitors ? <small>{visitors.summary.last30Days.visitors}</small> : null}
          </button>
        </div>
      </section>

      {tab === "people" && (
        <section className="people-section">
          {loading && <p className="plans-note">Loading…</p>}
          {error && <p className="plans-note" role="alert">{error}</p>}
          {people && (
            <>
              <div className="people-stats">
                <div className="people-stat"><strong>{people.summary.registered}</strong><span>registered</span></div>
                <div className="people-stat"><strong>{people.summary.activeLast7Days}</strong><span>active in 7 days</span></div>
                <div className="people-stat people-stat-warn"><strong>{people.summary.neverDidAnything}</strong><span>never did anything</span></div>
                <div className="people-stat"><strong>{people.summary.joinedLast7Days}</strong><span>joined in 7 days</span></div>
              </div>

              <div className="people-controls">
                <input
                  className="people-search"
                  type="search"
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  placeholder="Search a name, email, faculty or year"
                  aria-label="Search people"
                />
                <div className="people-filters">
                  {FILTERS.map((entry) => (
                    <button
                      key={entry.key}
                      type="button"
                      className={filter === entry.key ? "active" : ""}
                      onClick={() => setFilter(entry.key)}
                    >
                      {entry.label}
                    </button>
                  ))}
                </div>
              </div>

              <p className="people-count">
                {shown.length} of {people.people.length} shown
                {people.summary.testAccounts > 0 ? ` · ${people.summary.testAccounts} of them are test accounts we made` : ""}
              </p>

              <ul className="people-list">
                {shown.map((person) => (
                  <li className="people-card" key={person.id}>
                    <div className="people-card-top">
                      <div>
                        <h2>{person.name}</h2>
                        <p className="people-mail">{person.email}</p>
                      </div>
                      <span className={`people-pill ${person.didAnything ? "people-pill-ok" : "people-pill-idle"}`}>
                        {person.didAnything ? `Last activity ${ago(person.lastActivityAt)}` : "Never did anything"}
                      </span>
                    </div>

                    <div className="people-tags">
                      <span className={person.faculty ? "" : "empty"}>{person.faculty ?? "Faculty not given"}</span>
                      <span className={person.year ? "" : "empty"}>{person.year ?? "Year not given"}</span>
                      {person.university ? <span>{person.university}</span> : null}
                      {person.role === "ADMIN" ? <span className="people-tag-owner">Owner</span> : null}
                      {person.isTestAccount ? <span className="people-tag-test">Test account</span> : null}
                      {person.emailVerified ? null : <span className="people-tag-unverified">Email not verified</span>}
                    </div>

                    <ActivityLine person={person} />

                    <div className="people-meta">
                      <span>Joined {shortDate(person.signedUpAt)}</span>
                      <span>Last sign-in {ago(person.lastSignedInAt)}</span>
                      {person.counts.activeDaysLast30 > 0 ? <span>{person.counts.activeDaysLast30} study days / 30</span> : null}
                    </div>
                  </li>
                ))}
                {!shown.length && <li className="people-empty">Nobody matches that filter.</li>}
              </ul>

              <div className="people-notes">
                {people.notes.map((note) => <p key={note}>{note}</p>)}
              </div>
            </>
          )}
        </section>
      )}

      {tab === "visitors" && (
        <section className="people-section">
          {visitorError && <p className="plans-note" role="alert">{visitorError}</p>}
          {!visitors && !visitorError && <p className="plans-note">Loading…</p>}
          {visitors && (
            <>
              <div className="people-stats">
                <div className="people-stat"><strong>{visitors.summary.today.visitors}</strong><span>visitors today</span></div>
                <div className="people-stat"><strong>{visitors.summary.last7Days.visitors}</strong><span>last 7 days</span></div>
                <div className="people-stat"><strong>{visitors.summary.last30Days.visitors}</strong><span>last 30 days</span></div>
                <div className="people-stat"><strong>{visitors.summary.returning}</strong><span>came back</span></div>
              </div>

              {visitors.trackingSince ? (
                <p className="people-count">Counting since {shortDate(visitors.trackingSince)}. {visitors.summary.allTime.visitors} visitors in total, {visitors.summary.allTime.visits} visits.</p>
              ) : (
                <p className="people-count">Nothing recorded yet. This starts counting the first time someone opens the site without signing in.</p>
              )}

              <div className="people-panel">
                <h2>Last 14 days</h2>
                <div className="people-bars" role="img" aria-label="Visitors per day for the last 14 days">
                  {visitors.daily.map((day) => (
                    <div className="people-bar-col" key={day.date} title={`${day.date}: ${day.visitors} visitors`}>
                      <div className="people-bar" style={{ height: `${Math.max(4, Math.round((day.visitors / peakVisitors) * 100))}%` }} />
                      <span>{day.date.slice(8)}</span>
                    </div>
                  ))}
                </div>
              </div>

              <div className="people-panel">
                <h2>Where they landed</h2>
                {visitors.landingPages.length === 0 && <p className="people-nothing">No visits recorded in the last 30 days.</p>}
                <ul className="people-rank">
                  {visitors.landingPages.map((page) => (
                    <li key={page.path}>
                      <span className="people-rank-path">{page.path}</span>
                      <span className="people-rank-bar"><i style={{ width: `${Math.round((page.visits / peakLanding) * 100)}%` }} /></span>
                      <span className="people-rank-value">{page.visits}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="people-panel">
                <h2>Recent visits</h2>
                {visitors.recent.length === 0 && <p className="people-nothing">Nothing yet.</p>}
                <ul className="people-recent">
                  {visitors.recent.map((hit) => (
                    <li key={`${hit.at}-${hit.path}`}>
                      <span className="people-recent-time">{clock(hit.at)}</span>
                      <span className="people-recent-path">{hit.path}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="people-notes">
                {visitors.notes.map((note) => <p key={note}>{note}</p>)}
              </div>
            </>
          )}
        </section>
      )}

      <Footer />
    </main>
  );
}
