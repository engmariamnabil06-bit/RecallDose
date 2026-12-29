import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { ArrowLeft, ArrowRight, Pause, Play, RefreshCw } from "lucide-react";
import { apiUrl } from "../lib/api";
import { useLanguage } from "../lib/i18n";
import AppMast from "../components/AppMast";
import AppRail from "../components/AppRail";
import DiagramScene, { type DiagramSpec } from "../components/diagrams/DiagramScene";
import { attributionFor } from "../components/diagrams/catalogue";
import "../styles/videos.css";

type Beat = { title: string; bullets: string[]; narration: string; quote: string; diagram?: DiagramSpec | null };
type Script = { title: string; beats: Beat[]; topic: string };

/**
 * One explanation video, played.
 *
 * The page builds the video it was asked for and then plays it. Building is
 * two steps, because a video is not one request: the script is one model call,
 * and then each scene's voice is asked for on its own. The scene counter is the
 * progress, so the student watches it fill in instead of waiting on a spinner
 * with no idea whether anything is happening.
 *
 * Closing the page does not lose the work: the script and every finished scene
 * are already stored, so opening it again carries on from the first scene with
 * no voice.
 */
export default function VideoPlayer() {
  const { t, tn } = useLanguage();
  const [params] = useSearchParams();
  const fileId = params.get("fileId") ?? "";
  const askedTopic = params.get("topic") ?? "";

  const [script, setScript] = useState<Script | null>(null);
  const [topic, setTopic] = useState(askedTopic);
  const [voiced, setVoiced] = useState(0);
  const [stage, setStage] = useState<"script" | "voice" | "ready" | "error">("script");
  const [error, setError] = useState("");
  const [at, setAt] = useState(0);
  const [playing, setPlaying] = useState(false);
  // How far the narration has got in the scene, so the drawing can follow it.
  const [elapsed, setElapsed] = useState(0);
  const [finished, setFinished] = useState(false);
  const [length, setLength] = useState(0);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const stopped = useRef(false);

  const total = script?.beats.length ?? 0;

  const build = useCallback(async () => {
    if (!fileId) {
      setStage("error");
      setError(t("Choose one of your lectures first."));
      return;
    }
    try {
      setStage("script");
      setError("");
      const scriptResponse = await fetch(apiUrl("/api/explainers"), {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ fileId, topic: askedTopic }),
      });
      const scriptPayload = await scriptResponse.json().catch(() => ({}));
      if (!scriptResponse.ok) throw new Error(scriptPayload.message || t("The video could not be written right now."));
      const written = scriptPayload as Script;
      if (stopped.current) return;
      setScript(written);
      setTopic(written.topic);

      setStage("voice");
      for (let index = 0; index < written.beats.length; index += 1) {
        if (stopped.current) return;
        // One scene per request: the server never has to hold a whole video in
        // one call, and a scene that fails is retried on its own.
        const beatResponse = await fetch(apiUrl("/api/explainers/beat"), {
          method: "POST",
          credentials: "include",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ fileId, topic: written.topic, index }),
        });
        if (!beatResponse.ok) {
          const payload = await beatResponse.json().catch(() => ({}));
          throw new Error(payload.message || t("A scene's voice could not be made."));
        }
        if (stopped.current) return;
        setVoiced(index + 1);
      }
      setStage("ready");
    } catch (cause) {
      if (stopped.current) return;
      setStage("error");
      setError(cause instanceof Error ? cause.message : t("The video could not be built right now."));
    }
  }, [askedTopic, fileId, t]);

  useEffect(() => {
    stopped.current = false;
    setScript(null);
    setVoiced(0);
    setAt(0);
    setPlaying(false);
    void build();
    return () => { stopped.current = true; };
  }, [build]);

  const audioFor = (index: number) =>
    apiUrl(`/api/explainers/audio?fileId=${encodeURIComponent(fileId)}&topic=${encodeURIComponent(topic)}&index=${index}`);

  // The voice leads the picture: a scene ends when its narration ends.
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    if (!playing) {
      audio.pause();
      return;
    }
    audio.src = audioFor(at);
    setElapsed(0);
    setLength(0);
    void audio.play().catch(() => setPlaying(false));
    return () => { audio.pause(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playing, at, topic]);

  const go = (index: number) => {
    if (index < 0) return;
    if (index >= total) {
      // The end card: the licence asks for a credit, and this is where it goes.
      setPlaying(false);
      setFinished(true);
      return;
    }
    setFinished(false);
    setAt(index);
  };

  const beat = script?.beats[at];
  // The part the narration has reached: the scene's focus list is walked at an
  // even pace through the voice, so the drawing lights up as the words arrive.
  const credits = attributionFor((script?.beats ?? []).map((item) => item.diagram?.type).filter((type): type is string => Boolean(type)));
  const focus = beat?.diagram?.focus ?? [];
  const reached = length > 0 ? Math.min(focus.length - 1, Math.floor((elapsed / length) * focus.length)) : 0;
  const activePart = focus.length ? focus[Math.max(0, reached)] : null;

  return (
    <main className="vd-page ed-shell">
      <AppMast />
      <AppRail />
        <header className="vd-head vd-head--tight">
          <Link className="vd-back" to="/videos"><ArrowLeft size={15} /> {t("Your videos")}</Link>
          <h1>{script?.title ?? t("Building your video…")}</h1>
          {topic && <span className="vd-topic">{topic}</span>}
        </header>

        {stage !== "ready" && stage !== "error" && (
          <section className="vd-panel vd-build">
            <p className="vd-build-line">
              {stage === "script"
                ? t("Writing the script from your lecture…")
                : tn("Making the voice: scene {n} of {total}", { n: Math.min(voiced + 1, total || 1), total: total || 1 })}
            </p>
            <div className="vd-bar"><span style={{ width: `${total ? Math.round((voiced / total) * 100) : 4}%` }} /></div>
            <p className="vd-note">
              {t("This takes a minute or two. You can leave the page and come back: everything already made is kept.")}
            </p>
          </section>
        )}

        {stage === "error" && (
          <section className="vd-panel">
            <p className="vd-error">{error}</p>
            <button type="button" className="vd-go" onClick={() => void build()}>
              <RefreshCw size={15} /> {t("Try again")}
            </button>
          </section>
        )}

        {stage === "ready" && finished && (
          <section className="vd-stage-wrap">
            <div className="vd-stage vd-end">
              <h2>{t("That is the video.")}</h2>
              <p className="vd-narration">{tn("{n} scenes, written from your lecture.", { n: total })}</p>
              <div className="vd-credits vd-credits--end">
                {credits.map((line) => <span key={line}>{line}</span>)}
              </div>
            </div>
            <div className="vd-controls">
              <button type="button" className="is-main" onClick={() => { setFinished(false); setAt(0); setPlaying(true); }}>
                <Play size={18} /> {t("Play again")}
              </button>
            </div>
          </section>
        )}

        {stage === "ready" && !finished && beat && (
          <section className="vd-stage-wrap">
            <div className="vd-stage">
              <audio
                ref={audioRef}
                onEnded={() => go(at + 1)}
                onTimeUpdate={(event) => setElapsed(event.currentTarget.currentTime)}
                onLoadedMetadata={(event) => setLength(event.currentTarget.duration || 0)}
              />
              <span className="vd-scene-count">{tn("Scene {n} of {total}", { n: at + 1, total })}</span>
              <h2>{beat.title}</h2>
              {beat.diagram ? (
                <>
                  <DiagramScene spec={beat.diagram} active={activePart} />
                  {beat.diagram.caption && /^[\d]/.test(beat.diagram.caption) && (
                  <p className="dg-caption"><bdi dir="ltr">{beat.diagram.caption}</bdi></p>
                )}
                </>
              ) : (
                <ul>
                  {beat.bullets.map((bullet) => <li key={bullet}>{bullet}</li>)}
                </ul>
              )}
              <p className="vd-narration">{beat.narration}</p>
            </div>
            <div className="vd-controls">
              <button type="button" onClick={() => go(at - 1)} aria-label={t("Previous scene")}><ArrowRight size={16} /></button>
              <button type="button" className="is-main" onClick={() => setPlaying((value) => !value)}>
                {playing ? <Pause size={18} /> : <Play size={18} />}
                {playing ? t("Pause") : t("Play")}
              </button>
              <button type="button" onClick={() => go(at + 1)} aria-label={t("Next scene")}><ArrowLeft size={16} /></button>
            </div>
            {credits.length > 0 && <p className="vd-credits">{credits.join(" · ")}</p>}
            <div className="vd-dots">
              {script.beats.map((item, index) => (
                <button
                  key={item.title}
                  type="button"
                  className={index === at ? "is-on" : ""}
                  onClick={() => { setPlaying(false); setAt(index); }}
                  aria-label={tn("Scene {n}", { n: index + 1 })}
                />
              ))}
            </div>
          </section>
        )}
    </main>
  );
}
