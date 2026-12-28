import { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import "../styles/mindmap.css";
import AppMast from "../components/AppMast";
import AppRail from "../components/AppRail";
import { useLanguage } from "../lib/i18n";

type Spec = { title: string; center: string; centerEn?: string; branches: { heading: string; body: string; tags?: string[] }[] };
type MapRow = { id: string; title: string; lecture: string | null; map: Spec };

const api = (path: string) => `${(import.meta as unknown as { env: Record<string, string> }).env.VITE_API_URL ?? ""}${path}`;

/** The row is on every state of this page, including the empty ones. */
function Shell({ children }: { children: React.ReactNode }) {
  return <div className="ed-shell mm-shell"><><AppMast /><AppRail /></>{children}</div>;
}

export default function MindMap() {
  const { t } = useLanguage();
  const { id } = useParams();
  const [row, setRow] = useState<MapRow | null>(null);
  const [error, setError] = useState("");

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
  }, [id]);

  if (error) {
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
  return (
    <Shell>
    <main className="mm-page">
      <div className="mm-head">
        <h1>{row.map.title || row.title}</h1>
        <p>{t("One page from your lecture")} · <bdi>{row.lecture ?? ""}</bdi></p>
      </div>
      <div className="mm-center"><b>{row.map.center}</b>{row.map.centerEn ? <span>{row.map.centerEn}</span> : null}</div>
      {row.map.branches.map((branch, index) => (
        <section className="mm-branch" key={index}>
          <h2>{branch.heading}</h2>
          <p>{branch.body}</p>
          {branch.tags?.length ? (
            <div className="mm-tags">{branch.tags.map((tag, position) => <span key={position}>{tag}</span>)}</div>
          ) : null}
        </section>
      ))}
      <p className="mm-note">{t("This map was written by the AI from your lecture. Check it against the original.")}</p>
    </main>
    </Shell>
  );
}
