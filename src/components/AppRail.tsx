import { Link, useLocation } from "react-router-dom";
import {
  BookMarked, Brain, ChartNoAxesCombined, ClipboardList, CreditCard, Home,
  Library, Microscope, Pill, ShieldCheck, Sparkles,
} from "lucide-react";
import { ThemeToggleButton } from "./ThemeProvider";
import RdMark from "./RdMark";
import { useLanguage } from "../lib/i18n";

const railItems = [
  { label: "Home", to: "/dashboard", icon: Home },
  { label: "Practice", to: "/recall", icon: Brain },
  { label: "Exams", to: "/exams", icon: ClipboardList },
  { label: "Progress", to: "/progress", icon: ChartNoAxesCombined },
  { label: "AI Tutor", to: "/ai-tutor", icon: Sparkles },
  { label: "Flashcards", to: "/study-tools", icon: BookMarked },
  { label: "Mistake Bank", to: "/mistakes", icon: ShieldCheck },
  { label: "Pharma Lab", to: "/pharma-memory", icon: Pill },
  { label: "Oral exam", to: "/oral-exam", icon: Microscope },
  { label: "Resources", to: "/question-resources", icon: Library },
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
  const isActive = (to: string) => pathname === to || pathname.startsWith(`${to}/`);

  return <nav className="ed-rail-nav" aria-label={t("Sections")}>
    <Link to="/dashboard" className="ed-rail-brand" aria-label="RecallDose"><RdMark size={18} /></Link>
    <div className="ed-rail-items">
      {railItems.map(({ label, to, icon: Icon }) => (
        <Link
          key={to}
          to={to}
          className={`ed-rail-item${isActive(to) ? " is-active" : ""}`}
          aria-current={isActive(to) ? "page" : undefined}
        >
          <Icon size={19} strokeWidth={1.8} />
          <span className="ed-rail-label">{t(label)}</span>
        </Link>
      ))}
    </div>
    <div className="ed-rail-foot">
      <ThemeToggleButton className="ed-theme-toggle" compact />
      {initials && <Link to="/profile" className="ed-rail-avatar" aria-label={t("Your account")}>{initials}</Link>}
    </div>
  </nav>;
}
