import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Film, Play, Sparkles, Wand2 } from "lucide-react";
import { apiUrl } from "../lib/api";
import { useLanguage } from "../lib/i18n";
import AppMast from "../components/AppMast";
import AppRail from "../components/AppRail";
import "../styles/videos.css";

type Upload = { id: string; originalName: string; status: string };
type VideoRow = { fileId: string; topic: string; title: string; beats: number; createdAt: string };

/**
 * The student's explanation videos, and the form that asks for a new one.
 *
 * A video is made from one of the lectures the student already uploaded, for one
 * topic. The list is theirs alone: every entry is a lecture they own, and the
 * player refuses a lecture that is not theirs.
 */
export default function Videos() {
  const { t, tn } = useLanguage();
  const [uploads, setUploads] = useState<Upload[]>([]);
  const [videos, setVideos] = useState<VideoRow[]>([]);
  const [fileId, setFileId] = useState("");
  const [topic, setTopic] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    void (async () => {
      try {
        const [uploadResponse, videoResponse] = await Promise.all([
          fetch(apiUrl("/api/study-tools/uploads"), { credentials: "include" }),
          fetch(apiUrl("/api/explainers"), { credentials: "include" }),
        ]);
        const uploadPayload = await uploadResponse.json().catch(() => ({}));
        const videoPayload = await videoResponse.json().catch(() => ({}));
        if (uploadResponse.ok) setUploads(Array.isArray(uploadPayload.uploads) ? uploadPayload.uploads : []);
        if (videoResponse.ok) setVideos(Array.isArray(videoPayload.videos) ? videoPayload.videos : []);
      } catch {
        setError(t("Could not load this page. Try refreshing it."));
      } finally {
        setLoading(false);
      }
    })();
  }, [t]);

  const chosen = uploads.find((upload) => upload.id === fileId);
  const canStart = Boolean(fileId);
  const link = canStart
    ? `/videos/play?fileId=${encodeURIComponent(fileId)}&topic=${encodeURIComponent(topic)}`
    : "/videos";

  return (
    <main className="vd-page ed-shell">
      <AppMast />
      <AppRail />
        <header className="vd-head">
          <span className="vd-kicker"><Sparkles size={13} /> {t("Explanation videos")}</span>
          <h1>{t("A lecture, explained out loud.")}</h1>
          <p>
            {t("Pick one of your lectures, name the topic, and the AI writes a short video about it in Egyptian Arabic with a real voice, built only from your own notes.")}
          </p>
        </header>

        <section className="vd-panel">
          <h2><Wand2 size={15} /> {t("Make a video")}</h2>
          {uploads.length === 0 && !loading ? (
            <p className="vd-note">
              {t("You have no uploaded lectures yet.")}{" "}
              <Link to="/study-tools">{t("Upload a lecture first")}</Link>
            </p>
          ) : (
            <div className="vd-form">
              <label>
                {t("Lecture")}
                <select value={fileId} onChange={(event) => setFileId(event.target.value)}>
                  <option value="">{t("Choose a lecture")}</option>
                  {uploads.map((upload) => (
                    <option key={upload.id} value={upload.id}>{upload.originalName}</option>
                  ))}
                </select>
              </label>
              <label>
                {t("Topic (optional)")}
                <input
                  value={topic}
                  onChange={(event) => setTopic(event.target.value)}
                  placeholder={chosen ? chosen.originalName.replace(/\.[a-z0-9]+$/i, "") : t("For example: cardiac cycle")}
                />
              </label>
              <Link className={`vd-go${canStart ? "" : " is-off"}`} aria-disabled={!canStart} to={link}>
                <Play size={15} /> {t("Build the video")}
              </Link>
            </div>
          )}
          <p className="vd-note">{t("The script is written once and kept, so watching it again costs nothing.")}</p>
          {error && <p className="vd-error">{error}</p>}
        </section>

        <section className="vd-panel">
          <h2><Film size={15} /> {t("Your videos")}</h2>
          {videos.length === 0 ? (
            <p className="vd-note">{t("No videos yet.")}</p>
          ) : (
            <ul className="vd-list">
              {videos.map((video) => (
                <li key={`${video.fileId}-${video.topic}`}>
                  <Link to={`/videos/play?fileId=${encodeURIComponent(video.fileId)}&topic=${encodeURIComponent(video.topic)}`}>
                    <span className="vd-list-title">{video.title}</span>
                    <span className="vd-list-meta">{tn("{n} scenes", { n: video.beats })} · {video.topic}</span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>
    </main>
  );
}
