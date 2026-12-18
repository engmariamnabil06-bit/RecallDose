import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { apiUrl } from "../lib/api";
import {
  Activity, Atom, Bell, BookOpen, Brain, CalendarDays, CheckCircle2,
  ChevronDown, ClipboardList, CloudUpload, Dna, FlaskConical, GraduationCap,
  HeartPulse, Home, LayoutDashboard, LogOut, Microscope, Pill,
  Search, Settings, Sparkles, Stethoscope, Target, TrendingUp, UserRound,
  Users, X, Zap, BookMarked, ChartNoAxesCombined, CircleHelp, Clock3,
  MessageSquareText, ArrowRight, Trophy, FileText, ShieldCheck, CreditCard,
} from "lucide-react";
import "./dashboard-refresh.css";

type User = { id: string; email: string; firstName: string; lastName: string; role: string; emailVerified: boolean };
type Weakness = {
  totals: { answered: number; wrong: number; accuracy: number | null; openMistakes: number; topicsSeen: number };
  nextUp: Array<{ subject: string; topic: string; why: string; score: number }>;
  summary: string[];
  gaps: string[];
};
type StudyPlan = {
  examDate: string | null;
  daysLeft: number | null;
  days: Array<{ date: string; label: string; reviewItems: number; blocks: Array<{ subject: string; topic: string; why: string }>; minutes: number }>;
  notes: string[];
  gaps: string[];
};
type DashboardData = {
  stats: { recallStrength: number; questionsRecalled: number; correctAnswers: number; wrongAnswers: number; weakSpots: number; dayStreak: number; flashcards: number; notes: number; subjectsTracked: number; availableQuestions: number };
  mistakes: Array<{ id: string; questionId: string; type: string; selectedAnswer: string | null; correctAnswer: string | null; reviewCount: number; resolved: boolean; createdAt: string }>;
  subjects: Array<{ subject: string; questionsSolved: number; correctAnswers: number; wrongAnswers: number; accuracy: number }>;
  weakestSubject: { subject: string; questionsSolved: number; correctAnswers: number; wrongAnswers: number; accuracy: number } | null;
  sessions: { total: number; completed: number; completedToday: number };
};

const navGroups = [
  { label: "LEARN", items: [
    { label: "Home", to: "/dashboard", icon: Home },
    { label: "AI Tutor", to: "/ai-tutor", icon: Sparkles, tag: "NEW" },
    { label: "Exams", to: "/exams", icon: ClipboardList },
    { label: "Subjects & Curriculum", to: "/curriculum", icon: GraduationCap },
    { label: "Pharma Memory Lab", to: "/pharma-memory", icon: Pill },
    { label: "Anatomy Lab", to: "/curriculum", icon: Activity },
  ]},
  { label: "YOUR PROGRESS", items: [
    { label: "Recall Twin", to: "/dr-recall", icon: Brain },
    { label: "Mistake Bank", to: "/mistakes", icon: ShieldCheck },
    { label: "Review Schedule", to: "/review-schedule", icon: CalendarDays },
    { label: "Flashcards", to: "/study-tools", icon: BookMarked },
    { label: "Analytics", to: "/progress", icon: ChartNoAxesCombined },
  ]},
];

const motivationalLines = [
  "You’re not behind. You’re building.",
  "One day, your patients will thank you.",
  "Small steps today. Strong knowledge tomorrow.",
];

function useTypewriterOnce(text: string, speed = 115) {
  const [typed, setTyped] = useState("");
  useEffect(() => {
    // Arabic letters change shape depending on their neighbours, so revealing
    // the string one character at a time shows broken, unjoined letters while
    // it types. Show Arabic at once instead of animating it.
    if (/[\u0600-\u06FF]/.test(text)) {
      setTyped(text);
      return;
    }
    let index = 0;
    const timer = window.setInterval(() => {
      index += 1;
      setTyped(text.slice(0, index));
      if (index >= text.length) window.clearInterval(timer);
    }, speed);
    return () => window.clearInterval(timer);
  }, [text, speed]);
  return typed;
}

export default function Dashboard() {
  const navigate = useNavigate();
  const [user, setUser] = useState<User | null>(null);
  const [dashboard, setDashboard] = useState<DashboardData | null>(null);
  const [weakness, setWeakness] = useState<Weakness | null>(null);
  const [weaknessLocked, setWeaknessLocked] = useState<string | null>(null);
  const [plan, setPlan] = useState<StudyPlan | null>(null);
  const [planLocked, setPlanLocked] = useState<string | null>(null);
  const [examDate, setExamDate] = useState<string>("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [signingOut, setSigningOut] = useState(false);
  const [mobileNav, setMobileNav] = useState(false);
  const [searchText, setSearchText] = useState("");
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  // The search field advertises Cmd/Ctrl+K, so make that shortcut real.
  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        searchInputRef.current?.focus();
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const greetingName = user?.firstName || "Future Doctor";
  const typedGreeting = useTypewriterOnce(`hey ${greetingName}`, 125);
  const typedMotivation = useTypewriterOnce(motivationalLines[0], 48);

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        setLoading(true); setError(null);
        const userRes = await fetch(apiUrl("/api/auth/me"), { credentials: "include" });
        if (!userRes.ok) throw new Error("Your session could not be loaded. Please sign in again.");
        const userData = await userRes.json();
        const weakRes = await fetch(apiUrl("/api/weakness"), { credentials: "include" });
        const weakData = await weakRes.json().catch(() => ({}));
        if (active) {
          if (weakRes.ok) setWeakness(weakData as Weakness);
          else setWeaknessLocked(typeof weakData.message === "string" ? weakData.message : "The weakness analysis is not part of this plan.");
        }
        const dashRes = await fetch(apiUrl("/api/dashboard"), { credentials: "include" });
        const dashData = await dashRes.json();
        if (!dashRes.ok) throw new Error(dashData.message || "Unable to load dashboard data.");
        if (active) { setUser(userData.user); setDashboard(dashData); }
      } catch (e) {
        if (active) setError(e instanceof Error ? e.message : "Unable to load your dashboard.");
      } finally { if (active) setLoading(false); }
    }
    void load();
    return () => { active = false; };
  }, []);

  useEffect(() => {
    let active = true;
    async function loadPlan() {
      const path = examDate ? `/api/planner?examDate=${encodeURIComponent(examDate)}` : "/api/planner";
      try {
        const res = await fetch(apiUrl(path), { credentials: "include" });
        const data = await res.json().catch(() => ({}));
        if (!active) return;
        if (res.ok) {
          const loaded = data as StudyPlan;
          setPlan(loaded);
          setPlanLocked(null);
          if (loaded.examDate) setExamDate((current) => current || (loaded.examDate as string));
        }
        else setPlanLocked(typeof data.message === "string" ? data.message : "The study planner is not part of this plan.");
      } catch {
        if (active) setPlanLocked("Could not load your study plan right now.");
      }
    }
    void loadPlan();
    return () => { active = false; };
  }, [examDate]);

  const signOut = async () => {
    if (signingOut) return;
    setSigningOut(true);
    try {
      const response = await fetch(apiUrl("/api/auth/logout"), { method: "POST", credentials: "include" });
      if (!response.ok) throw new Error("Could not sign out. Please try again.");
      navigate("/login", { replace: true });
    } catch (e) { setError(e instanceof Error ? e.message : "Could not sign out."); }
    finally { setSigningOut(false); }
  };

  const filteredSubjects = useMemo(() => (dashboard?.subjects || []).filter((item) => item.subject.toLowerCase().includes(searchText.toLowerCase())), [dashboard, searchText]);

  if (loading) return <div className="rd-loading"><div className="rd-logo">R</div><span>Preparing your recall space…</span><div className="rd-loading-line" /></div>;
  if (!user || !dashboard) return <div className="rd-loading"><div className="rd-logo">R</div><h2>We couldn’t load your recall space</h2><p>{error || "Please sign in and try again."}</p><Link className="rd-primary-btn" to="/login">Back to login <ArrowRight size={16}/></Link></div>;

  const stats = dashboard.stats;
  // One letter only: two Arabic initials read as a typo, a single letter reads as a monogram.
  const initials = (user.firstName?.[0] || user.lastName?.[0] || "R").toUpperCase();
  const completedToday = dashboard.sessions?.completedToday || 0;
  const tasks = dashboard.subjects.slice(0, 3).map((item) => ({
    label: item.subject,
    progress: Math.max(0, Math.min(100, item.accuracy)),
    count: `${item.questionsSolved} answered`,
    done: item.accuracy >= 85 && item.questionsSolved >= 5,
  }));

  return <div className="rd-app rd-glow-on">
    <aside className={`rd-sidebar ${mobileNav ? "rd-sidebar-open" : ""}`}>
      <Link to="/dashboard" className="rd-brand"><span className="rd-logo">R</span><span>RECALLDOSE</span></Link>
      <button className="rd-mobile-close" onClick={() => setMobileNav(false)} aria-label="Close menu"><X size={20}/></button>
      <nav className="rd-navigation">
        {navGroups.map((group) => <div className="rd-nav-group" key={group.label}>
          <div className="rd-nav-caption">{group.label}</div>
          {group.items.map(({ label, to, icon: Icon, tag }) => <Link onClick={() => setMobileNav(false)} key={label} to={to} className={`rd-nav-item ${label === "Home" ? "rd-nav-active" : ""}`}><Icon size={18}/><span>{label}</span>{tag && <small>{tag}</small>}</Link>)}
        </div>)}
        <div className="rd-nav-group"><div className="rd-nav-caption">WORKSPACE</div>
          <Link className="rd-nav-item" to="/plans"><CreditCard size={18}/><span>Plans & Membership</span><small>NEW</small></Link>
          <Link className="rd-nav-item" to="/study-tools"><FileText size={18}/><span>Notes & Flashcards</span></Link>
          <Link className="rd-nav-item" to="/upload-ocr"><CloudUpload size={18}/><span>Upload & OCR</span><small>NEW</small></Link>
          {user.role === "ADMIN" && <><Link className="rd-nav-item" to="/admin/questions"><ClipboardList size={18}/><span>Question Bank Admin</span></Link><Link className="rd-nav-item" to="/admin/exams"><ClipboardList size={18}/><span>Exam Builder</span></Link></>}
        </div>
      </nav>
      <div className="rd-pro-card"><span className="rd-pro-icon"><Zap size={19}/></span><strong>Make every session count</strong><p>Build a consistent study rhythm, one recall at a time.</p><Link to="/progress">Explore your progress <ArrowRight size={14}/></Link></div>
      <div className="rd-sidebar-bottom"><Link to="/profile" className="rd-profile-mini"><span className="rd-avatar">{initials}</span><span className="rd-profile-copy"><strong>{user.firstName} {user.lastName}</strong><small>Medical Student</small></span><ChevronDown size={16}/></Link><button className="rd-signout" onClick={signOut} disabled={signingOut}><LogOut size={16}/>{signingOut ? "Signing out…" : "Sign out"}</button></div>
    </aside>
    {mobileNav && <button className="rd-nav-backdrop" aria-label="Close navigation" onClick={() => setMobileNav(false)} />}

    <main className="rd-main">
      <header className="rd-topbar"><button className="rd-menu-button" onClick={() => setMobileNav(true)} aria-label="Open menu"><LayoutDashboard size={20}/></button><div className="rd-search"><Search size={18}/><input ref={searchInputRef} aria-label="Search your subjects" placeholder="Search your subjects…" value={searchText} onChange={(e) => setSearchText(e.target.value)}/><kbd>⌘ K</kbd></div><div className="rd-top-actions"><div className="rd-notification-wrap"><button className="rd-icon-button" onClick={() => setNotificationsOpen((v) => !v)} aria-label="Notifications"><Bell size={19}/><i>{dashboard.mistakes.length}</i></button>{notificationsOpen && <div className="rd-notification-pop"><strong>Study reminders</strong><p>{dashboard.mistakes.length ? `${dashboard.mistakes.length} mistakes are ready to review.` : "Your study space is up to date."}</p><Link to="/review-schedule" onClick={() => setNotificationsOpen(false)}>Open review schedule</Link></div>}</div><Link to="/profile" className="rd-top-user"><span className="rd-avatar">{initials}</span><span><strong>{user.firstName} {user.lastName}</strong><small>Medical Student</small></span><ChevronDown size={15}/></Link></div></header>

      <div className="rd-dashboard-content">
        {error && <div className="rd-inline-error"><CircleHelp size={17}/>{error}<button onClick={() => setError(null)} aria-label="Dismiss"><X size={15}/></button></div>}
        <section className="rd-hero-grid">
          <div className="rd-hero-main"><div className="rd-hero-decor rd-decor-left"><Stethoscope/></div><div className="rd-hero-decor rd-decor-right"><Brain/></div><div className="rd-hero-kicker"><span className="rd-live-dot"/> YOUR NEXT CHAPTER STARTS HERE</div><h1><span>{typedGreeting}</span><i className="rd-heading-cursor" aria-hidden="true" /></h1><div className="rd-typed-line"><span>{typedMotivation}</span><i className="rd-cursor"/></div><p className="rd-hero-description">Every page you read, every question you try,<br className="rd-desktop-break"/> brings you closer to the doctor you dream of becoming.</p><p className="rd-hero-whisper">You’re capable of more than you think.</p><div className="rd-hero-actions"><Link className="rd-primary-btn" to="/recall"><Zap size={17}/> Start studying <ArrowRight size={16}/></Link><Link className="rd-secondary-btn" to="/ai-tutor"><Sparkles size={17}/> Ask your AI Tutor</Link></div></div>
          <aside className="rd-today-card"><div className="rd-card-heading"><div><span className="rd-heading-icon"><CalendarDays size={18}/></span><div><h2>Today’s plan</h2><p>A little progress adds up.</p></div></div><Link to="/daily-dose">Edit</Link></div><div className="rd-task-list">{tasks.length === 0 ? <div className="rd-task-empty"><strong>No plan yet.</strong><p>Answer a few questions, or open today's dose, and the steps you need will show up here.</p><Link to="/daily-dose">Pick something for today <ArrowRight size={14}/></Link></div> : tasks.map((task) => <div className="rd-task" key={task.label}><div className="rd-task-top"><span className={`rd-task-check ${task.done ? "is-done" : ""}`}>{task.done && <CheckCircle2 size={14}/>}</span><span className="rd-task-name">{task.label}</span><small>{task.count}</small></div><div className="rd-progress-track"><span style={{ width: `${task.progress}%` }}/></div></div>)}</div><Link className="rd-plan-btn" to="/daily-dose"><ArrowRight size={17}/> Continue today’s plan</Link><div className="rd-plan-footer"><span><Clock3 size={14}/> 15–20 min</span><span><CheckCircle2 size={14}/> {completedToday} sessions completed</span></div></aside>
        </section>

        <section className="rd-section-block" aria-label="Weakness analysis">
          <div className="rd-section-title"><div><span className="rd-section-eyebrow">WEAKNESS ANALYSIS</span><h2>What to study next</h2></div><Link to="/mistakes">Mistake bank <ArrowRight size={14}/></Link></div>
          {weaknessLocked ? (
            <p className="rd-no-results">{weaknessLocked}</p>
          ) : weakness ? (
            <>
              <div className="rd-weakness-summary">{weakness.summary.map((line) => <p key={line}>{line}</p>)}</div>
              <ol className="rd-nextup">
                {weakness.nextUp.map((item, index) => (
                  <li key={item.subject + item.topic}>
                    <strong>{index + 1}. {item.topic}</strong>
                    <span> {item.subject}, {item.why}</span>
                  </li>
                ))}
                {weakness.nextUp.length === 0 && <li>Nothing is flagged yet. Answer a few questions and this will name the three topics that need work.</li>}
              </ol>
              {weakness.gaps.length > 0 && <p className="rd-weakness-gaps">{weakness.gaps.join(" ")}</p>}
            </>
          ) : null}
        </section>
        <section className="rd-section-block" aria-label="Study plan">
          <div className="rd-section-title"><div><span className="rd-section-eyebrow">STUDY PLANNER</span><h2>Your plan</h2></div>
            <label className="rd-plan-date">Exam date
              <input type="date" value={examDate} onChange={async (event) => {
                const value = event.target.value;
                setExamDate(value);
                // Saved on the server, so the plan is still there after a reload.
                if (value) {
                  await fetch(apiUrl("/api/planner/dates"), {
                    method: "POST",
                    credentials: "include",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ examDate: value }),
                  });
                } else if (plan?.examDate) {
                  await fetch(apiUrl(`/api/planner/dates?examDate=${encodeURIComponent(plan.examDate)}`), {
                    method: "DELETE",
                    credentials: "include",
                  });
                }
              }} />
            </label>
          </div>
          {planLocked ? (
            <p className="rd-no-results">{planLocked}</p>
          ) : plan ? (
            <>
              <div className="rd-plan-days">
                {plan.days.map((day) => (
                  <div className="rd-plan-day" key={day.date}>
                    <strong>{day.label}</strong>
                    <small>{day.date} · about {day.minutes} min{day.reviewItems > 0 ? ` · ${day.reviewItems} review${day.reviewItems === 1 ? "" : "s"} due` : ""}</small>
                    {day.blocks.length > 0 ? (
                      <ul>
                        {day.blocks.map((block) => (
                          <li key={block.subject + block.topic}><b>{block.topic}</b> <span>{block.subject}, {block.why}</span></li>
                        ))}
                      </ul>
                    ) : <p className="rd-plan-empty">Nothing scheduled. Use the day for practice questions.</p>}
                  </div>
                ))}
              </div>
              {plan.notes.map((note) => <p className="rd-weakness-summary" key={note}>{note}</p>)}
              {plan.gaps.length > 0 && <p className="rd-weakness-gaps">{plan.gaps.join(" ")}</p>}
            </>
          ) : null}
        </section>
        <section className="rd-stats-grid" aria-label="Learning statistics">
          <Link to="/pharma-memory" className="rd-stat-card"><span className="rd-stat-icon icon-purple"><Pill/></span><div className="rd-stat-content"><span className="rd-stat-value">{stats.flashcards}</span><span className="rd-stat-label">Saved flashcards</span><p>Cards saved to your personal study workspace.</p></div><ArrowRight className="rd-stat-arrow" size={17}/></Link>
          <Link to="/progress" className="rd-stat-card"><span className="rd-stat-icon icon-blue"><BookOpen/></span><div className="rd-stat-content"><span className="rd-stat-value">{stats.subjectsTracked}</span><span className="rd-stat-label">Subjects tracked</span><p>Subjects with recorded answers and progress.</p></div><ArrowRight className="rd-stat-arrow" size={17}/></Link>
          <Link to="/recall" className="rd-stat-card"><span className="rd-stat-icon icon-pink"><Atom/></span><div className="rd-stat-content"><span className="rd-stat-value">{stats.availableQuestions}</span><span className="rd-stat-label">Available questions</span><p>Active questions currently in your learning bank.</p></div><ArrowRight className="rd-stat-arrow" size={17}/></Link>
        </section>

        <section className="rd-work-grid"><div className="rd-section-block"><div className="rd-section-title"><div><span className="rd-section-eyebrow">PICK UP WHERE YOU LEFT OFF</span><h2>Continue learning</h2></div><Link to="/curriculum">View curriculum <ArrowRight size={14}/></Link></div><div className="rd-continue-grid">{dashboard.subjects.slice(0,4).map((item) => <Link className="rd-continue-card" to="/curriculum" key={item.subject}><div className="rd-continue-copy"><strong>{item.subject}</strong><span>{item.questionsSolved} questions answered</span><div className="rd-progress-track"><span style={{ width: `${Math.max(0,Math.min(100,item.accuracy))}%` }}/></div><small>{item.accuracy}% accuracy</small></div><span className="rd-continue-art blue"><BookOpen/></span></Link>)}{dashboard.subjects.length===0 && <p className="rd-no-results">Your learning topics will appear here after your first saved answer.</p>}</div></div>
          <div className="rd-section-block rd-quick-block"><div className="rd-section-title"><div><span className="rd-section-eyebrow">ONE CLICK AWAY</span><h2>Quick actions</h2></div></div><div className="rd-quick-grid">{[
            { label: "AI Tutor", icon: <MessageSquareText/>, to: "/ai-tutor" }, { label: "Exam Simulator", icon: <ClipboardList/>, to: "/exams" }, { label: "Upload Notes", icon: <CloudUpload/>, to: "/study-tools" }, { label: "Mistake Bank", icon: <Target/>, to: "/mistakes" }, { label: "Review Schedule", icon: <CalendarDays/>, to: "/review-schedule" }, { label: "Flashcards", icon: <BookMarked/>, to: "/study-tools" },
          ].map((item) => <Link to={item.to} className="rd-quick-action" key={item.label}><span>{item.icon}</span>{item.label}<ArrowRight className="rd-quick-arrow" size={14}/></Link>)}</div></div></section>

        <section className="rd-bottom-grid"><div className="rd-section-block"><div className="rd-section-title"><div><span className="rd-section-eyebrow">YOUR LEARNING MAP</span><h2>Explore subjects</h2></div><Link to="/curriculum">View all <ArrowRight size={14}/></Link></div><div className="rd-subject-grid">{filteredSubjects.map((subject) => <Link to="/curriculum" className="rd-subject-card" key={subject.subject}><span className="rd-subject-art blue"><BookOpen/></span><strong>{subject.subject}</strong><small>{subject.questionsSolved} answered · {subject.accuracy}% accuracy</small></Link>)}{filteredSubjects.length === 0 && <p className="rd-no-results">No tracked subjects yet. Start a recall session to build your learning map.</p>}</div></div>
          <div className="rd-section-block rd-progress-panel"><div className="rd-section-title"><div><span className="rd-section-eyebrow">YOUR MOMENTUM</span><h2>Progress snapshot</h2></div><Link to="/progress">Details <ArrowRight size={14}/></Link></div><div className="rd-momentum-score"><div className="rd-ring" style={{ "--score": `${stats.recallStrength}%` } as React.CSSProperties}><div><strong>{stats.recallStrength}%</strong><small>recall strength</small></div></div><div className="rd-momentum-copy"><strong>{stats.dayStreak} day streak <TrendingUp size={16}/></strong><p>Consistency beats cramming. Keep your rhythm going.</p><Link to="/recall">Practice now <ArrowRight size={14}/></Link></div></div><div className="rd-progress-facts"><span><CheckCircle2 size={15}/> {stats.correctAnswers} correct answers</span><span><Target size={15}/> {stats.weakSpots} topics to revisit</span></div></div></section>

        <footer className="rd-quote"><span className="rd-quote-mark">“</span><div><strong>Discipline today, save lives tomorrow.</strong><p>You’re not just studying for exams, you’re preparing to be someone’s hope.</p></div><span className="rd-quote-art"><HeartPulse/></span></footer>
        <div className="rd-footer-line"><span>RECALLDOSE · Your knowledge, connected.</span><span><CircleHelp size={13}/> Educational support, not a substitute for clinical guidance.</span></div>
      </div>
    </main>
  </div>;
}
