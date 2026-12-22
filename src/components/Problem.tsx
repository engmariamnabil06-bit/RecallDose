import { useEffect, useRef, useState, type ComponentType } from "react";
import { useLanguage } from "../lib/i18n";
import { Pill, BrainCircuit, Infinity as InfinityIcon } from "lucide-react";

type StatCardProps = {
  label: string;
  description: string;
  icon: ComponentType<{ size?: number; strokeWidth?: number; "aria-hidden"?: boolean }>;
  /** The faint rings that sit behind the third card in the approved design. */
  orbits?: boolean;
};

/**
 * One line of the argument, with nothing counted.
 *
 * It used to animate a number up from zero, which meant a visitor who read the
 * page before the animation ran was told "0+ drugs". The three cards say what
 * the product does instead of how much of it there is, so there is no count to
 * get wrong and no animation to depend on.
 */
const StatCard = ({ label, description, icon: Icon, orbits = false }: StatCardProps) => (
  <div className={`problem-stat${orbits ? " problem-stat--orbits" : ""}`}>
    <div className="stat-icon">
      <Icon size={25} strokeWidth={1.7} aria-hidden={true} />
    </div>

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
          />

          <StatCard
            label={t("Your lectures become questions")}
            description={t("upload a lecture and the questions are written from it")}
            icon={BrainCircuit}
          />

          <StatCard
            label={t("Mistakes come back until they stick")}
            description={t("every wrong answer returns on a schedule")}
            icon={InfinityIcon}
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
    </section>
  );
};

export default Problem;