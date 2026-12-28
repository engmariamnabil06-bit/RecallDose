import { Link } from "react-router-dom";
import { Mail, MessageCircle } from "lucide-react";
import { useLanguage } from "../lib/i18n";
import "./contact-page.css";

/**
 * The site address lives in one place, the same string the footer uses.
 * Her personal Gmail never appears on a public page.
 */
const SITE_EMAIL = "recalldose@gmail.com";
const WHATSAPP_URL =
  "https://wa.me/201202873220?text=%D9%85%D8%B1%D8%AD%D8%A8%D8%A7%D8%8C%20%D8%B9%D9%86%D8%AF%D9%8A%20%D8%B3%D8%A4%D8%A7%D9%84%20%D8%B9%D9%86%20RecallDose";

const ContactPage = () => {
  const { t } = useLanguage();

  return (
    <main className="contact-page">
      <header className="contact-top">
        <Link to="/">{t("Back to RecallDose")}</Link>
        <Link to="/" className="contact-brand" aria-label="RecallDose home">
          <span>R</span> RECALLDOSE
        </Link>
      </header>

      <div className="contact-body">
      <section className="contact-hero">
        <span className="contact-eyebrow">{t("CONTACT")}</span>
        <h1>{t("Talk to us.")}</h1>
        <p>
          {t(
            "A page that is not working, a question that was marked wrong, or a feature you want. Write in Arabic or English, whichever is easier.",
          )}
        </p>
      </section>

      <div className="contact-grid">
        <a className="contact-card" href={`mailto:${SITE_EMAIL}`}>
          <span className="contact-icon">
            <Mail size={17} strokeWidth={1.8} aria-hidden="true" />
          </span>
          <span className="contact-card-label">{t("Send an email")}</span>
          <strong dir="ltr">{SITE_EMAIL}</strong>
        </a>
        <a className="contact-card" href={WHATSAPP_URL} target="_blank" rel="noopener noreferrer">
          <span className="contact-icon">
            <MessageCircle size={17} strokeWidth={1.8} aria-hidden="true" />
          </span>
          <span className="contact-card-label">{t("Talk to us on WhatsApp")}</span>
          <strong>{t("Opens WhatsApp with a message ready")}</strong>
        </a>
      </div>

      <p className="contact-note">
        {t(
          "If you are writing about a problem, tell us which page it was on and what you expected to happen.",
        )}
      </p>
      </div>
    </main>
  );
};

export default ContactPage;
