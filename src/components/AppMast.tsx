import { useEffect, useRef, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { AlarmClock, Archive, BookMarked, Brain, CalendarDays, ChartNoAxesCombined, ChevronDown, ChevronRight, ClipboardList, CloudUpload, CreditCard, GraduationCap, Headphones, Home, Library, Menu, Microscope, Pill, ShieldCheck, Sparkles, Stethoscope, X } from "lucide-react";
import { ThemeToggleButton } from "./ThemeProvider";
import RdMark from "./RdMark";
import { useLanguage } from "../lib/i18n";
import { apiUrl } from "../lib/api";

const navGroups = [
  { label: "LEARN", items: [
    { label: "Home", to: "/dashboard", icon: Home },
    { label: "AI Tutor", to: "/ai-tutor", icon: Brain, tag: "NEW" },
    { label: "Exams", to: "/exams", icon: ClipboardList },
    { label: "Exam bank", to: "/exam-bank", icon: Archive },
    { label: "Last 48 hours", to: "/last-48", icon: AlarmClock },
    { label: "Subjects & Curriculum", to: "/curriculum", icon: GraduationCap },
    { label: "Pharma Memory Lab", to: "/pharma-memory", icon: Pill },
    { label: "Grow your skills", to: "/skills", icon: GraduationCap },
  ]},
  { label: "YOUR PROGRESS", items: [
    { label: "Recall Twin", to: "/dr-recall", icon: Brain },
    { label: "Mistake Bank", to: "/mistakes", icon: ShieldCheck },
    { label: "Review Schedule", to: "/review-schedule", icon: CalendarDays },
    { label: "Study plan", to: "/study-plan", icon: CalendarDays },
    { label: "Flashcards", to: "/study-tools", icon: BookMarked },
  { label: "Listen to notes", to: "/listen", icon: Headphones },
    { label: "Analytics", to: "/progress", icon: ChartNoAxesCombined },
    { label: "Future page", to: "/future", icon: Sparkles },
  ]},
];

const workspaceGroup = { label: "WORKSPACE", items: [
  { label: "Upload & OCR", to: "/upload-ocr", icon: CloudUpload },
  { label: "Oral exam", to: "/oral-exam", icon: Microscope },
  { label: "Grow your skills", to: "/skills", icon: GraduationCap },
  { label: "Practical stations", to: "/practical", icon: Stethoscope },
  { label: "Free resources", to: "/question-resources", icon: Library },
  { label: "Plans & Membership", to: "/plans", icon: CreditCard },
] };

// The row's drop-down. Their Resources panel lists eight rows with an icon and
// a one-line explanation; ours lists the eight features a student reaches for,
// and the rest stay in the avatar menu.
const featureLinks = [
  { label: "Future page", note: "Your photo, your dream, your numbers", to: "/future", icon: Sparkles },
  { label: "AI Tutor", note: "Ask anything about your material", to: "/ai-tutor", icon: Brain },
  { label: "Pharma Memory Lab", note: "Drug names that stay put", to: "/pharma-memory", icon: Pill },
  { label: "Flashcards", note: "Your cards, one at a time", to: "/study-tools", icon: BookMarked },
  { label: "Mistake Bank", note: "Every question you got wrong", to: "/mistakes", icon: ShieldCheck },
  { label: "Recall Twin", note: "What your memory looks like", to: "/dr-recall", icon: Brain },
  { label: "Review Schedule", note: "When each topic comes back", to: "/review-schedule", icon: CalendarDays },
  { label: "Upload & OCR", note: "A lecture becomes study material", to: "/upload-ocr", icon: CloudUpload },
  { label: "Oral exam", note: "Practise out loud", to: "/oral-exam", icon: Microscope },
  { label: "Grow your skills", note: "Read a prescription, a strip, a report", to: "/skills", icon: GraduationCap },
  { label: "Practical stations", note: "Practise the practical, station by station", to: "/practical", icon: Stethoscope },
];

/**
 * The site's row, once, for every signed-in page: brand, the three sections,
 * the features drop-down, the theme toggle and the account.
 *
 * Pass `initials` when the page already knows the student; without it the row
 * asks once for the session, and a visitor gets the Sign up button in the slot
 * the avatar takes.
 */
export default function AppMast({ initials: known }: { initials?: string } = {}) {
  const { t } = useLanguage();
  const { pathname } = useLocation();
  const [menuOpen, setMenuOpen] = useState(false);
  const [featuresOpen, setFeaturesOpen] = useState(false);
  const [featuresMenu, setFeaturesMenu] = useState(false);
  const featuresRef = useRef<HTMLDivElement>(null);
  const [initials, setInitials] = useState<string | null>(known ?? null);

  // A page that does not already hold the student asks once; nothing else on
  // the row depends on the answer.
  useEffect(() => {
    if (known !== undefined) return;
    let cancelled = false;
    fetch(apiUrl("/api/auth/me"), { credentials: "include" })
      .then((response) => (response.ok ? response.json() : null))
      .then((data) => {
        if (cancelled) return;
        const user = data?.user;
        setInitials(user ? (user.firstName?.[0] || user.lastName?.[0] || "R").toUpperCase() : null);
      })
      .catch(() => undefined);
    return () => { cancelled = true; };
  }, [known]);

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

  const sectionClass = (to: string) => (pathname === to || pathname.startsWith(`${to}/`) ? "is-active" : undefined);

  // One indicator for the three sections: it slides to whatever the pointer is
  // on, and settles back on the active section when the pointer leaves. It is
  // an absolutely placed layer, so nothing in the row moves.
  const sectionsRef = useRef<HTMLDivElement | null>(null);
  const [glow, setGlow] = useState({ x: 0, w: 0, on: false });
  const moveGlowTo = (target: HTMLElement | null) => {
    const box = sectionsRef.current;
    if (!box) return;
    const link = target ?? (box.querySelector("a.is-active") as HTMLElement | null);
    if (!link) { setGlow((current) => ({ ...current, on: false })); return; }
    setGlow({ x: link.offsetLeft, w: link.offsetWidth, on: true });
  };
  useEffect(() => {
    const settle = () => moveGlowTo(null);
    settle();
    window.addEventListener("resize", settle);
    return () => window.removeEventListener("resize", settle);
  }, [pathname]);

  return <header className="ed-mast">
    <Link to="/dashboard" className="ed-brand"><span className="ed-mark"><RdMark size={16} className="ed-mark-art" /></span><span className="ed-word">RecallDose</span></Link>
    <nav className="ed-nav">
      <div className="ed-nav-sections" ref={sectionsRef} onMouseLeave={() => moveGlowTo(null)}>
        <span className="ed-nav-glow" aria-hidden="true" data-on={glow.on ? "true" : "false"} style={{ transform: `translateX(${glow.x}px)`, width: `${glow.w}px` }} />
        <Link to="/recall" className={sectionClass("/recall")} onMouseEnter={(event) => moveGlowTo(event.currentTarget)} onFocus={(event) => moveGlowTo(event.currentTarget)}>{t("Practice")}</Link>
        <Link to="/exams" className={sectionClass("/exams")} onMouseEnter={(event) => moveGlowTo(event.currentTarget)} onFocus={(event) => moveGlowTo(event.currentTarget)}>{t("Exams")}</Link>
        <Link to="/progress" className={sectionClass("/progress")} onMouseEnter={(event) => moveGlowTo(event.currentTarget)} onFocus={(event) => moveGlowTo(event.currentTarget)}>{t("Progress")}</Link>
      </div>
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
      {initials
        ? <button
            type="button"
            className="ed-avatar"
            aria-haspopup="dialog"
            aria-expanded={menuOpen}
            aria-label={t("Your account and all features")}
            onClick={() => setMenuOpen((open) => !open)}
          >{initials}</button>
        : <Link className="ed-signup" to="/register">{t("Sign up")}</Link>}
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
        {[...navGroups, workspaceGroup].map((group) => <div className="ed-menu-group" key={group.label}>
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
          <span className="ed-menu-avatar">{initials ?? "R"}</span>
          <span>{t("Your profile")}</span>
          <ChevronRight size={16} />
        </Link>
      </div>
    </>}
  </header>;
}
