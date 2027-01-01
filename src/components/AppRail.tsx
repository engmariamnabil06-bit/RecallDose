import { useEffect, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { AlarmClock, Archive, BookMarked, Brain, CalendarDays, ChartNoAxesCombined, ClipboardList, CreditCard, GraduationCap, Headphones, Home, Library, Microscope, Pill, ShieldCheck, Sparkles, Stethoscope } from "lucide-react";
import { ThemeToggleButton } from "./ThemeProvider";
import RdMark from "./RdMark";
import { useLanguage } from "../lib/i18n";

const railItems = [
  { label: "Home", to: "/dashboard", icon: Home },
  { label: "Practice", to: "/recall", icon: Brain },
  { label: "Exams", to: "/exams", icon: ClipboardList },
  { label: "Exam bank", to: "/exam-bank", icon: Archive },
  { label: "Last 48 hours", to: "/last-48", icon: AlarmClock },
  { label: "Listen", to: "/listen", icon: Headphones },
  { label: "Progress", to: "/progress", icon: ChartNoAxesCombined },
  { label: "Study plan", to: "/study-plan", icon: CalendarDays },
  { label: "Future page", to: "/future", icon: Sparkles },
  { label: "AI Tutor", to: "/ai-tutor", icon: Brain },
  { label: "Flashcards", to: "/study-tools", icon: BookMarked },
  { label: "Mistake Bank", to: "/mistakes", icon: ShieldCheck },
  { label: "Pharma Lab", to: "/pharma-memory", icon: Pill },
  { label: "Oral exam", to: "/oral-exam", icon: Microscope },
  { label: "Grow your skills", to: "/skills", icon: GraduationCap },
  { label: "Practical stations", to: "/practical", icon: Stethoscope },
  { label: "Free resources", to: "/question-resources", icon: Library },
  { label: "Plans", to: "/plans", icon: CreditCard },
];

/**
 * The signed-in desktop rail. It is a fixed, narrow column of icons on the
 * left; the current page is lit, and each item shows its name on hover. On a
 * phone it steps aside and the row does the work.
 */
export default function AppRail({ initials }: { initials?: string }) {
  const { t } = useLanguage();
  const { pathname } = useLocation();
  // The rail stays one width. Hovering an item paints its name in a panel that
  // sits beside the rail, so nothing about the rail itself has to reflow.
  const [tip, setTip] = useState<{ label: string; top: number } | null>(null);

  // The rail is the desktop navigation, so the shell it sits in gives up the
  // top row and makes room on the left. The page does not have to know: the
  // nearest shell picks up the class for as long as the rail is mounted.
  useEffect(() => {
    const shell = document.querySelector<HTMLElement>(".ed-shell");
    shell?.classList.add("has-rail");
    return () => { shell?.classList.remove("has-rail"); };
  }, []);
  const isActive = (to: string) => pathname === to || pathname.startsWith(`${to}/`);

  const showTip = (label: string, node: HTMLElement) => {
    const rail = node.closest(".ed-rail-nav") as HTMLElement | null;
    if (!rail) return;
    const item = node.getBoundingClientRect();
    const base = rail.getBoundingClientRect();
    setTip({ label: t(label), top: item.top - base.top + item.height / 2 });
  };

  return <nav className="ed-rail-nav" aria-label={t("Sections")} onMouseLeave={() => setTip(null)}>
    <Link to="/dashboard" className="ed-rail-brand" aria-label="RecallDose"><RdMark size={18} /></Link>
    <div className="ed-rail-items">
      {railItems.map(({ label, to, icon: Icon }) => (
        <Link
          key={to}
          to={to}
          className={`ed-rail-item${isActive(to) ? " is-active" : ""}`}
          aria-current={isActive(to) ? "page" : undefined}
          onMouseEnter={(e) => showTip(label, e.currentTarget)}
          onFocus={(e) => showTip(label, e.currentTarget)}
          onBlur={() => setTip(null)}
        >
          <Icon size={19} strokeWidth={1.8} />
          <span className="ed-rail-label">{t(label)}</span>
        </Link>
      ))}
    </div>
    <span className={`ed-rail-tip${tip ? " is-on" : ""}`} aria-hidden="true" style={tip ? { top: `${tip.top}px` } : undefined}>
      {tip?.label}
    </span>
    <div className="ed-rail-foot">
      <ThemeToggleButton className="ed-theme-toggle" compact />
      {initials && <Link to="/profile" className="ed-rail-avatar" aria-label={t("Your account")}>{initials}</Link>}
    </div>
  </nav>;
}
