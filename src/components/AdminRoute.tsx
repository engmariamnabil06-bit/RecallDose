import { useEffect, useState } from "react";
import { Navigate } from "react-router-dom";
import { apiUrl } from "../lib/api";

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
      <div className="auth-page">
        <div className="auth-container">
          <div className="auth-card">
            <div className="auth-welcome">
              <span className="auth-eyebrow">RECALLDOSE</span>
              <h1>Checking your access...</h1>
              <p>One moment.</p>
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (state === "student") {
    return <Navigate to="/dashboard" replace />;
  }

  return <>{children}</>;
};

export default AdminRoute;
