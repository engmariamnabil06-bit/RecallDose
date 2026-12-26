import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { apiUrl } from "../lib/api";
import { useLanguage } from "../lib/i18n";
import { ThemeToggleButton } from "../components/ThemeProvider";
import RdMark from "../components/RdMark";
import {
  Activity, BookMarked, Brain, CalendarDays, ChartNoAxesCombined, ChevronDown, ChevronRight,
  ClipboardList, CloudUpload, CreditCard, FileText, GraduationCap, Home, LayoutDashboard,
  LogOut, Pill, Search, ShieldCheck, Sparkles, X, Zap, ArrowRight, CircleHelp, Microscope, Library, Menu,
} from "lucide-react";
import "./dashboard-refresh.css";
import "./editorial-home.css";
import { subjectIcon, accuracyTone } from "../components/SubjectVisual";
import ExamDate, { type Outlook } from "../components/ExamDate";
import { hasEnoughForPercent } from "../lib/accuracy";
import { asArray, asNumber, asRecord } from "../lib/safe-payload";
import { countWord } from "../lib/plural";
import "../components/subject-visual.css";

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
  ]},
  { label: "YOUR PROGRESS", items: [
    { label: "Recall Twin", to: "/dr-recall", icon: Brain },
    { label: "Mistake Bank", to: "/mistakes", icon: ShieldCheck },
    { label: "Review Schedule", to: "/review-schedule", icon: CalendarDays },
    { label: "Flashcards", to: "/study-tools", icon: BookMarked },
    { label: "Analytics", to: "/progress", icon: ChartNoAxesCombined },
  ]},
];

// The row's drop-down. Their Resources panel lists eight rows with an icon and
// a one-line explanation; ours lists the eight features a student reaches for,
// and the rest stay in the avatar menu.
const featureLinks = [
  { label: "AI Tutor", note: "Ask anything about your material", to: "/ai-tutor", icon: Sparkles },
  { label: "Pharma Memory Lab", note: "Drug names that stay put", to: "/pharma-memory", icon: Pill },
  { label: "Flashcards", note: "Your cards, one at a time", to: "/study-tools", icon: BookMarked },
  { label: "Mistake Bank", note: "Every question you got wrong", to: "/mistakes", icon: ShieldCheck },
  { label: "Recall Twin", note: "What your memory looks like", to: "/dr-recall", icon: Brain },
  { label: "Review Schedule", note: "When each topic comes back", to: "/review-schedule", icon: CalendarDays },
  { label: "Upload & OCR", note: "A lecture becomes study material", to: "/upload-ocr", icon: CloudUpload },
  { label: "Oral exam", note: "Practise out loud", to: "/oral-exam", icon: Microscope },
];

export default function Dashboard() {
  const { t, tn, isArabic } = useLanguage();
  const [searchParams] = useSearchParams();
  const { pathname } = useLocation();
  const [featuresOpen, setFeaturesOpen] = useState(false);
  const sectionClass = (to: string) => (pathname === to || pathname.startsWith(`${to}/`) ? "is-active" : undefined);
  const dirB = searchParams.get("dir") === "b";
  // Design exploration: ?nav=1..4 renders alternate mast treatments for the
  // nav comparison sheet. No effect on the shipped dashboard.
  const weekdayLabel = (day: { date?: string; label?: string }, index: number) => {
    if (index === 0) return t(day.label || "Today");
    const raw = (day.date || "").slice(0, 10);
    const parsed = raw ? new Date(`${raw}T12:00:00`) : null;
    if (parsed && !Number.isNaN(parsed.getTime())) {
      try {
        return new Intl.DateTimeFormat(isArabic ? "ar-EG" : "en-US", { weekday: "short" }).format(parsed);
      } catch { /* fall through to the server's own label */ }
    }
    return t(day.label || "");
  };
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
  const [menuOpen, setMenuOpen] = useState(false);
  const [featuresMenu, setFeaturesMenu] = useState(false);
  const featuresRef = useRef<HTMLDivElement>(null);
  // A drop-down closes on the next click anywhere else and on Escape, so it
  // never sits open over the page while the student reads.
  useEffect(() => {
    if (!featuresMenu) return;
    const onDown = (event: MouseEvent) => {
      if (!featuresRef.current?.contains(event.target as Node)) setFeaturesMenu(false);
    };
    const onKey = (event: KeyboardEvent) => { if (event.key === "Escape") setFeaturesMenu(false); };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => { document.removeEventListener("mousedown", onDown); document.removeEventListener("keydown", onKey); };
  }, [featuresMenu]);
  useEffect(() => {
    if (!menuOpen || typeof window === "undefined" || window.innerWidth > 720) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = previous; };
  }, [menuOpen]);
  // The date card reads the outlook once; the rail reuses the late count from it
  // instead of asking the server a second time.
  const [late, setLate] = useState(0);
  // The late count is read from the review schedule itself - the same list the
  // plan's due count comes from - so the page and the plan cannot disagree about
  // it. Late means a review whose due date passed more than two days ago.
  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const res = await fetch(apiUrl("/api/review-schedule"), { credentials: "include" });
        const data = await res.json().catch(() => ({}));
        if (!active || !res.ok) return;
        const items = Array.isArray(data.items) ? data.items as Array<{ dueAt?: string; status?: string }> : [];
        const cutoff = Date.now() - 2 * 24 * 60 * 60 * 1000;
        setLate(items.filter((item) => item.dueAt && Date.parse(item.dueAt) < cutoff).length);
      } catch { /* the page still works without it */ }
    })();
    return () => { active = false; };
  }, []);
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
        if (!userRes.ok) throw new Error(t("Your session could not be loaded. Please sign in again."));
        const userData = await userRes.json();
        const [weakRes, dashRes, profileRes] = await Promise.all([
          fetch(apiUrl("/api/weakness"), { credentials: "include" }),
          fetch(apiUrl("/api/dashboard"), { credentials: "include" }),
          fetch(apiUrl("/api/auth/profile"), { credentials: "include" }),
        ]);
        const weakData = await weakRes.json().catch(() => ({}));
        const dashData = await dashRes.json();
        const profileData = await profileRes.json().catch(() => ({}));
        if (!dashRes.ok) throw new Error(dashData.message || t("Unable to load dashboard data."));
        if (!active) return;
        setUser(userData.user);
        setDashboard(dashData);
        if (weakRes.ok) setWeakness(weakData as Weakness);
        setProfile({ faculty: profileData?.profile?.faculty ?? "", year: profileData?.profile?.year ?? "" });
      } catch (e) {
        if (active) setError(e instanceof Error ? e.message : t("Unable to load your dashboard."));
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
      if (!response.ok) throw new Error(t("Could not sign out. Please try again."));
      navigate("/login", { replace: true });
    } catch (e) { setError(e instanceof Error ? e.message : t("Could not sign out.")); }
    finally { setSigningOut(false); }
  };

  const filteredSubjects = useMemo(() => (dashboard?.subjects || []).filter((item) => item.subject.toLowerCase().includes(searchText.trim().toLowerCase())), [dashboard, searchText]);

  if (loading) return <div className="rd-loading"><div className="rd-logo">R</div><span>{t("Preparing your recall space…")}</span><div className="rd-loading-line" /></div>;
  // No session here: the row still holds its shape, with the Sign up button in
  // the place the avatar takes once a student is signed in.
  if (!user || !dashboard) return <div className="ed-shell">
    <header className="ed-mast">
      <Link to="/dashboard" className="ed-brand"><span className="ed-mark"><RdMark size={16} className="ed-mark-art" /></span><span className="ed-word">RecallDose</span></Link>
      <div className="ed-mast-right">
        <ThemeToggleButton className="ed-theme-toggle" compact />
        <Link className="ed-signup" to="/register">{t("Sign up")}</Link>
      </div>
    </header>
    <div className="rd-loading"><div className="rd-logo">R</div><h2>{t("We couldn’t load your recall space")}</h2><p>{error || t("Please sign in and try again.")}</p><Link className="rd-primary-btn" to="/login">Back to login <ArrowRight size={16}/></Link></div>
  </div>;

  // A payload without stats used to blank the page; it now reads as zeros and the
  // page still renders, with the one honest line below explaining the numbers.
  const stats = asRecord(dashboard.stats, {
    recallStrength: 0, questionsRecalled: 0, correctAnswers: 0, wrongAnswers: 0,
    weakSpots: 0, dayStreak: 0, flashcards: 0, notes: 0, subjectsTracked: 0, availableQuestions: 0,
  });
  const mistakes = asArray<{ resolved?: boolean }>(dashboard.mistakes);
  const payloadIncomplete = !dashboard.stats || !Array.isArray(dashboard.mistakes);
  // One letter only: two Arabic initials read as a typo, a single letter reads as a monogram.
  const initials = (user.firstName?.[0] || user.lastName?.[0] || "R").toUpperCase();
  const answered = asNumber(stats.correctAnswers) + asNumber(stats.wrongAnswers);
  const accuracy = answered > 0 ? Math.round((asNumber(stats.correctAnswers) / answered) * 100) : 0;
  const dueToday = plan?.days?.[0]?.reviewItems ?? 0;
  const allMistakes = Array.isArray((dashboard as unknown as { allMistakes?: unknown[] }).allMistakes)
    ? ((dashboard as unknown as { allMistakes: Array<{ resolved?: boolean }> }).allMistakes).filter((item) => !item.resolved).length
    : mistakes.filter((item) => !item.resolved).length;
  const openMistakes = allMistakes;
  const weakSpotCount = asNumber(stats.weakSpots);
  // Nothing has happened on this account yet: show the one thing worth doing
  // rather than a row of zeros that reads as a broken page.
  const hasActivity = answered > 0 || openMistakes > 0 || dueToday > 0 || asNumber(stats.dayStreak) > 0;
  const nextUp = weakness?.nextUp?.[0] ?? null;
  const context = [profile.year && profile.year !== t("Year not selected") ? t(profile.year) : "", profile.faculty ? t(profile.faculty) : ""].filter(Boolean).join(" · ");
  const searchMatches = searchText.trim() ? filteredSubjects : [];
  // "The next right thing, with a time on it." Until the app learns the hour a
  // student actually studies, the card names the evening slot.
  const suggestedTime = new Date(2020, 0, 1, 20, 0).toLocaleTimeString(isArabic ? "ar-EG-u-nu-latn" : "en-GB", { hour: "2-digit", minute: "2-digit" });


  // ---- the editorial home reads only what the plan already knows -------------
  const days = Array.isArray(plan?.days) ? plan!.days : [];
  const todayItems = days[0]?.reviewItems ?? 0;
  const tomorrowItems = days[1]?.reviewItems ?? 0;
  const cleanDay = todayItems === 0 && tomorrowItems > 0;
  const nothingAtAll = !days.some((day) => (day.reviewItems ?? 0) > 0 || (day.blocks?.length ?? 0) > 0);
  const headlineCount = cleanDay ? tomorrowItems : todayItems;
  const week = days.slice(0, 7);
  const tallest = Math.max(1, ...week.map((day) => day.reviewItems ?? 0));
  const todayBlocks = days[0]?.blocks ?? [];
  const todayMinutes = days[0]?.minutes ?? 0;
  const locale = isArabic ? "ar-EG-u-nu-latn" : "en-GB";
  const now = new Date();
  const kicker = now.toLocaleDateString(locale, { weekday: "long", day: "numeric", month: "long" })
    + " · " + now.toLocaleTimeString(locale, { hour: "2-digit", minute: "2-digit" });
  const examLabel = plan?.examDate ? new Date(plan.examDate + "T00:00:00Z").toLocaleDateString(locale, { weekday: "short", day: "2-digit", month: "short", timeZone: "UTC" }) : null;
  const weakest = dashboard.weakestSubject;

  return <div className={`ed-shell ${dirB ? "ed-shell--b" : ""}`}>
    <header className="ed-mast">
      <Link to="/dashboard" className="ed-brand"><span className="ed-mark"><RdMark size={16} className="ed-mark-art" /></span><span className="ed-word">RecallDose</span></Link>
      <nav className="ed-nav">
        <Link to="/recall" className={sectionClass("/recall")}>{t("Practice")}</Link>
        <Link to="/exams" className={sectionClass("/exams")}>{t("Exams")}</Link>
        <Link to="/progress" className={sectionClass("/progress")}>{t("Progress")}</Link>
        <div className="ed-nav-more" ref={featuresRef}>
          <button
            type="button"
            className={`ed-nav-more-trigger${featuresMenu ? " is-open" : ""}`}
            aria-haspopup="true"
            aria-expanded={featuresMenu}
            onClick={() => setFeaturesMenu((open) => !open)}
          >{t("All features")}<ChevronDown size={14} /></button>
          {featuresMenu && <div className="ed-features-panel" role="menu">
            {featureLinks.map(({ label, note, to, icon: Icon }) => <Link key={label} to={to} role="menuitem" onClick={() => setFeaturesMenu(false)}>
              <span className="ed-features-tile"><Icon size={16} /></span>
              <span className="ed-features-text"><b>{t(label)}</b><small>{t(note)}</small></span>
            </Link>)}
          </div>}
        </div>
      </nav>
      <div className="ed-mast-right">
        <ThemeToggleButton className="ed-theme-toggle" compact />
        {/* A visitor gets the Sign up button in the same slot the avatar takes
            once they are signed in, so the row never changes shape. */}
        {!user && <Link className="ed-signup" to="/register">{t("Sign up")}</Link>}
        {/* Everything that is not one of the three sections lives behind the
            avatar, on desktop and on phone alike. */}
        <button
          type="button"
          className="ed-avatar"
          aria-haspopup="dialog"
          aria-expanded={menuOpen}
          aria-label={t("Your account and all features")}
          onClick={() => setMenuOpen((open) => !open)}
        >{initials}</button>
        <button
          type="button"
          className="ed-burger"
          aria-expanded={menuOpen}
          aria-label={menuOpen ? t("Close menu") : t("Open menu")}
          onClick={() => setMenuOpen((open) => !open)}
        >{menuOpen ? <X size={20} /> : <Menu size={20} />}</button>
      </div>
    {menuOpen && <>
      <button type="button" className="ed-menu-scrim" aria-label={t("Close menu")} onClick={() => setMenuOpen(false)} />
      <div className="ed-menu" role="dialog" aria-label={t("Menu")}>
        <div className="ed-menu-head">
          <span>{t("Menu")}</span>
          <button type="button" onClick={() => setMenuOpen(false)} aria-label={t("Close menu")}><X size={16} /></button>
        </div>
        <div className="ed-menu-scroll">
        <div className="ed-menu-sections">
          <Link to="/recall" className={sectionClass("/recall")} onClick={() => setMenuOpen(false)}>{t("Practice")}</Link>
          <Link to="/exams" className={sectionClass("/exams")} onClick={() => setMenuOpen(false)}>{t("Exams")}</Link>
          <Link to="/progress" className={sectionClass("/progress")} onClick={() => setMenuOpen(false)}>{t("Progress")}</Link>
        </div>
        <button
          type="button"
          className="ed-menu-accordion"
          aria-expanded={featuresOpen}
          onClick={() => setFeaturesOpen((open) => !open)}
        >
          <span>{t("All features")}</span>
          <ChevronDown size={16} className={featuresOpen ? "is-open" : undefined} />
        </button>
        <div className={`ed-menu-groups${featuresOpen ? " is-open" : ""}`}>
        {[...navGroups, { label: "WORKSPACE", items: [
          { label: "Upload & OCR", to: "/upload-ocr", icon: CloudUpload },
          { label: "Oral exam", to: "/oral-exam", icon: Microscope },
          { label: "Question resources", to: "/question-resources", icon: Library },
          { label: "Plans & Membership", to: "/plans", icon: CreditCard },
        ] }].map((group) => <div className="ed-menu-group" key={group.label}>
          <span className="ed-label">{t(group.label)}</span>
          {group.items.map(({ label, to, icon: Icon }: { label: string; to: string; icon: typeof Home }) => (
            <Link key={label} to={to} onClick={() => setMenuOpen(false)}><Icon size={16} />{t(label)}</Link>
          ))}
        </div>)}
        </div>
        </div>
        <span className="ed-menu-theme">
          <span>{t("Theme")}</span>
          <ThemeToggleButton className="ed-theme-toggle" compact />
        </span>
        <Link className="ed-menu-profile" to="/profile" onClick={() => setMenuOpen(false)}>
          <span className="ed-menu-avatar">{initials}</span>
          <span>{t("Your profile")}</span>
          <ChevronRight size={16} />
        </Link>
      </div>
    </>}
    </header>


    <main className="ed-main">
      <div className="ed-left">
        {error && <div className="ed-inline-error"><CircleHelp size={16} />{error}<button onClick={() => setError(null)} aria-label={t("Dismiss")}><X size={14} /></button></div>}
        <p className="ed-kicker">{kicker}</p>

        {nothingAtAll ? (
          <div className="ed-none">
            <p>{examLabel
              ? tn("Nothing is scheduled yet. The next dated thing on your account is {date}.", { date: examLabel })
              : t("Nothing is scheduled yet. Nothing on your account carries a date.")}</p>
            <p className="ed-none-sub">{t("A lecture you upload becomes the first thing on the schedule.")}</p>
            <div className="ed-actions">
              <Link className="ed-cta" to="/upload-ocr">{t("Upload a lecture")} <ArrowRight size={16} /></Link>
            </div>
          </div>
        ) : <>
          {/* The number belongs to the dose card. The headline carries the
              promise instead of repeating the same fact a second time. */}
          <h1 className="ed-headline">
            {cleanDay ? t("Tomorrow is set.") : t("Today is set.")}
          </h1>
          <p className="ed-reassure">
            {cleanDay
              ? t("Nothing is late. A short review today keeps the week clear.")
              : t("Your plan picks these from what you have studied, in the order that holds longest.")}
          </p>

          <section className="ed-dose">
            <div className="ed-big">
              <span className="ed-num" dir="ltr">{headlineCount}</span>
              <p className="ed-biglabel">{cleanDay ? t("questions due tomorrow") : t("questions due today")}</p>
            </div>

          {!cleanDay && late > 0 && <p className="ed-late">
            <b dir="ltr">{late}</b> {t("of them are more than two days late")}
          </p>}

          <div className="ed-actions">
            <Link className="ed-cta" to="/recall">
              {cleanDay
                ? tn("Start tomorrow's {n}", { n: tomorrowItems })
                : late > 0 ? tn("Review the {n} late first", { n: late }) : tn("Start today's {n}", { n: todayItems })}
              <ArrowRight size={16} />
            </Link>
          </div>
          </section>

          <div className="ed-cards">
          {weakest && <section className="ed-subject ed-card">
            <span className="ed-label">{t("WEAKEST SUBJECT")}</span>
            <div className="ed-subject-row">
              <strong>{t(weakest.subject)}</strong>
              <span dir="ltr">{weakest.accuracy}%</span>
              <span>{tn("{n} answers so far", { n: weakest.questionsSolved })}</span>
            </div>
            <div className="ed-subject-bar"><i style={{ width: `${Math.max(2, Math.min(100, weakest.accuracy))}%` }} /></div>
          </section>}

          {week.length > 0 && <section className="ed-week ed-card">
            <span className="ed-label">{t("THE NEXT SEVEN DAYS")}</span>
            <div className="ed-bars">
              {week.map((day, index) => {
                const count = day.reviewItems ?? 0;
                const lateShare = index === 0 && !cleanDay ? Math.min(count, late) : 0;
                const normalShare = Math.max(0, count - lateShare);
                return <div className={`ed-bar ${index === 0 ? "is-today" : ""}`} key={day.date || index}>
                  <div className={`ed-bar-track ${count === 0 ? "is-empty" : ""}`}>
                    {normalShare > 0 && <div className="ed-bar-fill" style={{ height: `${(normalShare / tallest) * 70}px` }} />}
                    {lateShare > 0 && <div className="ed-bar-late" style={{ height: `${(lateShare / tallest) * 70}px` }} />}
                    {count === 0 && <span className="ed-bar-zero" aria-hidden="true" />}
                  </div>
                  <span className="ed-bar-count" dir="ltr">{count}</span>
                  {/* One label at both widths: the weekday's own name, with
                      Today kept on the first bar. A bare date on the phone was
                      a second way of saying the same thing. */}
                  <span className="ed-bar-day">{weekdayLabel(day, index)}</span>
                </div>;
              })}
            </div>
          </section>}

          <section className="ed-plan ed-card">
            <div className="ed-plan-head">
              <h2>{t("Today's plan")}</h2>
              <Link to="/review-schedule">{t("Open the schedule")}</Link>
            </div>
            {todayBlocks.length === 0
              ? <p className="ed-plan-empty">{t("Nothing on the plan for today.")}</p>
              : <div className="ed-plan-items">
                {todayBlocks.slice(0, 6).map((block, index) => <Link className="ed-plan-item" to="/recall" key={`${block.subject}-${block.topic}-${index}`}>
                  <b>{t(block.subject)}</b>
                  <small>{block.topic}</small>
                  <em>{todayMinutes ? `${Math.round(todayMinutes / Math.max(1, todayBlocks.length))} ${t("min")}` : ""}</em>
                </Link>)}
              </div>}
          </section>
          </div>
        </>}

        <p className="ed-foot">{t("RECALLDOSE · YOUR KNOWLEDGE, CONNECTED")}</p>
      </div>

      <aside className="ed-rail">
        {examLabel && <div className="ed-rail-row">
          <span className="ed-label">{t("EXAM")}</span>
          <strong>{examLabel}</strong>
          {plan?.daysLeft !== null && plan?.daysLeft !== undefined && <span>{tn("{n} days left", { n: plan.daysLeft })}</span>}
        </div>}
        <div className="ed-rail-row">
          <span className="ed-label">{t("ACCURACY")}</span>
          <strong className="ed-rail-num" dir="ltr">{accuracy}%</strong>
          <span>{tn("{n} answers recorded", { n: answered })}</span>
        </div>
        <div className="ed-rail-row">
          <span className="ed-label">{t("MISTAKE BANK")}</span>
          <strong className="ed-rail-num" dir="ltr">{openMistakes}</strong>
          <span>{t("wrong answers waiting")}</span>
        </div>
        {weakSpotCount > 0 && <div className="ed-rail-row">
          <span className="ed-label">{t("WEAK SPOTS")}</span>
          <strong className="ed-rail-num" dir="ltr">{weakSpotCount}</strong>
          <span>{t("topics to revisit")}</span>
        </div>}
        {nextUp && <div className="ed-rail-row">
          <span className="ed-label">{t("NEXT TOPIC")}</span>
          <strong>{nextUp.topic}</strong>
          <span>{t(nextUp.subject)}</span>
        </div>}
      </aside>
    </main>
  </div>;
}
