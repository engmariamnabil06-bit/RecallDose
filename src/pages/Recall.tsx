import { useEffect, useState } from "react";
import AppMast from "../components/AppMast";
import AppRail from "../components/AppRail";
import { BrainCircuit } from "lucide-react";
import { Link } from "react-router-dom";
import { apiUrl } from "../lib/api";
import { useLanguage } from "../lib/i18n";

const Recall = () => {
  const { t } = useLanguage();
  // null = not known yet, "" = known to be empty, anything else = set
  const [faculty, setFaculty] = useState<string | null>(null);

  // Blocks come from the questions this student's faculty actually holds, so
  // the list never offers a block with nothing behind it.
  const [blocks, setBlocks] = useState<{ block: string; count: number }[]>([]);
  const [block, setBlock] = useState("");

  useEffect(() => {
    let alive = true;
    fetch(apiUrl("/api/recall/blocks"), { credentials: "include" })
      .then((response) => (response.ok ? response.json() : { blocks: [] }))
      .then((data) => {
        if (alive && Array.isArray(data?.blocks)) setBlocks(data.blocks);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);

  const sessionHref = block
    ? `/recall/session?block=${encodeURIComponent(block)}`
    : "/recall/session";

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
    <div className="feature-page ed-shell">
      <><AppMast /><AppRail /></>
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
                  {t("This session will contain questions selected based on your current learning progress.")}
                </p>

                {blocks.length > 1 && (
                  <label className="recall-block-filter">
                    <span>{t("Practise one block")}</span>
                    <select value={block} onChange={(event) => setBlock(event.target.value)}>
                      <option value="">{t("All blocks")}</option>
                      {blocks.map((option) => (
                        <option key={option.block} value={option.block}>
                          {option.block} ({option.count})
                        </option>
                      ))}
                    </select>
                  </label>
                )}

                <Link
                  to={sessionHref}
                  className="feature-primary-button"
                >
                  {t("Start Session →")}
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
