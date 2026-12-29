import { useState } from "react";
import { ArrowRight } from "lucide-react";
import { useLocation } from "react-router-dom";
import AppMast from "../AppMast";
import RdMark from "../RdMark";
import { LanguageToggle, useLanguage } from "../../lib/i18n";
import LoginForm from "./LoginForm";
import RegisterForm from "./RegisterForm";

/**
 * One stage, two panels. The brand panel and the form panel sit on opposite
 * halves and travel across when the state changes, and the elements inside the
 * arriving panel come in one after another. The card's height follows the form
 * that is showing, so the stage grows and shrinks with it instead of leaving a
 * block of empty card behind.
 */
export default function AuthPanel() {
  const { t } = useLanguage();
  const { pathname } = useLocation();
  const [mode, setMode] = useState<"login" | "signup">(
    pathname.startsWith("/register") ? "signup" : "login"
  );
  // The entrance runs when the visitor changes state, not on first paint, so a
  // freshly loaded page is never caught half-arrived.
  const [animate, setAnimate] = useState(false);
  const go = (next: "login" | "signup") => { setAnimate(true); setMode(next); };
  // The panel carries the site's own line, never a second copy of the form's
  // heading, and its button is the other half of the switch.
  const brand = mode === "login"
    ? { tagline: t("Learn. Recall. Practice. Master."), pill: t("Create account"), to: "signup" as const }
    : { tagline: t("Learn. Recall. Practice. Master."), pill: t("Sign in"), to: "login" as const };

  return <div className="auth-page">
    {/* The home page's starfield, carried onto the auth stage. It keeps moving in
        both themes; the light theme gets darker ink so it reads on white. */}
    <div className="auth-stars" aria-hidden="true">
      <span className="auth-stars-layer auth-stars-far" />
      <span className="auth-stars-layer auth-stars-near" />
    </div>
    <AppMast />

    <div className="auth-lang"><LanguageToggle /></div>

    <div className="auth-container auth-panel">
      <div className="auth-card auth-stage" data-mode={mode} data-anim={animate ? "on" : "off"}>
        {/* The diagonal sweep the reference is built around: one gradient block
            whose straight edge crosses the card, flipping direction with the
            state. It sits behind both panels. */}
        <span className="auth-stage-sweep" aria-hidden="true" />
        <div className="auth-stage-top">
          <div className="auth-card-mark" aria-hidden="true"><RdMark size={24} /></div>
          <div className="auth-lang-inline"><LanguageToggle /></div>
          <div className="auth-mobile-switch" role="tablist" aria-label={t("Log in or create an account")}>
            <button type="button" role="tab" aria-selected={mode === "login"} className={mode === "login" ? "is-active" : ""} onClick={() => go("login")}>{t("Log in")}</button>
            <button type="button" role="tab" aria-selected={mode === "signup"} className={mode === "signup" ? "is-active" : ""} onClick={() => go("signup")}>{t("Create account")}</button>
          </div>
        </div>

        <div className="auth-stage-body">
          <aside className="auth-stage-panel auth-stage-brand" aria-hidden={false}>
            <div className="auth-brand-inner" key={mode}>
              <p className="auth-brand-head">{brand.tagline}</p>
              <p className="auth-brand-line">{t("Egypt's first all-in-one AI-powered platform for medical students.")}</p>
              <button type="button" className="auth-brand-pill" onClick={() => go(brand.to)}>
                {brand.pill}
                <ArrowRight size={15} aria-hidden="true" />
              </button>
            </div>
          </aside>

          <div className="auth-stage-panel auth-stage-form">
            <div className="auth-form-inner" key={mode}>
              {mode === "login" ? <LoginForm embedded /> : <RegisterForm embedded />}
            </div>
          </div>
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
