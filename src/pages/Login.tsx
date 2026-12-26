import { CircleAlert, Eye, EyeOff, LockKeyhole, Mail, Stethoscope } from "lucide-react";
import LoopLoader from "../components/LoopLoader";
import { FormEvent, useState } from "react";
import { Link, useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { apiUrl } from "../lib/api";
import { useLanguage, LanguageToggle } from "../lib/i18n";

const Login = () => {
  const { t } = useLanguage();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const nextPath = (() => { const raw = searchParams.get("next") || ""; return raw.startsWith("/") && !raw.startsWith("//") ? raw : "/dashboard"; })();
  const cameFromSession = searchParams.get("reason") === "session";
  const location = useLocation();
  const passwordReset = Boolean((location.state as { passwordReset?: boolean } | null)?.passwordReset);

  const [showPassword, setShowPassword] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");

  const [rememberMe, setRememberMe] = useState(false);

  const [errors, setErrors] = useState<Record<string, string>>({});
  const [isLoading, setIsLoading] = useState(false);

  const handleSubmit = async (
    event: FormEvent<HTMLFormElement>
  ) => {
    event.preventDefault();

    setErrors({});

    const newErrors: Record<string, string> = {};
    const cleanEmail = email.trim();

    if (!cleanEmail) {
      newErrors.email = t("Email address is required.");
    } else if (
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)
    ) {
      newErrors.email = t("Please enter a valid email address.");
    }

    if (!password) {
      newErrors.password = t("Password is required.");
    }

    if (Object.keys(newErrors).length > 0) {
      setErrors(newErrors);
      return;
    }

    setIsLoading(true);

    try {
      const response = await fetch(
        apiUrl("/api/auth/login"),
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          credentials: "include",
          body: JSON.stringify({
            email: cleanEmail,
            password,
          }),
        }
      );

      const data = await response.json();

      if (!response.ok) {
        throw new Error(
          data.message || t("Invalid email or password.")
        );
      }

      navigate(nextPath, {
        replace: true,
      });
    } catch (error) {
      console.error("LOGIN ERROR:", error);

      setErrors({
        general:
          error instanceof Error
            ? error.message
            : t("Something went wrong. Please try again."),
      });
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="auth-page">
      <div className="auth-stars" aria-hidden="true">
        <span className="auth-stars-layer auth-stars-near" />
        <span className="auth-stars-layer auth-stars-far" />
      </div>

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

        <div className="auth-card">

          <div className="auth-welcome">
            <span className="auth-eyebrow">
              {t("WELCOME BACK")}
            </span>

            <h1 aria-label={t("Hey, future doctor.")} aria-live="off">
              <span className="auth-typed-title">{t("Hey, future doctor.")}</span>
              <span className="auth-greeting-icon"><Stethoscope size={23} strokeWidth={1.7} aria-hidden="true" /></span>
            </h1>

            <p>
              {t("Ready for your next recall?")}
            </p>
          </div>

          <div className="auth-header">
            <h2>
              {t("Continue your")}{" "}
              <span>{t("medical journey.")}</span>
            </h2>

            <p>
              {t("Log in to keep building stronger memory, track your progress, and master what you learn.")}
            </p>
          </div>

          {passwordReset && <p className="form-success" role="status">{t("Your password was updated. Sign in with your new password.")}</p>}

          <form
            className="auth-form"
            onSubmit={handleSubmit}
            noValidate
          >

            <div className="form-group">
              <label htmlFor="loginEmail">
                {t("Email address")}
              </label>

              <div className="input-wrapper">
                <span className="input-icon">
                  <Mail size={17} aria-hidden="true" />
                </span>

                <input
                  id="loginEmail"
                  name="email"
                  type="email"
                  placeholder={t("you@example.com")}
                  value={email}
                  onChange={(event) =>
                    setEmail(event.target.value)
                  }
                  disabled={isLoading}
                  autoComplete="email"
                />
              </div>

              {cameFromSession && (
              <p className="auth-session-note" role="status">
                {t("Please sign in to open that page. You will go straight back to it.")}
              </p>
            )}
            {errors.email && (
                <small className="form-error">
                  {errors.email}
                </small>
              )}
            </div>

            <div className="form-group">

              <div className="password-label">
                <label htmlFor="loginPassword">
                  {t("Password")}
                </label>

                <Link to="/forgot-password">
                  {t("Forgot password?")}
                </Link>
              </div>

              <div className="input-wrapper">
                <span className="input-icon">
                  <LockKeyhole size={17} aria-hidden="true" />
                </span>

                <input
                  id="loginPassword"
                  name="password"
                  type={showPassword ? "text" : "password"}
                  placeholder={t("Enter your password")}
                  value={password}
                  onChange={(event) =>
                    setPassword(event.target.value)
                  }
                  disabled={isLoading}
                  autoComplete="current-password"
                />

                <button
                  type="button"
                  className="password-toggle"
                  onClick={() =>
                    setShowPassword((current) => !current)
                  }
                  aria-label={
                    showPassword
                      ? "Hide password"
                      : "Show password"
                  }
                  title={
                    showPassword
                      ? "Hide password"
                      : "Show password"
                  }
                >
                  {showPassword ? <EyeOff size={17} aria-hidden="true" /> : <Eye size={17} aria-hidden="true" />}
                </button>
              </div>

              {errors.password && (
                <small className="form-error">
                  {errors.password}
                </small>
              )}
            </div>

            <label className="remember-me">
              <input
                type="checkbox"
                checked={rememberMe}
                onChange={(event) =>
                  setRememberMe(event.target.checked)
                }
                disabled={isLoading}
              />

              <span>{t("Remember me")}</span>
            </label>

            {errors.general && (
              <div className="form-error">
                <CircleAlert size={17} aria-hidden="true" />

                <span>{errors.general}</span>
              </div>
            )}

            <button
              type="submit"
              className="auth-primary-button"
              disabled={isLoading}
            >
              {isLoading ? (
                <>
                  {t("Logging in...")}
                  <LoopLoader size={18} label="" className="rd-loop-inline" />
                </>
              ) : (
                <>
                  {t("Log in")}
                  <span>→</span>
                </>
              )}
            </button>

          </form>

          <div className="auth-divider">
            <span></span>
            <small>{t("OR")}</small>
            <span></span>
          </div>

          <div className="auth-switch">
            {t("Don't have an account?")}

            <Link to="/register">
              {t("Create one")}
            </Link>
          </div>

        </div>

        <div className="auth-creator">
          <span>
            {t("Created with curiosity by")}
          </span>

          <a
            href="https://mariamnabilawad.vercel.app/"
            target="_blank"
            rel="noopener noreferrer"
          >
            Mariam Nabil Awad
          </a>
        </div>

        <p className="auth-footer">
          {t("Your daily dose of medical recall.")}
        </p>

      </div>
    </div>
  );
};

export default Login;
