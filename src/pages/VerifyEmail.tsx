import { useEffect, useRef, useState } from "react";
import AppMast from "../components/AppMast";
import RdMark from "../components/RdMark";
import { useLanguage, LanguageToggle } from "../lib/i18n";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { apiUrl } from "../lib/api";
import { KeyRound } from "lucide-react";

/**
 * The page a confirmation link lands on.
 *
 * The token is spent once, in an effect, so reloading the page after a success
 * does not fail the student: the server answers the second time without error
 * and the page still sends her on to her dashboard.
 *
 * Every word on the page is the site's own, in the language she is reading. The
 * server answers a bad token in English, so its text is never shown directly -
 * the page decides what to say and says it once.
 */
type ResendState = "idle" | "sending" | "sent" | "signin" | "throttled" | "unavailable" | "network";

export default function VerifyEmail() {
  const { t } = useLanguage();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const token = searchParams.get("token") || "";
  const missingToken = !token;
  const [state, setState] = useState<"working" | "done" | "failed">(token ? "working" : "failed");
  const sent = useRef(false);
  const [resend, setResend] = useState<ResendState>("idle");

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
        if (!response.ok) throw new Error("invalid");
        setState("done");
      } catch {
        setState("failed");
      }
    })();
  }, [token]);

  // Asks the server for a fresh confirmation email. The server only answers this
  // for a signed-in, unverified account, so a signed-out reader is told to sign in.
  async function requestNewLink() {
    setResend("sending");
    try {
      const response = await fetch(apiUrl("/api/auth/verification-email"), {
        method: "POST",
        credentials: "include",
      });
      if (response.ok) setResend("sent");
      else if (response.status === 401) setResend("signin");
      else if (response.status === 429) setResend("throttled");
      else setResend("unavailable");
    } catch {
      setResend("network");
    }
  }

  const resendMessage =
    resend === "sent" ? t("If your address is not confirmed yet, a new link is on its way. Check your inbox, and your spam folder too.")
    : resend === "signin" ? t("Sign in to ask for a new link.")
    : resend === "throttled" ? t("We just sent you a link. Wait a few minutes before asking for another one.")
    : resend === "unavailable" ? t("We could not send the link right now. Please try again in a few minutes.")
    : resend === "network" ? t("Check your connection and try again.")
    : "";

  const failureCopy = missingToken
    ? t("This confirmation link is missing its token. Open the link from your email, or ask for a new one from your profile.")
    : t("This confirmation link is invalid or has expired. Request a new one.");

  return (
    <div className="auth-page">
      <AppMast />
      <div className="auth-lang"><LanguageToggle /></div>
      <div className="auth-container">
        <section className="auth-card forgot-card">
          <div className="auth-card-mark" aria-hidden="true"><RdMark size={22} /></div>
          <div className="forgot-icon" aria-hidden="true"><KeyRound size={22} strokeWidth={1.7}/></div>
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
                  : failureCopy}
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
              <button
                type="button"
                className="auth-primary-button"
                onClick={requestNewLink}
                disabled={resend === "sending" || resend === "sent"}
                aria-busy={resend === "sending"}
              >
                {resend === "sending" ? t("Sending…") : t("Send me a new link")}
              </button>
              {resendMessage && (
                <p className={resend === "sent" ? "form-success" : "form-error"} role={resend === "sent" ? "status" : "alert"}>
                  {resendMessage}
                </p>
              )}
              <Link to="/login" className="auth-primary-button">{t("Back to login")}</Link>
            </div>
          ) : null}

          {state === "working" ? (
            <div className="auth-switch">
              <Link to="/login">{t("Back to login")}</Link>
            </div>
          ) : null}
        </section>
        <p className="auth-footer">{t("Your daily dose of medical recall.")}</p>
      </div>
    </div>
  );
}
