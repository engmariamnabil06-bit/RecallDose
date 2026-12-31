import { useEffect, useRef, useState, type ComponentType } from "react";
import { useLanguage } from "../lib/i18n";
import { Pill, BrainCircuit, Infinity as InfinityIcon } from "lucide-react";

import SectionScreen from "./landing/SectionScreen";
type VisualKind = "drug" | "lecture" | "return";

type StatCardProps = {
  label: string;
  description: string;
  icon: ComponentType<{ size?: number; strokeWidth?: number; "aria-hidden"?: boolean }>;
  /** The faint rings that sit behind the third card in the approved design. */
  orbits?: boolean;
  /** The small drawing of the thing itself, under the icon. */
  visual: VisualKind;
};

/**
 * The space under the icon shows the thing the card promises, not decoration:
 * a drug card with its lines writing in, a lecture page with questions coming
 * out of it, and a month with one question returning to the day it landed on.
 * It is drawn in markup so it stays sharp at any size, and it only moves when
 * the section scrolls into view.
 */
const CardVisual = ({ kind }: { kind: VisualKind }) => {
  if (kind === "drug") {
    return (
      <div className="stat-visual stat-visual--drug" aria-hidden="true">
        <span className="sv-drug-name">Salbutamol</span>
        <span className="sv-drug-line sv-drug-line--one">β2 agonist · reliever</span>
        <span className="sv-drug-line sv-drug-line--two">tremor · tachycardia</span>
      </div>
    );
  }

  if (kind === "lecture") {
    return (
      <div className="stat-visual stat-visual--lecture" aria-hidden="true">
        <span className="sv-page">
          <i /><i /><i /><i /><i />
        </span>
        <span className="sv-qs">
          <span className="sv-q sv-q--one"><b>1</b><i /></span>
          <span className="sv-q sv-q--two"><b>2</b><i /></span>
        </span>
      </div>
    );
  }

  return (
    <div className="stat-visual stat-visual--return" aria-hidden="true">
      <span className="sv-month">
        {Array.from({ length: 21 }).map((_, index) => (
          <i key={index} className={index === 9 ? "is-marked" : ""} />
        ))}
      </span>
      <svg className="sv-return-arc" viewBox="0 0 124 62" fill="none" aria-hidden="true">
        <path className="sv-return-path" d="M118 54C96 54 84 42 84 28C84 16 74 8 58 8H34" stroke="currentColor" strokeWidth="1.1" strokeLinecap="round" />
        <path className="sv-return-head" d="M40 3L33 8L40 13" stroke="currentColor" strokeWidth="1.1" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </div>
  );
};

/**
 * One line of the argument, with nothing counted.
 *
 * It used to animate a number up from zero, which meant a visitor who read the
 * page before the animation ran was told "0+ drugs". The three cards say what
 * the product does instead of how much of it there is, so there is no count to
 * get wrong and no animation to depend on.
 */
const StatCard = ({ label, description, icon: Icon, orbits = false, visual }: StatCardProps) => (
  <div className={`problem-stat${orbits ? " problem-stat--orbits" : ""}`}>
    <div className="stat-icon">
      <Icon size={25} strokeWidth={1.7} aria-hidden={true} />
    </div>

    <CardVisual kind={visual} />

    <span className="stat-label">{label}</span>

    <p>{description}</p>

    {orbits && (
      <>
        <div className="stat-orbit stat-orbit-small"></div>
        <div className="stat-orbit stat-orbit-large"></div>
      </>
    )}

    <div className="stat-glow"></div>
    <div className="stat-line"></div>
  </div>
);


const Problem = () => {
  const { t } = useLanguage();
  const sectionRef = useRef<HTMLElement>(null);

  const [sectionVisible, setSectionVisible] =
    useState(false);

  useEffect(() => {
    const section = sectionRef.current;

    if (!section) return;

    const observer = new IntersectionObserver(
      ([entry]) => {
        setSectionVisible(entry.isIntersecting);
      },
      {
        threshold: 0.15,
      }
    );

    observer.observe(section);

    return () => observer.disconnect();
  }, []);

  return (
    <section
      ref={sectionRef}
      className={`problem-section ${
        sectionVisible ? "section-visible" : ""
      }`}
      id="features"
    >
      <div className="problem-container">

        {/* =========================
            SECTION HEADING
        ========================= */}

        <div className="problem-heading">

          <span className="section-eyebrow">
            {t("THE PROBLEM")}
          </span>

          <h2>
            {t("Medicine is a lot")}
            <span>{t("to remember.")}</span>
          </h2>

          <p>
            {t("You study it once. Then twice. Then somehow forget it right before the exam.")}
          </p>

        </div>


        {/* =========================
            STAT CARDS
        ========================= */}

        <div className="problem-stats">

          <StatCard
            label={t("Every drug in your curriculum")}
            description={t("names, mechanisms, indications, side effects")}
            icon={Pill}
            visual="drug"
          />

          <StatCard
            label={t("Your lectures become questions")}
            description={t("upload a lecture and the questions are written from it")}
            icon={BrainCircuit}
            visual="lecture"
          />

          <StatCard
            label={t("Mistakes come back until they stick")}
            description={t("every wrong answer returns on a schedule")}
            icon={InfinityIcon}
            visual="return"
            orbits
          />

        </div>


        {/* =========================
            TRANSITION
        ========================= */}

        <div className="problem-transition">

          <span>
            {t("So we built")}
          </span>

          <strong>
            {t("a better way to remember.")}
          </strong>

        </div>

      </div>
    

      <SectionScreen
        src="/landing/shot-review-schedule.png"
        alt="The review schedule: unresolved mistakes queued to come back at the right time."
      />
    </section>
  );
};

export default Problem;