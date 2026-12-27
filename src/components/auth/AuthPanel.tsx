import { useState } from "react";
import { useLocation } from "react-router-dom";
import AppMast from "../AppMast";
import RdMark from "../RdMark";
import { LanguageToggle, useLanguage } from "../../lib/i18n";
import LoginForm from "./LoginForm";
import RegisterForm from "./RegisterForm";

/**
 * One panel, two halves. The left half is a pitch, not a form: a heading, one
 * line and a pill that switches the right half over. The right half holds a
 * single form at a time, driven by the same state on every width, so a phone
 * and a desktop never disagree about which form is showing.
 */
export default function AuthPanel() {
  const { t } = useLanguage();
  const { pathname } = useLocation();
  const [mode, setMode] = useState<"login" | "signup">(
    pathname.startsWith("/register") ? "signup" : "login"
  );

  const pitch = mode === "signup"
    ? {
        head: t("WELCOME BACK!"),
        line: t("Already a member? Log in with your credentials."),
        pill: t("Sign In"),
        to: "login" as const,
      }
    : {
        head: t("LOGIN"),
        line: t("Pick up where you left off."),
        pill: t("Create Account"),
        to: "signup" as const,
      };

  return <div className="auth-page">
    <AppMast />

    <div className="auth-lang"><LanguageToggle /></div>

    <div className="auth-container auth-panel">
      <div className="auth-card auth-split">
        <div className="auth-card-mark" aria-hidden="true"><RdMark size={22} /></div>
        <div className="auth-lang-inline"><LanguageToggle /></div>
        <div className="auth-mobile-switch" role="tablist" aria-label={t("Log in or create an account")}>
          <button type="button" role="tab" aria-selected={mode === "login"} className={mode === "login" ? "is-active" : ""} onClick={() => setMode("login")}>{t("Log in")}</button>
          <button type="button" role="tab" aria-selected={mode === "signup"} className={mode === "signup" ? "is-active" : ""} onClick={() => setMode("signup")}>{t("Create account")}</button>
        </div>

        <div className="auth-split-cols" data-mode={mode}>
          <aside className="auth-panel-half auth-panel-half--pitch">
            <div className="auth-pitch-body" key={mode}>
              <p className="auth-pitch-head">{pitch.head}</p>
              <p className="auth-pitch-line">{pitch.line}</p>
              <button type="button" className="auth-pitch-pill" onClick={() => setMode(pitch.to)}>
                {pitch.pill}
                <span aria-hidden="true">→</span>
              </button>
            </div>
          </aside>

          <div className="auth-panel-half auth-panel-half--form">
            {mode === "login" ? <LoginForm embedded /> : <RegisterForm embedded />}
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
