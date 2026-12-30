import { useEffect, useRef, useState } from "react";
import { useLanguage } from "../lib/i18n";
import { Flame, Brain } from "lucide-react";
import { Link } from "react-router-dom";

import SectionScreen from "./landing/SectionScreen";
const DailyDose = () => {
  const { t } = useLanguage();
  const sectionRef = useRef<HTMLElement>(null);
  const [isVisible, setIsVisible] = useState(false);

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

  return (
    <section
      ref={sectionRef}
      className={`daily-dose-section ${
        isVisible ? "daily-dose-visible" : ""
      }`}
    >
      <div className="daily-dose-container">

        {/* Heading */}
        <div className="daily-dose-heading">
          <span className="section-eyebrow">
            {t("YOUR DAILY RECALL DOSE")}
          </span>

          <h2>
            {t("Small dose.")}
            <span>{t("Big difference.")}</span>
          </h2>

          <p>
            {t("You don't need hours every day.")}
            <br />
            {t("You need the right questions at the right time.")}
          </p>
        </div>

        {/* Main Content */}
        <div className="daily-dose-content">

          {/* Main Dose Card */}
          <div className="dose-main-card">

            <div className="dose-card-glow"></div>

            <div className="dose-card-top">
              <div>
                <span className="dose-label">
                  {t("TODAY'S DOSE")}
                </span>

                <h3>
                  {t("Ready to recall?")}
                </h3>
              </div>

              <div className="dose-status">
                <span className="status-dot"></span>
                {t("Daily")}
              </div>
            </div>

            {/* Progress */}
            <div className="dose-progress-area">

              <div className="progress-ring">

                <svg
                  viewBox="0 0 120 120"
                  className="progress-svg"
                >
                  <circle
                    className="progress-ring-bg"
                    cx="60"
                    cy="60"
                    r="50"
                  />

                  <circle
                    className="progress-ring-value"
                    cx="60"
                    cy="60"
                    r="50"
                  />
                </svg>

                <div className="progress-center">
                  <strong>0%</strong>
                  <span>{t("complete")}</span>
                </div>

              </div>

              <div className="dose-info">

                <div className="dose-stat">
                  <strong>10</strong>
                  <span>{t("Questions")}</span>
                </div>

                <div className="dose-divider"></div>

                <div className="dose-stat">
                  <strong>~10</strong>
                  <span>{t("Minutes")}</span>
                </div>

                <div className="dose-divider"></div>

                <div className="dose-stat">
                  <strong>+1</strong>
                  <span>{t("Streak")}</span>
                </div>

              </div>

            </div>

            <div className="dose-topics">

              <span>{t("Pharmacology")}</span>
              <span>{t("Mixed Recall")}</span>
              <span>{t("Exam Focus")}</span>

            </div>

            {/* Was a button with no handler; a link cannot fail. */}
            <Link to="/recall" className="dose-button">
              {t("Start Today's Dose")}
              <span>→</span>
            </Link>

          </div>

          {/* Side Cards */}
          <div className="dose-side">

            {/* Streak */}
            <div className="dose-mini-card streak-card">

              <div className="mini-card-icon">
                <Flame size={20} strokeWidth={1.8} aria-hidden="true" />
              </div>

              <div className="mini-card-content">
                <span>{t("Your streak")}</span>
                <strong>
                  0 <small>{t("days")}</small>
                </strong>
                <p>
                  {t("Start today and keep it going.")}
                </p>
              </div>

              <div className="mini-card-orbit"></div>

            </div>

            {/* Progress */}
            <div className="dose-mini-card progress-card">

              <div className="mini-card-icon progress-mini-icon">
                <Brain size={20} strokeWidth={1.8} aria-hidden="true" />
              </div>

              <div className="mini-card-content">
                <span>{t("Today's progress")}</span>

                <div className="mini-progress">
                  <div className="mini-progress-fill"></div>
                </div>

                <p>
                  {t("0 of 10 questions completed")}
                </p>
              </div>

            </div>

          </div>

        </div>

        {/* Bottom Message */}
        <div className="dose-bottom">
          <span>
            {t("A few minutes today.")}
          </span>

          <strong>
            {t("A stronger memory tomorrow.")}
          </strong>
        </div>

      </div>
    

      <SectionScreen
        src="/landing/shot-daily-dose.png"
        alt="The daily dose: the questions picked for today."
      />
    </section>
  );
};

export default DailyDose;