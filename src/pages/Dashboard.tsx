import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { apiUrl } from "../lib/api";
import {
  Activity, BookMarked, Brain, CalendarDays, ChartNoAxesCombined, ChevronDown, ChevronRight,
  ClipboardList, CloudUpload, CreditCard, FileText, GraduationCap, Home, LayoutDashboard,
  LogOut, Pill, Search, ShieldCheck, Sparkles, X, Zap, ArrowRight, CircleHelp,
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

export default function Dashboard() {
  const navigate = useNavigate();
  const [user, setUser] = useState<User | null>(null);
  const [dashboard, setDashboard] = useState<DashboardData | null>(null);
  const [weakness, setWeakness] = useState<Weakness | null>(null);
  const [plan, setPlan] = useState<StudyPlan | null>(null);
  const [profile, setProfile] = useState<{ faculty: string; year: string }>({ faculty: "", year: "" });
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

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        setLoading(true); setError(null);
        const userRes = await fetch(apiUrl("/api/auth/me"), { credentials: "include" });
        if (!userRes.ok) throw new Error("Your session could not be loaded. Please sign in again.");
        const userData = await userRes.json();
        const [weakRes, dashRes, profileRes] = await Promise.all([
          fetch(apiUrl("/api/weakness"), { credentials: "include" }),
          fetch(apiUrl("/api/dashboard"), { credentials: "include" }),
          fetch(apiUrl("/api/auth/profile"), { credentials: "include" }),
        ]);
        const weakData = await weakRes.json().catch(() => ({}));
        const dashData = await dashRes.json();
        const profileData = await profileRes.json().catch(() => ({}));
        if (!dashRes.ok) throw new Error(dashData.message || "Unable to load dashboard data.");
        if (!active) return;
        setUser(userData.user);
        setDashboard(dashData);
        if (weakRes.ok) setWeakness(weakData as Weakness);
        setProfile({ faculty: profileData?.profile?.faculty ?? "", year: profileData?.profile?.year ?? "" });
      } catch (e) {
        if (active) setError(e instanceof Error ? e.message : "Unable to load your dashboard.");
      } finally { if (active) setLoading(false); }
    }
    void load();
    return () => { active = false; };
  }, []);

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const res = await fetch(apiUrl("/api/planner"), { credentials: "include" });
        const data = await res.json().catch(() => ({}));
        if (active && res.ok) setPlan(data as StudyPlan);
      } catch { /* the card still works without the planner */ }
    })();
    return () => { active = false; };
  }, []);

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

  const filteredSubjects = useMemo(() => (dashboard?.subjects || []).filter((item) => item.subject.toLowerCase().includes(searchText.trim().toLowerCase())), [dashboard, searchText]);

  if (loading) return <div className="rd-loading"><div className="rd-logo">R</div><span>Preparing your recall space…</span><div className="rd-loading-line" /></div>;
  if (!user || !dashboard) return <div className="rd-loading"><div className="rd-logo">R</div><h2>We couldn’t load your recall space</h2><p>{error || "Please sign in and try again."}</p><Link className="rd-primary-btn" to="/login">Back to login <ArrowRight size={16}/></Link></div>;

  const stats = dashboard.stats;
  // One letter only: two Arabic initials read as a typo, a single letter reads as a monogram.
  const initials = (user.firstName?.[0] || user.lastName?.[0] || "R").toUpperCase();
  const answered = stats.correctAnswers + stats.wrongAnswers;
  const accuracy = answered > 0 ? Math.round((stats.correctAnswers / answered) * 100) : 0;
  const dueToday = plan?.days?.[0]?.reviewItems ?? 0;
  const openMistakes = stats.weakSpots || dashboard.mistakes.filter((item) => !item.resolved).length;
  const nextUp = weakness?.nextUp?.[0] ?? null;
  const context = [profile.year && profile.year !== "Year not selected" ? profile.year : "", profile.faculty].filter(Boolean).join(" · ");
  const searchMatches = searchText.trim() ? filteredSubjects : [];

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
      <div className="rd-sidebar-bottom"><Link to="/profile" className="rd-profile-mini"><span className="rd-avatar">{initials}</span><span className="rd-profile-copy"><strong>{user.firstName} {user.lastName}</strong><small>Medical Student</small></span><ChevronDown size={16}/></Link><button className="rd-signout" onClick={signOut} disabled={signingOut}><LogOut size={16}/>{signingOut ? "Signing out…" : "Sign out"}</button></div>
    </aside>
    {mobileNav && <button className="rd-nav-backdrop" aria-label="Close navigation" onClick={() => setMobileNav(false)} />}

    <main className="rd-main">
      <header className="rd-topbar"><button className="rd-menu-button" onClick={() => setMobileNav(true)} aria-label="Open menu"><LayoutDashboard size={20}/></button><div className="rd-search"><Search size={18}/><input ref={searchInputRef} aria-label="Search your subjects" placeholder="Search your subjects…" value={searchText} onChange={(e) => setSearchText(e.target.value)}/></div><Link to="/profile" className="rd-home-avatar" aria-label="Your profile">{initials}</Link></header>

      <div className="rd-home">
        {error && <div className="rd-inline-error"><CircleHelp size={17}/>{error}<button onClick={() => setError(null)} aria-label="Dismiss"><X size={15}/></button></div>}

        <h1 className="rd-home-name">{user.firstName}</h1>
        <p className="rd-home-context">{context || "Set your faculty and year"}{context ? "" : <> · <Link to="/curriculum">choose them here</Link></>}</p>

        {searchText.trim() ? <section className="rd-home-search">
          <h2>Search results</h2>
          {searchMatches.length === 0 ? <p className="rd-home-empty">No tracked subject matches “{searchText.trim()}”.</p> : searchMatches.map((item)=><Link key={item.subject} to="/curriculum" className="rd-home-row"><span><strong>{item.subject}</strong><small>{item.questionsSolved} answered · {item.accuracy}% accuracy</small></span><ChevronRight size={17}/></Link>)}
        </section> : <>
          <section className="rd-next-card">
            <span className="rd-next-kicker">PICK UP WHERE YOU LEFT OFF</span>
            <h2>{nextUp ? `${nextUp.subject}${dueToday > 0 ? ` · ${dueToday} card${dueToday === 1 ? "" : "s"} due today` : ""}` : "Start with one recall session"}</h2>
            <p>{nextUp ? `Next up this week is ${nextUp.topic}. Ten minutes of recall now moves it up the schedule.` : "Answer a few questions and this card will tell you exactly what to do next."}</p>
            <Link className="rd-next-primary" to="/recall">Start today’s recall <ArrowRight size={17}/></Link>
            {nextUp ? <Link className="rd-next-secondary" to="/ai-tutor" state={{ mode: "tutor", message: `Explain ${nextUp.topic} in ${nextUp.subject} and test me on it.`, context: `Subject: ${nextUp.subject}\nTopic: ${nextUp.topic}\nCourse level: ${profile.year || "medical student"}.` }}>Ask the tutor about {nextUp.topic}</Link> : <Link className="rd-next-secondary" to="/upload-ocr">Upload a lecture instead</Link>}
          </section>

          <section className="rd-home-strip" aria-label="Your numbers">
            <div><strong>{accuracy}%</strong><span>ACCURACY</span></div>
            <div><strong>{dueToday}</strong><span>DUE TODAY</span></div>
            <div><strong>{stats.dayStreak}</strong><span>DAY STREAK</span></div>
          </section>

          <section className="rd-home-keep">
            <div className="rd-home-keep-head"><h2>Keep going</h2><Link to="/ai-tutor">All tools <ChevronRight size={15}/></Link></div>
            <Link className="rd-home-row" to="/mistakes"><span><strong>Mistake bank</strong><small>{openMistakes > 0 ? `${openMistakes} wrong answer${openMistakes === 1 ? "" : "s"} waiting` : "Nothing waiting, your mistakes are cleared"}</small></span><ChevronRight size={17}/></Link>
            <Link className="rd-home-row" to="/upload-ocr"><span><strong>Upload a lecture</strong><small>PDF, photo or text</small></span><ChevronRight size={17}/></Link>
          </section>
        </>}

        <p className="rd-home-foot">Everything else is in the menu: exams, progress, review schedule, plans.</p>
        <div className="rd-footer-line"><span>RECALLDOSE · Your knowledge, connected.</span><span><CircleHelp size={13}/> Educational support, not a substitute for clinical guidance.</span></div>
      </div>
    </main>
  </div>;
}
