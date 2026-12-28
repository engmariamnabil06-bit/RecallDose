import { Link } from "react-router-dom";
import { useLanguage } from "../lib/i18n";

const NotFound = () => {
  const { t } = useLanguage();
  return (
  <main className="plans-page rd-notfound">
    <header className="plans-top">
      <Link to="/">{t("Back to RecallDose")}</Link>
      <Link to="/" className="plans-brand" aria-label="RecallDose home"><span>R</span> RECALLDOSE</Link>
    </header>
    <section className="plans-hero">
      <span className="plans-eyebrow">{t("PAGE NOT FOUND")}</span>
      <h1>{t("That page is not here.")}</h1>
      <p>{t("The link may be old, or the page may have moved. Your notes, recall sessions and mistake bank are untouched.")}</p>
      <p><Link to="/dashboard">{t("Go to your workspace")}</Link></p>
    </section>
  </main>
  );
};

export default NotFound;
