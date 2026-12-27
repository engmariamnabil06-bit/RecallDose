import { useEffect, useRef, useState } from "react";
import AppMast from "../components/AppMast";
import RdMark from "../components/RdMark";
import { useLanguage, LanguageToggle } from "../lib/i18n";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { apiUrl } from "../lib/api";

/**
 * The page a confirmation link lands on.
 *
 * The token is spent once, in an effect, so reloading the page after a success
 * does not fail the student: the server answers the second time without error
 * and the page still sends her on to her dashboard.
 */
export default function VerifyEmail() {
  const { t } = useLanguage();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const token = searchParams.get("token") || "";
  const [state, setState] = useState<"working" | "done" | "failed">(token ? "working" : "failed");
  const [message, setMessage] = useState(
    token ? "" : "This confirmation link is missing its token. Open the link from your email, or ask for a new one from your profile."
  );
  const sent = useRef(false);

  useEffect(() => {
    if (!token || sent.current) return;
    sent.current = true;

    (async () => {
      try {
        const response = await fetch(apiUrl("/api/auth/verify-email"), {
          method: "POST",
          credentials: "include",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ token }),
        });
        const payload = await response.json().catch(() => ({}));
        if (!response.ok) {
          throw new Error(payload.message || "This confirmation link is invalid or has expired.");
        }
        setState("done");
      } catch (cause) {
        setState("failed");
        setMessage(cause instanceof Error ? cause.message : "Could not confirm this address. Please try again.");
      }
    })();
  }, [token]);

  return (
    <div className="auth-page">
      <AppMast />
      <div className="auth-lang"><LanguageToggle /></div>
      <div className="auth-container">
        <section className="auth-card forgot-card">
          <div className="auth-card-mark" aria-hidden="true"><RdMark size={22} /></div>
          <div className="forgot-icon" aria-hidden="true">✦</div>
          <header className="auth-header">
            <span className="auth-eyebrow">{t("EMAIL CONFIRMATION")}</span>
            <h1>
              {state === "done" ? t("You're confirmed.") : state === "working" ? t("Confirming your email...") : t("That link did not work.")}
            </h1>
            <p>
              {state === "done"
                ? t("Your address is confirmed and you are signed in. Your AI tutor and lecture uploads are open.")
                : state === "working"
                  ? t("One moment.")
                  : message}
            </p>
          </header>

          {state === "done" ? (
            <div className="auth-form">
              <button type="button" className="auth-primary-button" onClick={() => navigate("/dashboard", { replace: true })}>
                {t("Go to my dashboard")}
              </button>
            </div>
          ) : state === "failed" ? (
            <div className="auth-form">
              <p className="form-error" role="alert">{message}</p>
              <Link to="/login" className="auth-primary-button">{t("Back to login")}</Link>
            </div>
          ) : null}

          <div className="auth-switch">
            <Link to="/login">{t("Back to login")}</Link>
          </div>
        </section>
        <p className="auth-footer">{t("Your daily dose of medical recall.")}</p>
      </div>
    </div>
  );
}
