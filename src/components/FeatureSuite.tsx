import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import {
  ArrowUpRight, BookOpenCheck, BrainCircuit, ClipboardList, GraduationCap,
  Layers3, Mic2, ScanText, Sparkles, Target, TrendingUp, type LucideIcon,
} from "lucide-react";

type FeatureGroup = "Study workspace" | "AI learning" | "Exam & progress";
type Feature = {
  number: string;
  group: FeatureGroup;
  eyebrow: string;
  title: string;
  description: string;
  href: string;
  linkLabel: string;
  icon: LucideIcon;
};

const groups: Array<{ id: FeatureGroup; title: string; subtitle: string }> = [
  { id: "Study workspace", title: "Study workspace", subtitle: "Your curriculum, lectures and revision materials." },
  { id: "AI learning", title: "Medical AI", subtitle: "Subject-focused study support and oral practice." },
  { id: "Exam & progress", title: "Exam & progress", subtitle: "Practice, spot gaps and decide what comes next." },
];

const features: Feature[] = [
  { number: "01", group: "Study workspace", eyebrow: "YOUR MATERIAL, FIRST", title: "Lecture upload & OCR", description: "Bring supported lecture PDFs, images and text into one workspace, then extract readable material for study.", href: "/upload-ocr", linkLabel: "Upload a lecture", icon: ScanText },
  { number: "02", group: "Study workspace", eyebrow: "YOUR OWN STUDY SPACE", title: "Notes & flashcards", description: "Keep notes, review saved flashcards and work with summaries and practice material in one place.", href: "/study-tools", linkLabel: "Open study workspace", icon: Layers3 },
  { number: "03", group: "Study workspace", eyebrow: "FACULTY & COURSE CONTEXT", title: "Egyptian curricula", description: "Explore medical and health-science study areas with Egyptian university and faculty context.", href: "/curriculum", linkLabel: "Explore curricula", icon: GraduationCap },
  { number: "04", group: "Study workspace", eyebrow: "CURATED LEARNING", title: "Question resources", description: "Browse curated medical question resources and use your own lecture or previous paper for closer course alignment.", href: "/question-resources", linkLabel: "Browse resources", icon: BookOpenCheck },

  { number: "05", group: "AI learning", eyebrow: "SPECIALIST STUDY MODES", title: "Medical AI Tutor", description: "Work through difficult concepts, compare related topics, build mnemonics and create focused practice.", href: "/ai-tutor", linkLabel: "Explore AI Tutor", icon: BrainCircuit },
  { number: "06", group: "AI learning", eyebrow: "GROUNDED IN YOUR SOURCE", title: "Lecture AI", description: "Ask questions from supplied lecture material and use the source context to guide the explanation.", href: "/advanced-tutor", linkLabel: "Open Lecture AI", icon: BookOpenCheck },
  { number: "07", group: "AI learning", eyebrow: "PRACTISE OUT LOUD", title: "AI Oral Exam", description: "Prepare for a viva one question at a time and receive feedback on your reasoning and gaps.", href: "/oral-exam", linkLabel: "Start oral practice", icon: Mic2 },
  { number: "08", group: "AI learning", eyebrow: "VISUAL MEDICAL REVISION", title: "Pharma Memory Lab", description: "Review pharmacology concepts with a dedicated memory workspace and spaced review controls.", href: "/pharma-memory", linkLabel: "Open Pharma Memory Lab", icon: Sparkles },

  { number: "09", group: "Exam & progress", eyebrow: "PRACTISE WITH PURPOSE", title: "Exam practice", description: "Build sessions from available questions, choose a level and review answers after the attempt.", href: "/exams", linkLabel: "Explore exam practice", icon: ClipboardList },
  { number: "10", group: "Exam & progress", eyebrow: "A FOCUSED TASK EACH DAY", title: "Daily Dose & exam planner", description: "Give the next study session a clear purpose using upcoming exam dates and saved review activity.", href: "/daily-dose", linkLabel: "See your Daily Dose", icon: Target },
  { number: "11", group: "Exam & progress", eyebrow: "LEARN FROM EVERY MISS", title: "Recall Twin & progress", description: "Use recorded accuracy, repeated mistakes and time since review to surface areas that may need attention.", href: "/dr-recall", linkLabel: "Explore Recall Twin", icon: TrendingUp },
  { number: "12", group: "Exam & progress", eyebrow: "TURN MISSES INTO NEXT STEPS", title: "Mistake Bank", description: "Keep incorrect answers together, understand why an answer was wrong and turn it into another practice opportunity.", href: "/mistakes", linkLabel: "Open Mistake Bank", icon: Target },
];

const FeatureSuite = () => {
  const sectionRef = useRef<HTMLElement>(null);
  const [activeGroup, setActiveGroup] = useState<FeatureGroup>("Study workspace");
  const visibleFeatures = features.filter((feature) => feature.group === activeGroup);
  const activeGroupInfo = groups.find((group) => group.id === activeGroup) ?? groups[0];

  useEffect(() => {
    const section = sectionRef.current;
    if (!section) return;
    const items = Array.from(section.querySelectorAll<HTMLElement>(".rd-feature-card"));
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      items.forEach((item) => item.classList.add("is-visible"));
      return;
    }
    const observer = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          entry.target.classList.add("is-visible");
          observer.unobserve(entry.target);
        }
      });
    }, { threshold: 0.12, rootMargin: "0px 0px -7% 0px" });
    items.forEach((item) => observer.observe(item));
    return () => observer.disconnect();
  }, [activeGroup]);

  return (
    <section className="rd-feature-suite" id="features" ref={sectionRef}>
      <div className="rd-suite-inner">
        <div className="rd-suite-heading">
          <div>
            <span className="rd-section-kicker"><Sparkles size={14} /> THE RECALLDOSE WORKSPACE</span>
            <h2>One connected place.<span className="rd-gradient-ink"> A clearer next step.</span></h2>
          </div>
          <p>Move from your Egyptian course context to lecture-based study, medical AI support, exam practice and progress review without losing the thread.</p>
        </div>

        <div className="rd-feature-browser">
          <div className="rd-feature-tabs" role="tablist" aria-label="RecallDose feature groups">
            {groups.map((group) => (
              <button key={group.id} type="button" role="tab" aria-selected={activeGroup === group.id} className={activeGroup === group.id ? "is-active" : ""} onClick={() => setActiveGroup(group.id)}>
                <span>{group.title}</span><small>04</small>
              </button>
            ))}
          </div>
          <div className="rd-feature-group-intro">
            <div><span>EXPLORE THE PLATFORM</span><h3>{activeGroupInfo.title}</h3></div>
            <p>{activeGroupInfo.subtitle}</p>
          </div>
          <div className="rd-feature-grid">
            {visibleFeatures.map((feature, index) => {
              const Icon = feature.icon;
              return (
                <Link to={feature.href} className="rd-feature-card" key={feature.number} style={{ ["--rd-card-index" as string]: index }}>
                  <div className="rd-feature-card-top">
                    <span className="rd-feature-number">{feature.number}</span>
                    <span className="rd-feature-icon"><Icon size={22} strokeWidth={1.65} /></span>
                    <ArrowUpRight className="rd-feature-open" size={18} />
                  </div>
                  <span className="rd-feature-eyebrow">{feature.eyebrow}</span>
                  <h3>{feature.title}</h3>
                  <p>{feature.description}</p>
                  <span className="rd-feature-link">{feature.linkLabel} <ArrowUpRight size={14} /></span>
                </Link>
              );
            })}
          </div>
        </div>

        <div className="rd-suite-footnote">
          <span><BookOpenCheck size={16} /> A connected medical learning experience.</span>
          <Link to="/plans">See what’s included <ArrowUpRight size={15} /></Link>
        </div>
      </div>
    </section>
  );
};

export default FeatureSuite;
