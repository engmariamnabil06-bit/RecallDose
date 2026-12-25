import { useEffect, useRef } from "react";
import { Link } from "react-router-dom";
import {
  ArrowUpRight,
  BookOpenCheck,
  BrainCircuit,
  ClipboardList,
  GraduationCap,
  Layers3,
  Mic2,
  ScanText,
  Sparkles,
  Target,
  TrendingUp,
  type LucideIcon,
} from "lucide-react";

type Feature = {
  number: string;
  eyebrow: string;
  title: string;
  description: string;
  href: string;
  linkLabel: string;
  icon: LucideIcon;
  className: string;
};

const features: Feature[] = [
  {
    number: "01",
    eyebrow: "YOUR MATERIAL, FIRST",
    title: "Lecture upload & OCR",
    description: "Bring supported lecture PDFs, images and text into one workspace. Extract readable material before you study from it.",
    href: "/upload-ocr",
    linkLabel: "Upload a lecture",
    icon: ScanText,
    className: "rd-feature-lilac",
  },
  {
    number: "02",
    eyebrow: "SPECIALIST STUDY MODES",
    title: "Medical AI Tutor",
    description: "Work through difficult concepts, compare related topics, build mnemonics and create focused practice from your study context.",
    href: "/ai-tutor",
    linkLabel: "Explore AI Tutor",
    icon: BrainCircuit,
    className: "rd-feature-featured",
  },
  {
    number: "03",
    eyebrow: "GROUNDED IN YOUR SOURCE",
    title: "Lecture AI & oral exam",
    description: "Ask questions from supplied lecture material or practise a viva one question at a time, with feedback on your reasoning.",
    href: "/advanced-tutor",
    linkLabel: "Open lecture AI",
    icon: Mic2,
    className: "rd-feature-mauve",
  },
  {
    number: "04",
    eyebrow: "PRACTISE OUT LOUD",
    title: "AI Oral Exam",
    description: "Prepare for a viva one question at a time. Answer in your own words and receive feedback on your reasoning, strengths and gaps.",
    href: "/oral-exam",
    linkLabel: "Start oral practice",
    icon: Mic2,
    className: "rd-feature-mauve",
  },
  {
    number: "05",
    eyebrow: "BUILD YOUR STUDY SPACE",
    title: "Notes & flashcards",
    description: "Keep your own notes, review saved flashcards, and turn lecture content into summaries and practice questions.",
    href: "/study-tools",
    linkLabel: "Open study workspace",
    icon: Layers3,
    className: "rd-feature-surface",
  },
  {
    number: "06",
    eyebrow: "PRACTISE WITH PURPOSE",
    title: "Exam practice",
    description: "Build practice sessions from the available question bank, choose a suitable level and review your answers after the attempt.",
    href: "/exams",
    linkLabel: "Explore exam practice",
    icon: ClipboardList,
    className: "rd-feature-surface",
  },
  {
    number: "07",
    eyebrow: "FACULTY & COURSE CONTEXT",
    title: "Medical question resources",
    description: "Browse curated medical question resources and use your own lecture or previous paper when you need university-style preparation.",
    href: "/question-resources",
    linkLabel: "Browse resources",
    icon: BookOpenCheck,
    className: "rd-feature-lilac",
  },
  {
    number: "08",
    eyebrow: "EGYPT-FOCUSED STUDY",
    title: "Medical curriculum explorer",
    description: "Explore medical and health-science study areas with an Egypt-focused university and faculty selection experience.",
    href: "/curriculum",
    linkLabel: "Explore curricula",
    icon: GraduationCap,
    className: "rd-feature-lilac",
  },
  {
    number: "09",
    eyebrow: "VISUAL MEDICAL REVISION",
    title: "Pharma Memory Lab",
    description: "Use a dedicated pharmacology memory workspace to review key drug concepts and make difficult information easier to retrieve.",
    href: "/pharma-memory",
    linkLabel: "Open Pharma Memory Lab",
    icon: Sparkles,
    className: "rd-feature-mauve",
  },
  {
    number: "10",
    eyebrow: "A FOCUSED TASK EACH DAY",
    title: "Daily Dose & exam planner",
    description: "Get a daily practice task shaped by unresolved weak spots and saved upcoming exam dates, so the next session has a clear purpose.",
    href: "/daily-dose",
    linkLabel: "See your Daily Dose",
    icon: Target,
    className: "rd-feature-lilac",
  },
  {
    number: "11",
    eyebrow: "LEARN FROM EVERY MISS",
    title: "Recall Twin & progress",
    description: "Use recorded accuracy, repeated mistakes and time since review to surface areas that may need attention. It is a study heuristic, not an exam prediction.",
    href: "/dr-recall",
    linkLabel: "Explore Recall Twin",
    icon: TrendingUp,
    className: "rd-feature-mauve",
  },
  {
    number: "12",
    eyebrow: "TURN MISSES INTO NEXT STEPS",
    title: "Mistake Bank",
    description: "Keep incorrect answers and repeated misses together, understand why an answer was wrong and turn each mistake into a focused practice opportunity.",
    href: "/mistakes",
    linkLabel: "Open Mistake Bank",
    icon: Target,
    className: "rd-feature-surface",
  },
];

const FeatureSuite = () => {
  const sectionRef = useRef<HTMLElement>(null);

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
  }, []);

  return (
    <section className="rd-feature-suite" id="features" ref={sectionRef}>
      <div className="rd-suite-inner">
        <div className="rd-suite-heading">
          <div>
            <span className="rd-section-kicker"><Sparkles size={14} /> THE RECALLDOSE WORKSPACE</span>
            <h2>
              Everything you need to make
              <span className="rd-gradient-ink"> learning stick.</span>
            </h2>
          </div>
          <p>
            From the first lecture to the final revision, your tools work together
            around the way medical students actually study.
          </p>
        </div>

        <div className="rd-feature-grid">
          {features.map((feature) => {
            const Icon = feature.icon;
            return (
              <Link
                to={feature.href}
                className={"rd-feature-card " + feature.className}
                key={feature.number}
              >
                <div className="rd-feature-card-top">
                  <span className="rd-feature-number">{feature.number}</span>
                  <span className="rd-feature-icon"><Icon size={21} strokeWidth={1.7} /></span>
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

        <div className="rd-suite-footnote">
          <span><BookOpenCheck size={16} /> A connected medical learning experience.</span>
          <Link to="/plans">See what’s included <ArrowUpRight size={15} /></Link>
        </div>
      </div>
    </section>
  );
};

export default FeatureSuite;
