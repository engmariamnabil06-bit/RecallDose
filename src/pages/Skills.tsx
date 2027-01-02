import { Link } from "react-router-dom";
import { Activity, ArrowRight, FlaskConical, Pill, Sparkles } from "lucide-react";
import AppMast from "../components/AppMast";
import AppRail from "../components/AppRail";
import { useLanguage } from "../lib/i18n";
import "./skills.css";

/**
 * «نمّي مهاراتك» — the home for practical skills.
 *
 * The section is a list, not a page per skill: a skill that exists is a card
 * that opens, and a skill that is planned is a card that says so. Adding the
 * next one (an ECG strip, a lab report) is one entry in this list, which is why
 * the cards carry their own title, line and route instead of the page carrying
 * them.
 */
type SkillCard = {
  id: string;
  to?: string;
  icon: typeof Pill;
  title: string;
  line: string;
  ready: boolean;
};

const SKILLS: SkillCard[] = [
  {
    id: "prescription",
    to: "/skills/prescription",
    icon: Pill,
    title: "Read a drug and a prescription",
    line: "The generic name and the brand name, the dose and its unit, how often and by which route, for how long, what to warn about, and the shorthand a real prescription is written in.",
    ready: true,
  },
  {
    id: "ecg",
    to: "/skills/ecg",
    icon: Activity,
    title: "Read an ECG strip",
    line: "Rate, rhythm, axis, intervals, then the pattern: the fixed order, the common patterns, and three real strips to read and be marked on.",
    ready: true,
  },
  {
    id: "labs",
    to: "/skills/lab-report",
    icon: FlaskConical,
    title: "Read a lab report",
    line: "What a report is made of, what the common tests mean, what a high or a low value suggests, and three realistic reports to read and be marked on.",
    ready: true,
  },
];

export default function Skills() {
  const { t } = useLanguage();

  return (
    <main className="sk-page ed-shell">
      <><AppMast /><AppRail /></>
      <section className="sk-shell">
        <header className="sk-head">
          <span className="sk-kicker"><Sparkles size={15} /> {t("GROW YOUR SKILLS")}</span>
          <h1>{t("Grow your skills")}</h1>
          <p>
            {t("The things a lecture does not teach and a multiple-choice question cannot ask: reading a prescription, reading a strip, reading a report. Each skill is built from the material you upload, so you practise on your own lecture, not on general medicine.")}
          </p>
        </header>

        <div className="sk-grid">
          {SKILLS.map((skill) => {
            const Icon = skill.icon;
            const body = <>
              <span className="sk-card-icon"><Icon size={20} strokeWidth={1.8} /></span>
              <span className={`sk-card-state${skill.ready ? " is-ready" : ""}`}>
                {skill.ready ? t("Ready") : t("Coming next")}
              </span>
              <h2>{t(skill.title)}</h2>
              <p>{t(skill.line)}</p>
              {skill.ready
                ? <span className="sk-card-go">{t("Open it")} <ArrowRight size={15} /></span>
                : <span className="sk-card-soon">{t("Not built yet, and this card will say so until it is.")}</span>}
            </>;
            return skill.ready && skill.to
              ? <Link key={skill.id} className="sk-card is-ready" to={skill.to}>{body}</Link>
              : <article key={skill.id} className="sk-card">{body}</article>;
          })}
        </div>

        <p className="sk-foot">
          {t("Every skill here works from the lecture or the paper you upload. When your material does not cover something, the skill says so instead of filling it in.")}
        </p>
      </section>
    </main>
  );
}
