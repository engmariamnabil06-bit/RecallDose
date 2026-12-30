import { useEffect, useRef, useState } from "react";
import RdMark from "./RdMark";
import { Link } from "react-router-dom";
import { ArrowUp, ArrowUpRight, GraduationCap, HeartPulse, Mail, MessageCircle, ShieldCheck } from "lucide-react";
import { useLanguage } from "../lib/i18n";

/**
 * The site address, in one place.
 *
 * She is making a site email and will send it, and she asked us not to put her
 * personal Gmail on the page. So this stays empty for now: the footer shows the
 * mail icon and the label with no address, and no mailto. Filling this string is
 * the whole change - the address beside the label and the mailto link follow
 * from it, and nothing else in the footer has to be touched.
 */
const SITE_EMAIL = "recalldose@gmail.com";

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
              <span className="footer-logo-mark"><RdMark size={20} className="logo-loop" /></span>
              <span>RECALLDOSE</span>
            </Link>
            {/* Her layout and her words, 22 Dec: the statement, the tagline, then
                CREATED BY and the name, all in this column under the logo instead of
                standing alone on the far side of the footer. The old description
                paragraph is gone because she replaced it with these four lines. */}
            <p className="footer-statement"><strong>{t("More Than Studying. A Smarter Way to Learn.")}</strong><br />{t("An Egyptian-built, integrated medical learning platform designed for students across healthcare disciplines. Bringing together structured learning, exam practice, smart study tools, and academic progress tracking — all in one place to help students build deeper understanding, stronger recall, and greater confidence.")}</p>
            <p className="footer-education-note">{t("Proudly Built in Egypt. Designed for Future Healthcare Professionals.")}</p>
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
            <Link to="/contact">{t("Contact")}</Link>
          </nav>
        </div>

        {/* Two ways to reach her, side by side and equal. The number lives only in
            the link, never in the page text; the address is hers to publish. */}
        <div className="footer-contact-row">
          <span className="footer-contact-label">{t("Reach us")}</span>
          <div className="footer-contact">
            <a
              className="footer-contact-link"
              href="https://wa.me/201202873220?text=%D9%85%D8%B1%D8%AD%D8%A8%D8%A7%D8%8C%20%D8%B9%D9%86%D8%AF%D9%8A%20%D8%B3%D8%A4%D8%A7%D9%84%20%D8%B9%D9%86%20RecallDose"
              target="_blank"
              rel="noopener noreferrer"
            >
              <MessageCircle size={14} strokeWidth={1.9} aria-hidden="true" />
              <span>{t("Talk to us on WhatsApp")}</span>
            </a>
            {SITE_EMAIL ? (
              <a className="footer-contact-link" href={`mailto:${SITE_EMAIL}`}>
                <Mail size={14} strokeWidth={1.9} aria-hidden="true" />
                <span>{t("Send an email")}</span>
                <span className="footer-contact-address" dir="ltr">{SITE_EMAIL}</span>
              </a>
            ) : (
              <span className="footer-contact-link footer-contact-link--waiting">
                <Mail size={14} strokeWidth={1.9} aria-hidden="true" />
                <span>{t("Send an email")}</span>
              </span>
            )}
          </div>
        </div>

        <div className="footer-divider" />

        {/* The wordmark sits above the bottom bar, inside the measure, the way
            the reference has it: the whole word visible, nothing cut by the
            page edge. It carries no information, so it stays out of the
            accessibility tree. */}
        <div className="footer-wordmark" aria-hidden="true">
          <span>RECALLDOSE</span>
        </div>

        <div className="footer-bottom">
          <div className="footer-legal">
            <span>{t("©")} {new Date().getFullYear()} RecallDose. {t("All rights reserved.")}</span>
            <span className="footer-licence">
              {t("Anatomy illustrations by Servier Medical Art, licensed CC BY 4.0.")}
            </span>
            <span className="footer-credit">{t("Learn Smarter. Understand Deeper. Remember Longer.")}</span>
          </div>
          <a href="#top" className="footer-back-top">{t("Back to top")} <ArrowUp size={15} strokeWidth={1.8} aria-hidden="true" /></a>
        </div>
      </div>

    </footer>
  );
};

export default Footer;
