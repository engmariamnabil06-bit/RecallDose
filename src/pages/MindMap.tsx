import { useCallback, useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import "../styles/mindmap.css";
import AppMast from "../components/AppMast";
import AppRail from "../components/AppRail";
import MindMapGraph, { branchChildren, type MapSpec } from "../components/MindMapGraph";
import { useLanguage } from "../lib/i18n";

type MapRow = { id: string; title: string; lecture: string | null; sourceFileId?: string | null; map: MapSpec };

const api = (path: string) => `${(import.meta as unknown as { env: Record<string, string> }).env.VITE_API_URL ?? ""}${path}`;

/** The row is on every state of this page, including the empty ones. */
function Shell({ children }: { children: React.ReactNode }) {
  return <div className="ed-shell mm-shell"><><AppMast /><AppRail /></>{children}</div>;
}

export default function MindMap() {
  const { t, tn, isArabic } = useLanguage();
  const { id } = useParams();
  const [row, setRow] = useState<MapRow | null>(null);
  const [error, setError] = useState("");
  const [selected, setSelected] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let alive = true;
    (async () => {
      const response = await fetch(api(`/api/mindmaps/${id}`), { credentials: "include" });
      const body = await response.json().catch(() => ({}));
      if (!alive) return;
      if (!response.ok) { setError(body.message ?? t("That map does not exist.")); return; }
      setRow(body);
    })();
    return () => { alive = false; };
  }, [id, t]);

  /**
   * A map stored before the drawing existed has a centre and branches but no
   * ideas hanging off them, so it would still read as a list. Rebuilding asks
   * the same lecture for the same branches with their child ideas; nothing
   * outside the lecture is allowed in, exactly as on the first build.
   */
  const rebuild = useCallback(async () => {
    if (!row?.sourceFileId || busy) return;
    setBusy(true);
    setError("");
    try {
      const response = await fetch(api("/api/mindmaps"), {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ fileId: row.sourceFileId, rebuild: true }),
      });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(body.message ?? t("The map could not be built right now."));
      setRow((current) => (current ? { ...current, map: body.map, id: body.id ?? current.id } : current));
      setSelected(null);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : t("The map could not be built right now."));
    } finally {
      setBusy(false);
    }
  }, [busy, row?.sourceFileId, t]);

  if (error && !row) {
    return (
      <Shell>
        <main className="mm-page">
          <p>{error}</p>
        </main>
      </Shell>
    );
  }
  if (!row) {
    return (
      <Shell>
        <main className="mm-page">
          <p>{t("Building your map…")}</p>
        </main>
      </Shell>
    );
  }

  const branches = row.map.branches ?? [];
  const drawn = branches.some((branch) => (branch.nodes?.length ?? 0) > 0);
  const active = selected !== null ? branches[selected] : null;

  return (
    <Shell>
      <main className="mm-page mm-page--map">
        <div className="mm-head">
          <h1>{row.map.title || row.title}</h1>
          <p>{t("One page from your lecture")} · <bdi>{row.lecture ?? ""}</bdi></p>
        </div>

        <MindMapGraph
          spec={{ ...row.map, branches }}
          isArabic={isArabic}
          selected={selected}
          onSelect={setSelected}
          labels={{
            png: t("Download PNG"),
            svg: t("Download SVG"),
            hint: t("Tap a branch to read what it says"),
          }}
        />

        {active ? (
          <section className="mm-detail" aria-live="polite">
            <div className="mm-detail-head">
              <h2>{active.heading}</h2>
              <button type="button" className="mm-detail-close" onClick={() => setSelected(null)} aria-label={t("Close")}>×</button>
            </div>
            <p>{active.body}</p>
            {active.drugs?.length ? (
              <div className="mm-tags mm-tags--drugs">{active.drugs.map((drug, index) => <span key={index}>{drug}</span>)}</div>
            ) : null}
            {active.tags?.length ? (
              <div className="mm-tags">{active.tags.map((tag, index) => <span key={index}>{tag}</span>)}</div>
            ) : null}
            {active.lines?.length === 2 ? (
              <p className="mm-detail-source">{tn("Lecture lines {a}–{b}", { a: active.lines[0], b: active.lines[1] })}</p>
            ) : null}
          </section>
        ) : (
          <p className="mm-hint">{t("Every branch above comes from your own lecture. Tap one to read it.")}</p>
        )}

        {error ? <p className="mm-error">{error}</p> : null}

        <div className="mm-foot">
          <p className="mm-note">{t("This map was written by the AI from your lecture. Check it against the original.")}</p>
          {!drawn && row.sourceFileId ? (
            <button type="button" className="mm-rebuild" onClick={() => void rebuild()} disabled={busy}>
              {busy ? t("Building the map…") : t("Rebuild the map")}
            </button>
          ) : null}
        </div>
      </main>
    </Shell>
  );
}
