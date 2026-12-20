import { useEffect, useState } from "react";
import { BrainCircuit } from "lucide-react";
import { Link } from "react-router-dom";
import { apiUrl } from "../lib/api";

type BlockOption = { block: string; count: number };

const Recall = () => {
  const [blocks, setBlocks] = useState<BlockOption[]>([]);
  const [block, setBlock] = useState("");

  // The blocks come from the questions this student's faculty actually has,
  // so the list never shows a block with nothing behind it.
  useEffect(() => {
    let cancelled = false;
    fetch(apiUrl("/api/recall/blocks"), { credentials: "include" })
      .then((response) => (response.ok ? response.json() : { blocks: [] }))
      .then((data) => {
        if (!cancelled && Array.isArray(data?.blocks)) setBlocks(data.blocks);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  const sessionHref = block
    ? `/recall/session?block=${encodeURIComponent(block)}`
    : "/recall/session";

  return (
    <div className="feature-page">
      <div className="feature-page-inner">
        <Link to="/dashboard" className="feature-back">
          ← Back to Dashboard
        </Link>

        <div className="feature-header">
          <span className="feature-eyebrow">RECALL ENGINE</span>

          <h1>
            Let's see what
            <br />
            you really remember.
          </h1>

          <p>
            Your Recall Engine will test your memory, understand your
            mistakes, and learn what you need to review next.
          </p>
        </div>

        <div className="recall-start-card">
          <div>
            <span className="feature-card-label">TODAY'S SESSION</span>

            <h2>Your personalized recall is ready.</h2>

            <p>
              This session will contain questions selected based on your
              current learning progress.
            </p>

            {blocks.length > 1 && (
              <label className="recall-block-filter">
                <span>Practise one block</span>
                <select
                  value={block}
                  onChange={(event) => setBlock(event.target.value)}
                >
                  <option value="">All blocks</option>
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
              Start Session →
            </Link>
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