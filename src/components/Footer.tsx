import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowUp, Code2, GraduationCap, HeartPulse, ShieldCheck } from "lucide-react";

const Footer = () => {
  const footerRef = useRef<HTMLElement>(null);
  const [isVisible, setIsVisible] = useState(false);

  useEffect(() => {
    const footer = footerRef.current;
    if (!footer) return;
    const observer = new IntersectionObserver(
      ([entry]) => setIsVisible(entry.isIntersecting),
      { threshold: 0.12 },
    );
    observer.observe(footer);
    return () => observer.disconnect();
  }, []);

  return (
    <footer ref={footerRef} className={`footer ${isVisible ? "footer-visible" : ""}`}>
      <div className="footer-container">
        <div className="footer-main">
          <div className="footer-brand">
            <Link to="/" className="footer-logo">
              <span className="footer-logo-mark">R</span>
              <span>RECALLDOSE</span>
            </Link>
            <p>Your daily dose of medical recall. A focused learning workspace for medical and health-science students in Egypt.</p>
            <span className="footer-tagline">Learn. Recall. Practice. Master.</span>
            <small className="footer-education-note">Educational support only. RecallDose does not diagnose, prescribe, or replace clinical supervision or official university teaching.</small>
            <div className="footer-socials" aria-label="Platform commitments">
              <span><ShieldCheck size={14} /> Study-first</span>
              <span><GraduationCap size={14} /> Egypt-focused</span>
              <span><HeartPulse size={14} /> Health-science learning</span>
            </div>
          </div>

          <nav className="footer-column" aria-label="Platform links">
            <h3>Platform</h3>
            <Link to="/">Home</Link>
            <Link to="/curriculum">Egyptian medical curricula</Link>
            <Link to="/study-tools">Study workspace</Link>
            <Link to="/upload-ocr">Lecture upload & OCR</Link>
            <Link to="/question-resources">Question resources</Link>
            <Link to="/ai-tutor">Medical AI learning</Link>
            <Link to="/advanced-tutor">Oral exam & lecture AI</Link>
          </nav>

          <nav className="footer-column" aria-label="Membership and payment links">
            <h3>Plans & payments</h3>
            <Link to="/plans#plan-free">Free plan</Link>
            <Link to="/plans#plan-plus">Student Plus <small className="footer-status">Coming soon</small></Link>
            <Link to="/plans#plan-pro">Pro <small className="footer-status">Coming soon</small></Link>
            <span>Fawry Plus <small className="footer-status">Coming soon</small></span>
            <span>Orange Wallet <small className="footer-status">Coming soon</small></span>
            <small className="footer-payments-note">Paid checkout is not active. No payments are collected yet.</small>
          </nav>

          <nav className="footer-column" aria-label="Account and policies">
            <h3>Account & policies</h3>
            <Link to="/login">Log in</Link>
            <Link to="/register">Create an account</Link>
            <Link to="/forgot-password">Reset password</Link>
            <Link to="/terms">Terms of use</Link>
            <Link to="/privacy">Privacy policy</Link>
          </nav>

          <div className="footer-column creator-column">
            <h3>Created by</h3>
            <a href="https://mariamnabilawad.vercel.app/" target="_blank" rel="noopener noreferrer" className="creator-name">Mariam Nabil Awad</a>
            <p>Designed & developed with curiosity, code, and a student-first mindset.</p>
            <div className="footer-creator-links">
              <a href="https://mariamnabilawad.vercel.app/" target="_blank" rel="noopener noreferrer"><Code2 size={13} /> Developer portfolio</a>
              <a href="https://github.com/engmariamnabil06-bit/RecallDose" target="_blank" rel="noopener noreferrer">RecallDose on GitHub</a>
              <a href="https://github.com/engmariamnabil06-bit/RecallDose/issues" target="_blank" rel="noopener noreferrer">Report a technical issue</a>
            </div>
          </div>
        </div>

        <div className="footer-divider" />

        <div className="footer-bottom">
          <span>© {new Date().getFullYear()} RecallDose. All rights reserved.</span>
          <span className="footer-credit">Built for learning in Egypt · <Link to="/terms">Terms</Link> · <Link to="/privacy">Privacy</Link></span>
          <a href="#top" className="footer-back-top">Back to top <ArrowUp size={15} strokeWidth={1.8} aria-hidden="true" /></a>
        </div>
      </div>
    </footer>
  );
};

export default Footer;
