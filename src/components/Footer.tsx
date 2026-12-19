import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowUp, GraduationCap, HeartPulse, ShieldCheck } from "lucide-react";
import { useLanguage } from "../lib/i18n";

const Footer = () => {
  const { t } = useLanguage();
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
            <p className="footer-statement">{t("Egypt's First All-in-One AI-Powered Medical Learning Platform.")}<br />{t("Learn Smarter. Understand Deeper. Remember Longer.")}</p>
            <h3 className="footer-created">{t("Created by")}</h3>
            <a href="https://mariamnabilawad.vercel.app/" target="_blank" rel="noopener noreferrer" className="creator-name">Mariam Nabil Awad</a>
            <span className="footer-tagline">{t("Learn. Recall. Practice. Master.")}</span>
            <small className="footer-education-note">{t("Educational support only. RecallDose does not diagnose, prescribe, or replace clinical supervision or official university teaching.")}</small>
          </div>

          <nav className="footer-column" aria-label={t("Platform links")}>
            <h3>{t("Platform")}</h3>
            <Link to="/">{t("Home")}</Link>
            <Link to="/curriculum">{t("Egyptian medical curricula")}</Link>
            <Link to="/study-tools">{t("Study workspace")}</Link>
            <Link to="/upload-ocr">{t("Lecture upload & OCR")}</Link>
            <Link to="/question-resources">{t("Question resources")}</Link>
            <Link to="/ai-tutor">{t("Medical AI learning")}</Link>
            <Link to="/advanced-tutor">{t("Oral exam & lecture AI")}</Link>
          </nav>

          <nav className="footer-column" aria-label={t("Membership and payment links")}>
            <h3>{t("Plans & payments")}</h3>
            <Link to="/plans#plan-free">{t("Free plan")}</Link>
            <Link to="/plans#plan-plus">Student Plus <small className="footer-status">{t("Coming soon")}</small></Link>
            <Link to="/plans#plan-pro">Pro <small className="footer-status">{t("Coming soon")}</small></Link>
            <span>Fawry Plus <small className="footer-status">{t("Coming soon")}</small></span>
            <span>Orange Wallet <small className="footer-status">{t("Coming soon")}</small></span>
            <small className="footer-payments-note">{t("Paid checkout is not active. No payments are collected yet.")}</small>
          </nav>

          <nav className="footer-column" aria-label={t("Account and policies")}>
            <h3>{t("Account & policies")}</h3>
            <Link to="/login">{t("Log in")}</Link>
            <Link to="/register">{t("Create an account")}</Link>
            <Link to="/forgot-password">{t("Reset password")}</Link>
            <Link to="/terms">{t("Terms of use")}</Link>
            <Link to="/privacy">{t("Privacy policy")}</Link>
          </nav>

          <div className="footer-column creator-column">
            <p className="footer-description">{t("Your daily dose of medical recall. A focused learning workspace for medical and health-science students in Egypt.")}</p>
            <div className="footer-socials" aria-label={t("Platform commitments")}>
              <span><ShieldCheck size={14} /> {t("Study-first")}</span>
              <span><GraduationCap size={14} /> {t("Egypt-focused")}</span>
              <span><HeartPulse size={14} /> {t("Health-science learning")}</span>
            </div>
          </div>
        </div>

        <div className="footer-divider" />

        <div className="footer-bottom">
          <span>{t("©")} {new Date().getFullYear()} RecallDose. {t("All rights reserved.")}</span>
          <span className="footer-credit">{t("Learn Smarter. Understand Deeper. Remember Longer.")}</span>
          <a href="#top" className="footer-back-top">{t("Back to top")} <ArrowUp size={15} strokeWidth={1.8} aria-hidden="true" /></a>
        </div>
      </div>
    </footer>
  );
};

export default Footer;
