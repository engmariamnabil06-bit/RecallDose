import { FormEvent, useEffect, useState } from "react";
import { useLanguage, LanguageToggle } from "../lib/i18n";
import { Link } from "react-router-dom";
import { apiUrl } from "../lib/api";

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
      if (!response.ok) throw new Error(payload.message || "Could not request a password reset.");
      setMessage(payload.message || "Check your inbox for password recovery instructions.");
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
      <div className="auth-glow auth-glow-purple"></div>
      <div className="auth-glow auth-glow-blue"></div>

      {/* The switch belongs on every screen, not only inside the app: a student
          who cannot read English has to be able to change it before signing in. */}
      <div className="auth-lang"><LanguageToggle /></div>
      <div className="auth-container">
        <Link to="/" className="auth-logo">
          <span className="auth-logo-mark" aria-hidden="true"><svg viewBox="4 6 16 12" width="22" height="17" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round"><path d="M4 12 C4 6 10 6 12 12 C14 18 20 18 20 12 C20 6 14 6 12 12 C10 18 4 18 4 12 Z" /></svg></span>
          <span>RECALLDOSE</span>
        </Link>

        <section className="auth-card forgot-card">
          <div className="forgot-icon" aria-hidden="true">✦</div>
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
              <p className="form-error" role="status">
                {t("Password reset emails cannot be sent right now. Nothing on your account changed. Please try again in a few minutes.")}
              </p>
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

            <button type="submit" className="auth-primary-button" disabled={busy || !email.trim()}>
              {busy ? t("Sending…") : t("Send reset link")}
            </button>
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
