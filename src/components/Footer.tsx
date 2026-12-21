import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowUp, ArrowUpRight, GraduationCap, HeartPulse, ShieldCheck } from "lucide-react";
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
            {/* Her layout and her words, 22 Dec: the statement, the tagline, then
                CREATED BY and the name, all in this column under the logo instead of
                standing alone on the far side of the footer. The old description
                paragraph is gone because she replaced it with these four lines. */}
            <p className="footer-statement">{t("Egypt's First All-in-One AI-Powered Medical Learning Platform.")}<br />{t("Learn Smarter. Understand Deeper. Remember Longer.")}</p>
            <h3 className="footer-created">{t("Created by")}</h3>
            {/* Her name is a link to her portfolio, and it has to look like one: the
                whole name is the hit area, the arrow rides on the same line, and it
                opens in a new tab so a visitor never leaves the product by accident. */}
            <a
              href="https://mariamnabilawad.vercel.app/"
              target="_blank"
              rel="noopener noreferrer"
              className="creator-name"
            >
              <span>Mariam Nabil Awad</span>
              <ArrowUpRight size={14} strokeWidth={2} aria-hidden="true" />
            </a>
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
            <Link to="/plans">{t("Plans & membership")}</Link>
            <small className="footer-payments-note">{t("Paid plans are not open yet. No payments are collected.")}</small>
          </nav>

          <nav className="footer-column" aria-label={t("Account and policies")}>
            <h3>{t("Account & policies")}</h3>
            <Link to="/login">{t("Log in")}</Link>
            <Link to="/register">{t("Create an account")}</Link>
            <Link to="/forgot-password">{t("Reset password")}</Link>
            <Link to="/terms">{t("Terms of use")}</Link>
            <Link to="/privacy">{t("Privacy policy")}</Link>
          </nav>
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
