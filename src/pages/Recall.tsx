import { useEffect, useState } from "react";
import { BrainCircuit } from "lucide-react";
import { Link } from "react-router-dom";
import { apiUrl } from "../lib/api";
import { useLanguage } from "../lib/i18n";

const Recall = () => {
  const { t } = useLanguage();
  // null = not known yet, "" = known to be empty, anything else = set
  const [faculty, setFaculty] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    fetch(apiUrl("/api/auth/me"), { credentials: "include" })
      .then((response) => (response.ok ? response.json() : Promise.reject(new Error("profile unavailable"))))
      .then((data) => {
        if (!alive) return;
        setFaculty(typeof data?.faculty === "string" ? data.faculty : "");
      })
      .catch(() => {
        // Unknown is not the same as empty: leave the normal start button in place
        // and let the session itself explain anything missing.
      });
    return () => {
      alive = false;
    };
  }, []);

  const missingFaculty = faculty === "";

  return (
    <div className="feature-page">
      <div className="feature-page-inner">
        <Link to="/dashboard" className="feature-back">
          ← {t("Back to Dashboard")}
        </Link>

        <div className="feature-header">
          <span className="feature-eyebrow">{t(t("RECALL ENGINE"))}</span>

          <h1>{t(t("Let's see what you really remember."))}</h1>

          <p>{t(t("Your Recall Engine will test your memory, understand your mistakes, and learn what you need to review next."))}</p>
        </div>

        <div className="recall-start-card">
          <div>
            {missingFaculty ? (
              <>
                <span className="feature-card-label">{t(t("ONE THING FIRST"))}</span>

                <h2>{t(t("Add your faculty, then start."))}</h2>

                <p>{t(t("Your recall questions come from the subjects in your faculty. Set"))} <strong>{t("Faculty / program")}</strong> {t(t("in your profile, save it, and the session will start from there."))}</p>

                <Link to="/profile" className="feature-primary-button">
                  {t("Open my profile")} →
                </Link>
              </>
            ) : (
              <>
                <span className="feature-card-label">{t(t("TODAY'S SESSION"))}</span>

                <h2>{t(t("Your personalized recall is ready."))}</h2>

                <p>
                  This session will contain questions selected based on your
                  current learning progress.
                </p>

                <Link
                  to="/recall/session"
                  className="feature-primary-button"
                >
                  Start Session →
                </Link>
              </>
            )}
          </div>

          <div className="feature-card-visual">
            <span><BrainCircuit size={25} strokeWidth={1.7} aria-hidden="true" /></span>
          </div>
        </div>
      </div>
    </div>
  );
};

export default Recall;
