import { Link } from "react-router-dom";
import { useLanguage } from "../lib/i18n";
import "./contact-page.css";

/**
 * The 404 uses the same page shell as the contact page: header, one hero block,
 * token colours. It carries no page-specific theme overrides, so it paints the
 * light surface in the light theme and the dark one in the dark theme.
 */
const NotFound = () => {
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
          <span className="contact-eyebrow">{t("PAGE NOT FOUND")}</span>
          <h1>{t("That page is not here.")}</h1>
          <p>
            {t(
              "The link may be old, or the page may have moved. Your notes, recall sessions and mistake bank are untouched.",
            )}
          </p>
        </section>

        <div className="contact-actions">
          <Link to="/dashboard" className="contact-action">
            {t("Go to your workspace")}
          </Link>
          <Link to="/" className="contact-action secondary">
            {t("Back to RecallDose")}
          </Link>
        </div>
      </div>
    </main>
  );
};

export default NotFound;
