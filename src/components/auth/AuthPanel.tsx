import AppMast from "../AppMast";
import RdMark from "../RdMark";
import { LanguageToggle, useLanguage } from "../../lib/i18n";
import LoginForm from "./LoginForm";
import RegisterForm from "./RegisterForm";

/**
 * One panel, two halves: sign in on the left, create an account on the right.
 * The mark sits on the panel and each half keeps its own greeting and fields,
 * so a student who lands here can do either without leaving the page.
 */
export default function AuthPanel() {
  const { t } = useLanguage();

  return <div className="auth-page">
    <AppMast />

    <div className="auth-lang"><LanguageToggle /></div>

    <div className="auth-container auth-panel">
      <div className="auth-card auth-split">
        <div className="auth-card-mark" aria-hidden="true"><RdMark size={22} /></div>
        <div className="auth-split-cols">
          <div className="auth-panel-half auth-panel-half--login"><LoginForm embedded /></div>
          <div className="auth-panel-half auth-panel-half--signup"><RegisterForm embedded /></div>
        </div>
      </div>

      <div className="auth-creator">
        <span>{t("Created with curiosity by")}</span>
        <a href="https://mariamnabilawad.vercel.app/" target="_blank" rel="noopener noreferrer">Mariam Nabil Awad</a>
      </div>

      <p className="auth-footer">{t("Learn. Recall. Practice. Master.")}</p>
    </div>
  </div>;
}
