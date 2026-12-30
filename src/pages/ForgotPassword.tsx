import { FormEvent, useEffect, useState } from "react";
import AppMast from "../components/AppMast";
import RdMark from "../components/RdMark";
import { useLanguage, LanguageToggle } from "../lib/i18n";
import { Link } from "react-router-dom";
import { apiUrl } from "../lib/api";
import { apiMessage } from "../lib/apiMessage";
import { KeyRound } from "lucide-react";

export default function ForgotPassword() {
  const { t } = useLanguage();
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [developmentResetUrl, setDevelopmentResetUrl] = useState("");
  // Whether password mail can be sent at all. Service-wide and address-free, so
  // showing it tells a student nothing about whether their own account exists.
  const [mailDown, setMailDown] = useState(false);

  useEffect(() => {
    let alive = true;
    fetch(apiUrl("/api/auth/email-status"), { credentials: "include" })
      .then(async (response) => (response.ok ? response.json() : null))
      .then((data) => { if (alive && data?.passwordResetEmail === "unavailable") setMailDown(true); })
      .catch(() => undefined);
    return () => { alive = false; };
  }, []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    setMessage("");
    setDevelopmentResetUrl("");

    try {
      const response = await fetch(apiUrl("/api/auth/forgot-password"), {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: email.trim() }),
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) {
        // The server says recovery is not configured or the provider refused:
        // switch to the route that works instead of leaving a dead end.
        if (typeof payload?.code === "string" && payload.code === "auth.password_recovery_is_temporarily_unavailable") setMailDown(true);
        throw new Error(apiMessage(payload, t, "Could not request a password reset."));
      }
      setMessage(apiMessage(payload, t, "Check your inbox for password recovery instructions."));
      if (typeof payload.developmentResetUrl === "string") {
        setDevelopmentResetUrl(payload.developmentResetUrl);
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : t("Something went wrong. Please try again."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="auth-page">
      <AppMast />

      {/* The switch belongs on every screen, not only inside the app: a student
          who cannot read English has to be able to change it before signing in. */}
      <div className="auth-lang"><LanguageToggle /></div>
      <div className="auth-container">

        <section className="auth-card forgot-card">
          <div className="auth-card-mark" aria-hidden="true"><RdMark size={22} /></div>
          <div className="forgot-icon" aria-hidden="true"><KeyRound size={22} strokeWidth={1.7}/></div>
          <header className="auth-header">
            <span className="auth-eyebrow">{t("ACCOUNT RECOVERY")}</span>
            <h1>{t("Forgot your")} <span>{t("password?")}</span></h1>
            <p>{t("Enter the email address linked to your account. We will send a secure reset link if an account matches.")}</p>
          </header>

          <form className="auth-form" onSubmit={submit}>
            <div className="form-group">
              <label htmlFor="forgotEmail">{t("Email address")}</label>
              <input
                id="forgotEmail"
                name="email"
                type="email"
                placeholder={t("you@example.com")}
                autoComplete="email"
                required
                maxLength={254}
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                disabled={busy}
              />
            </div>

            {mailDown && (
              <div className="form-error" role="status">
                <p>{t("Password reset emails cannot be sent right now. Send a message to the platform owner and she will send you a one-time reset link.")}</p>
                <Link to="/contact" className="forgot-owner-link">{t("Message the owner")}</Link>
              </div>
            )}

            {error && <p className="form-error" role="alert">{error}</p>}
            {message && <p className="form-success" role="status">{message}</p>}
            {developmentResetUrl && (
              <div className="dev-reset-link">
                <strong>{t("Local development link")}</strong>
                <p>{t("Email delivery is not configured in development. Open this one-time link to test the reset flow:")}</p>
                <a href={developmentResetUrl}>{t("Open password reset page")}</a>
              </div>
            )}

            {!mailDown && (
              <button type="submit" className="auth-primary-button" disabled={busy || !email.trim()}>
                {busy ? t("Sending…") : t("Send reset link")}
              </button>
            )}
          </form>

          <div className="auth-switch">
            {t("Remember your password?")} <Link to="/login">{t("Back to login")}</Link>
          </div>
        </section>

        <p className="auth-footer">{t("Your daily dose of medical recall.")}</p>
      </div>
    </div>
  );
}
