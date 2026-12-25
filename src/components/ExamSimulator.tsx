import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { Sparkles, Timer, Target, ChartNoAxesCombined, ArrowRight } from "lucide-react";

const ExamSimulator = () => {
  const sectionRef = useRef<HTMLElement>(null);
  const [isVisible, setIsVisible] = useState(false);

  useEffect(() => {
    const section = sectionRef.current;
    if (!section) return;

    const observer = new IntersectionObserver(
      ([entry]) => setIsVisible(entry.isIntersecting),
      { threshold: 0.15 },
    );

    observer.observe(section);
    return () => observer.disconnect();
  }, []);

  return (
    <section
      ref={sectionRef}
      className={"exam-section rd-exam-section " + (isVisible ? "exam-visible" : "")}
      id="exams"
    >
      <div className="exam-container">
        <div className="exam-heading rd-exam-heading">
          <span className="section-eyebrow">PRACTICE WITH PURPOSE</span>
          <h2>
            Prepare with a clearer
            <span>picture of your progress.</span>
          </h2>
          <p>
            Build practice around available questions and your study material.
            Review the result, then use what you missed to guide the next session.
          </p>
        </div>

        <div className="exam-preview rd-exam-preview">
          <div className="exam-preview-glow" />
          <div className="exam-header">
            <div className="exam-title-area">
              <div className="exam-icon">
                <Sparkles size={20} strokeWidth={1.8} aria-hidden="true" />
              </div>
              <div>
                <span>EXAM PRACTICE PREVIEW</span>
                <h3>Build your next practice set</h3>
              </div>
            </div>
            <div className="exam-live"><span /> READY TO START</div>
          </div>

          <div className="exam-body">
            <div className="exam-main-info">
              <span className="exam-category">YOUR TOPIC · YOUR STUDY CONTEXT</span>
              <h4>Choose what you need to strengthen.</h4>
              <p>
                Practise with MCQs, review explanations and use uploaded lecture
                material when you need a closer match to your course.
              </p>
              <div className="exam-tags">
                <span>Question practice</span>
                <span>Lecture-aware</span>
                <span>Review mistakes</span>
              </div>
            </div>

            <div className="exam-stats rd-exam-stats">
              <div className="exam-stat">
                <span className="exam-stat-icon"><Target size={17}/></span>
                <div><strong>Choose</strong><span>Your topic</span></div>
              </div>
              <div className="exam-stat">
                <span className="exam-stat-icon timer-icon"><Timer size={17}/></span>
                <div><strong>Timed</strong><span>Practice mode</span></div>
              </div>
              <div className="exam-stat">
                <span className="exam-stat-icon target-icon"><ChartNoAxesCombined size={17}/></span>
                <div><strong>Review</strong><span>Your performance</span></div>
              </div>
            </div>
          </div>

          <div className="exam-footer">
            <div className="exam-footer-info">
              <div className="exam-progress-mini"><span /></div>
              <p>Practise. Understand. <strong>Return stronger.</strong></p>
            </div>
            <Link className="exam-button" to="/exams">
              Start exam practice <ArrowRight size={17}/>
            </Link>
          </div>
        </div>

        <div className="exam-features">
          <div className="exam-feature">
            <div className="exam-feature-icon"><Timer size={20}/></div>
            <div><h3>Exam-style practice</h3><p>Build a focused session around your topic and selected difficulty.</p></div>
          </div>
          <div className="exam-feature">
            <div className="exam-feature-icon"><Target size={20}/></div>
            <div><h3>Lecture-aware preparation</h3><p>Provide a source lecture or past paper when you need to mirror its style.</p></div>
          </div>
          <div className="exam-feature">
            <div className="exam-feature-icon"><ChartNoAxesCombined size={20}/></div>
            <div><h3>Performance review</h3><p>Use your answers and mistakes to decide what deserves another look.</p></div>
          </div>
        </div>

        <div className="exam-bottom rd-exam-bottom">
          <span>Don't leave your weak spots until exam day.</span>
          <Link to="/review-schedule">Plan your next review <ArrowRight size={15}/></Link>
        </div>
      </div>
    </section>
  );
};

export default ExamSimulator;
