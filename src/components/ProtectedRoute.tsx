import { useEffect, useState } from "react";
import { Navigate, useLocation } from "react-router-dom";
import { apiUrl } from "../lib/api";
import LoopLoader from "./LoopLoader";
import RdMark from "./RdMark";

type User = {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  role: string;
  emailVerified: boolean;
  sessionId: string;
};

type ProtectedRouteProps = {
  children: React.ReactNode;
};

const ProtectedRoute = ({
  children,
}: ProtectedRouteProps) => {
  const location = useLocation();
  const [user, setUser] = useState<User | null>(null);
  const [isChecking, setIsChecking] = useState(true);
  // A session check usually finishes in a few milliseconds. Showing a full page of
  // prose for that moment is what made every page look like it was loading; the
  // quiet placeholder appears only when the check is actually slow.
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    const timer = window.setTimeout(() => setSlow(true), 400);
    return () => window.clearTimeout(timer);
  }, []);

  useEffect(() => {
    const checkSession = async () => {
      try {
        const response = await fetch(
          apiUrl("/api/auth/me"),
          {
            method: "GET",
            credentials: "include",
          }
        );

        if (!response.ok) {
          setUser(null);
          return;
        }

        const data = await response.json();

        setUser(data.user);
      } catch (error) {
        console.error(
          "SESSION CHECK ERROR:",
          error
        );

        setUser(null);
      } finally {
        setIsChecking(false);
      }
    };

    checkSession();
  }, []);

  if (isChecking && !slow) {
    return <div className="route-checking" aria-hidden="true" />;
  }

  if (isChecking) {
    return (
      <div className="route-loading">
        <span className="route-mark-tile"><RdMark size={30} className="route-mark" /></span>
        <LoopLoader size={96} label="RecallDose" />
      </div>
    );
  }

  if (!user) {
    // Say why, and remember where the student was going. A silent bounce to the
    // login screen is what makes a working page look broken.
    const next = `${location.pathname}${location.search}`;
    return <Navigate to={`/login?next=${encodeURIComponent(next)}&reason=session`} replace />;
  }

  return <>{children}</>;
};

export default ProtectedRoute;