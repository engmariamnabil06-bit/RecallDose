import { useEffect, useRef, useState } from "react";
import { useLanguage } from "../lib/i18n";
import { Sparkles, Timer, Target, ChartNoAxesCombined } from "lucide-react";
import { Link } from "react-router-dom";

const ExamSimulator = () => {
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
      className={`exam-section ${
        isVisible ? "exam-visible" : ""
      }`}
      id="exams"
    >
      <div className="exam-container">

        {/* Heading */}
        <div className="exam-heading">
          <span className="section-eyebrow">
            {t("EXAM SIMULATOR")}
          </span>

          <h2>
            {t("Practice like")}
            <span>{t("it's the real thing.")}</span>
          </h2>

          <p>
            {t("Test your knowledge under pressure.")}
            <br />
            {t("Build confidence before the real exam.")}
          </p>
        </div>

        {/* Main Exam Preview */}
        <div className="exam-preview">

          <div className="exam-preview-glow"></div>

          {/* Header */}
          <div className="exam-header">

            <div className="exam-title-area">
              <div className="exam-icon">
                <Sparkles size={20} strokeWidth={1.8} aria-hidden="true" />
              </div>

              <div>
                <span>{t("MOCK EXAM")}</span>

                <h3>
                  {t("Pharmacology")}
                </h3>
              </div>
            </div>

            <div className="exam-live">
              <span></span>
              {t("Ready")}
            </div>

          </div>

          {/* Exam Body */}
          <div className="exam-body">

            {/* Main Info */}
            <div className="exam-main-info">

              <span className="exam-category">
                {t("CARDIOVASCULAR SYSTEM")}
              </span>

              <h4>
                {t("Test your understanding.")}
              </h4>

              <p>
                {t("designed to challenge your recall, reasoning, and clinical thinking.")}
              </p>

              <div className="exam-tags">
                <span>MCQ</span>
                <span>{t("Clinical Cases")}</span>
                <span>{t("Exam Mode")}</span>
              </div>

            </div>

            {/* Stats */}
            <div className="exam-stats">

              <div className="exam-stat">
                <span className="exam-stat-icon">
                  ?
                </span>

                <div>
                  <strong>20</strong>
                  <span>{t("Questions")}</span>
                </div>
              </div>

              <div className="exam-stat">
                <span className="exam-stat-icon timer-icon">
                  ⏱
                </span>

                <div>
                  <strong>30</strong>
                  <span>{t("Minutes")}</span>
                </div>
              </div>

              <div className="exam-stat">
                <span className="exam-stat-icon target-icon">
                  ◉
                </span>

                <div>
                  <strong>3</strong>
                  <span>{t("Difficulty levels")}</span>
                </div>
              </div>

            </div>

          </div>

          {/* Footer */}
          <div className="exam-footer">

            <div className="exam-footer-info">
              <div className="exam-progress-mini">
                <span></span>
              </div>

              <p>
                {t("Simulate the pressure.")}
                <strong> {t("Master the recall.")}</strong>
              </p>
            </div>

            {/* This was a button with no handler, so on the live site it did nothing. */}
            <Link to="/exams" className="exam-button">
              {t("Start Exam")}
              <span>→</span>
            </Link>

          </div>

        </div>

        {/* Feature Cards */}
        <div className="exam-features">

          <div className="exam-feature">
            <div className="exam-feature-icon">
              <Timer size={20} strokeWidth={1.8} aria-hidden="true" />
            </div>

            <div>
              <h3>{t("Timed Exams")}</h3>

              <p>
                {t("Practice managing your time just like the real exam.")}
              </p>
            </div>
          </div>

          <div className="exam-feature">
            <div className="exam-feature-icon">
              <Target size={20} strokeWidth={1.8} aria-hidden="true" />
            </div>

            <div>
              <h3>{t("Exam Style")}</h3>

              <p>
                {t("MCQs and clinical cases built around active recall.")}
              </p>
            </div>
          </div>

          <div className="exam-feature">
            <div className="exam-feature-icon">
              <ChartNoAxesCombined size={20} strokeWidth={1.8} aria-hidden="true" />
            </div>

            <div>
              <h3>{t("Performance Analysis")}</h3>

              <p>
                {t("Know exactly where you are strong and where you need work.")}
              </p>
            </div>
          </div>

        </div>

        {/* Bottom */}
        <div className="exam-bottom">
          <span>
            {t("Don't wait for the exam to find your weak spots.")}
          </span>

          <strong>
            {t("Find them here.")}
          </strong>
        </div>

      </div>
    </section>
  );
};

export default ExamSimulator;