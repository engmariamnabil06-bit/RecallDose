import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { apiUrl } from "../lib/api";
import { useLanguage } from "../lib/i18n";

type AdminRouteProps = {
  children: React.ReactNode;
};

/**
 * Admin pages need more than a signed-in session: a student who guesses the
 * URL should land back in their own workspace instead of seeing the shell of
 * a page they cannot use. The API refuses them anyway; this keeps the screen
 * from pretending otherwise.
 */
const AdminRoute = ({ children }: AdminRouteProps) => {
  const { t } = useLanguage();
  const [state, setState] = useState<"checking" | "admin" | "student">("checking");

  useEffect(() => {
    let active = true;
    const checkSession = async () => {
      try {
        const response = await fetch(apiUrl("/api/auth/me"), {
          method: "GET",
          credentials: "include",
        });
        if (!response.ok) {
          if (active) setState("student");
          return;
        }
        const data = await response.json();
        const role = data?.user?.role;
        if (active) setState(role === "ADMIN" ? "admin" : "student");
      } catch (error) {
        console.error("ADMIN SESSION CHECK ERROR:", error);
        if (active) setState("student");
      }
    };
    checkSession();
    return () => { active = false; };
  }, []);

  if (state === "checking") {
    return (
      <div className="auth-page admin-denied">
        <div className="auth-container">
          <div className="auth-card">
            <div className="auth-welcome">
              <span className="auth-eyebrow">RECALLDOSE</span>
              <h1>{t("Checking your access...")}</h1>
              <p>{t("One moment.")}</p>
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (state === "student") {
    // A silent redirect looks like a broken link. Say what the page is and give
    // the student one obvious way back to their own workspace.
    return (
      <div className="auth-page admin-denied">
        <div className="auth-container">
          <div className="auth-card">
            <div className="auth-welcome">
              <span className="auth-eyebrow">RECALLDOSE</span>
              <h1>{t("This page is for admins.")}</h1>
              <p>
                You are signed in as a student, so the admin screens are closed
                to you. Your notes, recall sessions and mistake bank are
                untouched.
              </p>
              <Link to="/dashboard" className="feature-primary-button" style={{ marginTop: 18, alignSelf: "stretch", textAlign: "center", justifyContent: "center" }}>
                {t("Back to my dashboard")}
              </Link>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return <>{children}</>;
};

export default AdminRoute;
