import { useEffect, useRef, useState } from "react";
import { useLanguage } from "../lib/i18n";
import { Brain, CircleDot, Flame, Diamond, Lightbulb, Trophy } from "lucide-react";

import SectionScreen from "./landing/SectionScreen";
const milestones = [
  {
    number: "01",
    title: "First Recall",
    description: "Complete your first recall session.",
    icon: Brain,
    unlocked: true,
  },
  {
    number: "02",
    title: "Recall Rookie",
    description: "Solve 50 medical questions.",
    icon: CircleDot,
    unlocked: true,
  },
  {
    number: "03",
    title: "Memory Builder",
    description: "Reach a 7-day recall streak.",
    icon: Flame,
    unlocked: false,
  },
  {
    number: "04",
    title: "Topic Master",
    description: "Master your first medical topic.",
    icon: Diamond,
    unlocked: false,
  },
];

const Progress = () => {
  const { t } = useLanguage();
  const sectionRef = useRef<HTMLElement>(null);

  const [isVisible, setIsVisible] = useState(false);
  const [xp, setXp] = useState(0);
  const [questions, setQuestions] = useState(0);

  useEffect(() => {
    const section = sectionRef.current;

    if (!section) return;

    const observer = new IntersectionObserver(
      ([entry]) => {
        setIsVisible(entry.isIntersecting);
      },
      {
        threshold: 0.15,
      }
    );

    observer.observe(section);

    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!isVisible) {
      setXp(0);
      setQuestions(0);
      return;
    }

    const duration = 1800;
    const startTime = performance.now();

    const animate = (currentTime: number) => {
      const progress = Math.min(
        (currentTime - startTime) / duration,
        1
      );

      const easedProgress =
        1 - Math.pow(1 - progress, 3);

      setXp(Math.floor(easedProgress * 680));
      setQuestions(Math.floor(easedProgress * 347));

      if (progress < 1) {
        requestAnimationFrame(animate);
      }
    };

    requestAnimationFrame(animate);
  }, [isVisible]);

  return (
    <section
      ref={sectionRef}
      className={`progress-section ${
        isVisible ? "progress-visible" : ""
      }`}
    >
      <div className="progress-container">

        {/* Heading */}

        <div className="progress-heading">
          <span className="section-eyebrow">
            {t("EXAMPLE PROGRESS")}
          </span>

          <h2>{t("Every recall")}<span>{t("moves you forward.")}</span>
          </h2>

          <p>{t("Progress isn't about studying longer.")}<br />{t("It's about becoming better at remembering.")}</p>
        </div>

        {/* Main Progress Dashboard */}

        <div className="progress-dashboard">

          <div className="progress-dashboard-glow"></div>

          {/* Top */}

          <div className="progress-dashboard-top">

            <div className="level-area">

              <div className="level-badge">
                <span>LVL</span>
                <strong>04</strong>
              </div>

              <div>
                <span className="level-label">
                  {t("CURRENT RECALL LEVEL")}
                </span>

                <h3>{t("Memory Builder")}</h3>

                <p>
                  {t("Keep recalling. You're building stronger memory every day.")}
                </p>
              </div>

            </div>

            <div className="xp-area">

              <div className="xp-numbers">
                <span>XP</span>

                <strong>
                  {xp.toLocaleString()}
                </strong>

                <small>
                  / 1,000
                </small>
              </div>

              <div className="xp-bar">
                <div
                  className="xp-bar-fill"
                  style={{
                    width: isVisible ? "68%" : "0%",
                  }}
                ></div>
              </div>

              <span className="xp-next">{t("320 XP to next level")}</span>

            </div>

          </div>

          {/* Stats */}

          <div className="progress-stats">

            <div className="progress-stat-card">

              <div className="progress-stat-icon streak">
                <Flame size={16} strokeWidth={1.8} aria-hidden="true" />
              </div>

              <div>
                <span>
                  {t("CURRENT STREAK")}
                </span>

                <strong>
                  6 <small>{t("days")}</small>
                </strong>

                <p>
                  {t("Keep it alive.")}
                </p>
              </div>

            </div>

            <div className="progress-stat-card">

              <div className="progress-stat-icon questions">
                ?
              </div>

              <div>
                <span>
                  {t("QUESTIONS SOLVED")}
                </span>

                <strong>
                  {questions.toLocaleString()}
                </strong>

                <p>
                  {t("And counting.")}
                </p>
              </div>

            </div>

            <div className="progress-stat-card">

              <div className="progress-stat-icon accuracy">
                %
              </div>

              <div>
                <span>
                  {t("ACCURACY")}
                </span>

                <strong>
                  78<small>%</small>
                </strong>

                <p>{t("+8.4% this month.")}</p>
              </div>

            </div>

            <div className="progress-stat-card">

              <div className="progress-stat-icon mastered">
                <Trophy size={18} strokeWidth={1.7}/>
              </div>

              <div>
                <span>
                  {t("TOPICS MASTERED")}
                </span>

                <strong>
                  12
                </strong>

                <p>
                  {t("Keep expanding.")}
                </p>
              </div>

            </div>

          </div>

        </div>

        <p className="progress-illustration-note">{t("This panel is an illustration of the progress page. Your own numbers start the first time you answer a question, and they are never borrowed from anyone else.")}</p>

        {/* Journey */}

        <div className="progress-journey">

          <div className="journey-heading">

            <div>
              <span className="section-eyebrow">
                {t("EXAMPLE JOURNEY")}
              </span>

              <h3>{t("Small milestones.")}<span>{t("Real progress.")}</span>
              </h3>
            </div>

            <span className="journey-complete">{t("2 / 4 unlocked")}</span>

          </div>

          <div className="milestones">

            <div className="journey-line">
              <div className="journey-line-fill"></div>
            </div>

            {milestones.map((milestone, index) => (
              <div
                key={milestone.number}
                className={`milestone ${
                  milestone.unlocked
                    ? "milestone-unlocked"
                    : ""
                }`}
                style={{
                  transitionDelay: `${0.25 + index * 0.15}s`,
                }}
              >

                <div className="milestone-node">

                  <milestone.icon size={18} strokeWidth={1.8} aria-hidden="true" />

                </div>

                <div className="milestone-number">
                  {milestone.number}
                </div>

                <h4>
                  {t(milestone.title)}
                </h4>

                <p>
                  {t(milestone.description)}
                </p>

                <span className="milestone-status">
                  {milestone.unlocked
                    ? t("Unlocked")
                    : t("Locked")}
                </span>

              </div>
            ))}

          </div>

        </div>

        {/* Progress Cards */}

        <div className="progress-insights">

          <div className="progress-insight-card">

            <div className="insight-card-icon">
              ↑
            </div>

            <div>
              <span>
                {t("THIS MONTH")}
              </span>

              <h3>
                {t("You're improving.")}
              </h3>

              <p>
                {t("Your recall accuracy is higher than your previous month.")}
              </p>
            </div>

            <strong>
              +8.4%
            </strong>

          </div>

          <div className="progress-insight-card">

            <div className="insight-card-icon">
              <CircleDot size={16} strokeWidth={1.8} aria-hidden="true" />
            </div>

            <div>
              <span>
                {t("STUDY SMARTER")}
              </span>

              <h3>{t("12 min / day")}</h3>

              <p>
                {t("Your average daily recall time.")}
              </p>
            </div>

            <strong>
              {t("Optimal")}
            </strong>

          </div>

          <div className="progress-insight-card">

            <div className="insight-card-icon">
              <Lightbulb size={18} strokeWidth={1.7}/>
            </div>

            <div>
              <span>
                {t("NEXT GOAL")}
              </span>

              <h3>
                1,000 XP
              </h3>

              <p>
                {t("Reach the next Recall Level.")}
              </p>
            </div>

            <strong>
              68%
            </strong>

          </div>

        </div>

        {/* Bottom */}

        <div className="progress-bottom">
          <span>
            {t("Keep going.")}
          </span>

          <strong>
            {t("Your future self will thank you.")}
          </strong>
        </div>

      </div>
    

      <SectionScreen
        src="/landing/shot-progress.png"
        alt="Progress: recall accuracy, questions answered and subject performance."
      />
    </section>
  );
};

export default Progress;