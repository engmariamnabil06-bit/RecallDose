import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { apiUrl } from "../lib/api";
import { useLanguage, LanguageToggle } from "../lib/i18n";
import {
  Activity, BookMarked, Brain, CalendarDays, ChartNoAxesCombined, ChevronDown, ChevronRight,
  ClipboardList, CloudUpload, CreditCard, FileText, GraduationCap, Home, LayoutDashboard,
  LogOut, Pill, Search, ShieldCheck, Sparkles, X, Zap, ArrowRight, CircleHelp, Microscope, Library,
} from "lucide-react";
import "./dashboard-refresh.css";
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

export default function Dashboard() {
  const { t, tn, isArabic } = useLanguage();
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
  // The date card reads the outlook once; the rail reuses the late count from it
  // instead of asking the server a second time.
  const [late, setLate] = useState(0);
  const onOutlook = useMemo(() => (outlook: Outlook) => setLate(outlook.late ?? 0), []);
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
  if (!user || !dashboard) return <div className="rd-loading"><div className="rd-logo">R</div><h2>{t("We couldn’t load your recall space")}</h2><p>{error || t("Please sign in and try again.")}</p><Link className="rd-primary-btn" to="/login">Back to login <ArrowRight size={16}/></Link></div>;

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
  const openMistakes = asNumber(stats.weakSpots) || mistakes.filter((item) => !item.resolved).length;
  // Nothing has happened on this account yet: show the one thing worth doing
  // rather than a row of zeros that reads as a broken page.
  const hasActivity = answered > 0 || openMistakes > 0 || dueToday > 0 || asNumber(stats.dayStreak) > 0;
  const nextUp = weakness?.nextUp?.[0] ?? null;
  const context = [profile.year && profile.year !== t("Year not selected") ? t(profile.year) : "", profile.faculty ? t(profile.faculty) : ""].filter(Boolean).join(" · ");
  const searchMatches = searchText.trim() ? filteredSubjects : [];
  // "The next right thing, with a time on it." Until the app learns the hour a
  // student actually studies, the card names the evening slot.
  const suggestedTime = new Date(2020, 0, 1, 20, 0).toLocaleTimeString(isArabic ? "ar-EG-u-nu-latn" : "en-GB", { hour: "2-digit", minute: "2-digit" });

  return <div className="rd-app rd-glow-on">
    <aside className={`rd-sidebar ${mobileNav ? "rd-sidebar-open" : ""}`}>
      <Link to="/dashboard" className="rd-brand"><span className="rd-logo">R</span><span>RECALLDOSE</span></Link>
      <button className="rd-mobile-close" onClick={() => setMobileNav(false)} aria-label={t("Close menu")}><X size={20}/></button>
      <nav className="rd-navigation">
        {navGroups.map((group) => <div className="rd-nav-group" key={group.label}>
          <div className="rd-nav-caption">{t(group.label)}</div>
          {group.items.map(({ label, to, icon: Icon, tag }) => <Link onClick={() => setMobileNav(false)} key={label} to={to} className={`rd-nav-item ${label === "Home" ? "rd-nav-active" : ""}`}><Icon size={18}/><span>{t(label)}</span>{tag && <small>{t(tag)}</small>}</Link>)}
        </div>)}
        <div className="rd-nav-group"><div className="rd-nav-caption">{t("WORKSPACE")}</div>
          <Link className="rd-nav-item" to="/upload-ocr"><CloudUpload size={18}/><span>{t("Upload & OCR")}</span><small>{t("NEW")}</small></Link>
          <Link className="rd-nav-item" to="/oral-exam"><Microscope size={18}/><span>{t("Oral exam")}</span></Link>
          <Link className="rd-nav-item" to="/question-resources"><Library size={18}/><span>{t("Question resources")}</span></Link>
          <Link className="rd-nav-item" to="/plans"><CreditCard size={18}/><span>{t("Plans & Membership")}</span><small>{t("NEW")}</small></Link>
          {user.role === "ADMIN" && <><Link className="rd-nav-item" to="/admin/questions"><ClipboardList size={18}/><span>{t("Question Bank Admin")}</span></Link><Link className="rd-nav-item" to="/admin/exams"><ClipboardList size={18}/><span>{t("Exam Builder")}</span></Link></>}
        </div>
      </nav>
      <div className="rd-sidebar-bottom"><Link to="/profile" className="rd-profile-mini"><span className="rd-avatar">{initials}</span><span className="rd-profile-copy"><strong>{user.firstName} {user.lastName}</strong><small>{t("Medical Student")}</small></span><ChevronDown size={16}/></Link><button className="rd-signout" onClick={signOut} disabled={signingOut}><LogOut size={16}/>{signingOut ? t("Signing out…") : t("Sign out")}</button><Link to="/plans" className="rd-plan-card"><small className="rd-plan-caption">{t("YOUR PLAN")}</small><strong>{t("Free plan")}</strong><span>{t("Trial active. Everything is open.")}</span><em>{t("See plans")} <ArrowRight size={13}/></em></Link>
        <Link to={nextUp ? "/recall" : "/curriculum"} className="rd-sidebar-next">
          <small>{t("NEXT REVIEW")}</small>
          <strong>{nextUp ? nextUp.topic : t("Nothing due right now")}</strong>
          <span>{nextUp ? `${t(nextUp.subject)} · ${dueToday} ${t("due today")}` : t("Pick a subject to start the schedule")}</span>
          {late > 0 && <em className="rd-sidebar-late">{late} {countWord(late, isArabic, { enOne: "question", enOther: "questions", ar: { one: "سؤال متأخر", two: "سؤالين متأخرين", few: "أسئلة متأخرة", many: "سؤال متأخر" } })}</em>}
        </Link></div>
    </aside>
    {mobileNav && <button className="rd-nav-backdrop" aria-label={t("Close navigation")} onClick={() => setMobileNav(false)} />}

    <main className="rd-main">
      <header className="rd-topbar"><button className="rd-menu-button" onClick={() => setMobileNav(true)} aria-label={t("Open menu")}><LayoutDashboard size={20}/></button><div className="rd-search"><Search size={18}/><input ref={searchInputRef} aria-label={t("Search your subjects")} placeholder={t("Search your subjects…")} value={searchText} onChange={(e) => setSearchText(e.target.value)}/></div><LanguageToggle /><Link to="/profile" className="rd-home-avatar" aria-label={t("Your profile")}>{initials}</Link></header>

      <div className="rd-home">
        {error && <div className="rd-inline-error"><CircleHelp size={17}/>{error}<button onClick={() => setError(null)} aria-label={t("Dismiss")}><X size={15}/></button></div>}

        <h1 className="rd-home-name">{user.firstName}</h1>
        {context ? (
          <p className="rd-home-context">{context}</p>
        ) : (
          <p className="rd-home-context rd-home-setup">
            {t("Your faculty and year are not set yet.")} <Link to="/curriculum">{t("Finish setup")}</Link>
          </p>
        )}

        {searchText.trim() ? <section className="rd-home-search">
          <h2>{t("Search results")}</h2>
          {searchMatches.length === 0 ? <p className="rd-home-empty">{tn("No tracked subject matches “{q}”.", { q: searchText.trim() })}</p> : searchMatches.map((item)=>{const Icon=subjectIcon(item.subject);const tone=accuracyTone(item.accuracy,item.questionsSolved);return <Link key={item.subject} to="/curriculum" className="rd-home-row"><span className={`rd-subject-chip tone-${tone}`}><Icon size={16}/></span><span><strong>{t(item.subject)}</strong><small>{hasEnoughForPercent(item.questionsSolved) ? tn("{n} answered · {a}% accuracy", { n: item.questionsSolved, a: item.accuracy }) : item.questionsSolved === 1 ? t("1 answer so far") : tn("{n} answers so far", { n: item.questionsSolved })}</small></span><ChevronRight size={17}/></Link>;})}
        </section> : <>
          <ExamDate onLoad={onOutlook} />

          <section className="rd-next-card">
            <span className="rd-next-kicker">{t("PICK UP WHERE YOU LEFT OFF")}</span>
            <h2>{nextUp ? `${t(nextUp.subject)}${dueToday > 0 ? ` · ${dueToday} ${t(dueToday === 1 ? "card due today" : "cards due today")}` : ""}` : t("Start with one recall session")}</h2>
            <p>{nextUp ? `${t("Next up this week is")} ${nextUp.topic}. ${t("Ten minutes of recall now moves it up the schedule.")}` : t("Answer a few questions and this card will tell you exactly what to do next.")}</p>
            <span className="rd-next-when">{tn("Today at {time}", { time: suggestedTime })}</span>
            <Link className="rd-next-primary" to="/recall">{t("Start today’s recall")} <ArrowRight size={17}/></Link>
            {nextUp ? <Link className="rd-next-secondary" to="/ai-tutor" state={{ mode: "tutor", message: `Explain ${nextUp.topic} in ${nextUp.subject} and test me on it.`, context: `Subject: ${nextUp.subject}\nTopic: ${nextUp.topic}\nCourse level: ${profile.year || "medical student"}.` }}>{tn("Ask the tutor about {topic}", { topic: nextUp.topic })}</Link> : <Link className="rd-next-secondary" to="/upload-ocr">{t("Upload a lecture instead")}</Link>}
          </section>

          {/* One state or the other, never both: a failed load is not the same
              sentence as an account with nothing in it yet. */}
          {payloadIncomplete ? (
            <p className="rd-home-first" role="status">
              {t("Some of your numbers did not load. The rest of the page still works - reload when you can.")}
            </p>
          ) : hasActivity ? (
            <section className="rd-home-strip" aria-label={t("Your numbers")}>
              <div><strong>{accuracy}%</strong><span>{t("ACCURACY")}</span></div>
              <div><strong>{dueToday}</strong><span>{t("DUE TODAY")}</span></div>
              <div><strong>{asNumber(stats.dayStreak)}</strong><span>{t("DAY STREAK")}</span></div>
            </section>
          ) : (
            <p className="rd-home-first">{t("No numbers yet. Your first recall session fills them in.")}</p>
          )}

          {Array.isArray(plan?.days) && plan!.days.length > 0 && plan!.days.some((day: any) => (day.blocks?.length ?? 0) > 0 || (day.reviewItems ?? 0) > 0) && (
            <section className="rd-home-week">
              <div className="rd-home-keep-head">
                <h2>{t("This week")}</h2>
                <span className="rd-week-note">{plan!.examDate ? `${t("Exam")}: ${plan!.examDate}` : ""}</span>
              </div>
              <div className="rd-week">
                {plan!.days.slice(0, 7).map((day: any, index: number) => {
                  const blocks: Array<{ subject: string }> = day.blocks || [];
                  const subjects: string[] = Array.from(new Set(blocks.map((b) => b.subject).filter(Boolean)));
                  return (
                    <article className={`rd-week-card ${index === 0 ? "is-today" : ""}`} key={day.date || index}>
                      <span className="rd-week-day">{t(day.label)}</span>
                      <span className="rd-week-count">{day.reviewItems || blocks.length}<small>{countWord(day.reviewItems || blocks.length, isArabic, { enOne: "item", enOther: "items", ar: { one: "عنصر", two: "عنصرين", few: "عناصر", many: "عنصر" } })}</small></span>
                      {subjects.length > 0 ? (
                        <div className="rd-week-subjects">
                          {subjects.slice(0, 3).map((name) => {
                            const Icon = subjectIcon(name);
                            return <span className="rd-week-subject" key={name}><Icon size={11} />{t(name)}</span>;
                          })}
                        </div>
                      ) : (
                        <span className="rd-week-empty">{t("Nothing scheduled")}</span>
                      )}
                      {day.minutes ? <span className="rd-week-empty">{day.minutes} {t("min")}</span> : null}
                    </article>
                  );
                })}
              </div>
            </section>
          )}

          <section className="rd-home-keep">
            <div className="rd-home-keep-head"><h2>{t("Keep going")}</h2><Link to="/ai-tutor">{t("All tools")} <ChevronRight size={15}/></Link></div>
            <Link className="rd-home-row" to="/mistakes"><span><strong>{t("Mistake bank")}</strong><small>{openMistakes > 0 ? tn("{n} wrong answers waiting", { n: openMistakes }) : t("No wrong answers waiting. Missed questions land here.")}</small></span><ChevronRight size={17}/></Link>
            <Link className="rd-home-row" to="/upload-ocr"><span><strong>{t("Upload a lecture")}</strong><small>{t("PDF, photo or text")}</small></span><ChevronRight size={17}/></Link>
          </section>
        </>}

        <p className="rd-home-foot">{t("Everything else is in the menu: exams, progress, review schedule, plans.")}</p>
        <div className="rd-footer-line"><span>{t("RECALLDOSE · Your knowledge, connected.")}</span></div>
      </div>
    </main>
  </div>;
}
