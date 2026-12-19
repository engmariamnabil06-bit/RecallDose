import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { ArrowLeft, ArrowRight, ListVideo, Pause, Play, Sparkles } from "lucide-react";
import { apiUrl } from "../lib/api";
import "../styles/explainers.css";

type Beat = {
  index: number;
  kind: "teaching" | "provenance";
  title: string;
  bullets: string[];
  narration: string;
  quote: string;
  focus: string;
  page: number | null;
  imageUrl: string | null;
  audioUrl: string;
};

type Video = {
  id: string;
  title: string;
  status: string;
  voice: string | null;
  model: string | null;
  sourceLectureName: string | null;
  sourceCharacters: number;
  createdAt: string;
  topic: { id: string; name: string } | null;
  subject: { id: string; name: string } | null;
  faculty: { id: string; name: string } | null;
  beats: Beat[];
};

/**
 * One explanation video.
 *
 * The stage is the video: the slides animate, and the narration plays from the
 * beat's own MP3. If that file cannot be fetched - the voice engine is down, or
 * this deployment has no store - the page speaks the same words with the
 * browser's Arabic voice instead, and says so in one line. If the browser has no
 * Arabic voice either, the slide still advances on a timer, because a silent
 * video with the words on screen is still a revision aid.
 */
/** The line under a plate: what to look at, then where it came from, said once. */
function figureCaption(beat: Beat): string {
  const page = beat.page ? `صفحة ${beat.page} من المحاضرة` : "";
  if (!beat.focus) return page;
  if (!page || beat.focus.includes("صفحة")) return beat.focus;
  return `${beat.focus} · ${page}`;
}

export default function ExplainerPlayer() {
  const { videoId } = useParams();
  const [video, setVideo] = useState<Video | null>(null);
  const [index, setIndex] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [voiceNote, setVoiceNote] = useState("");
  const [showAll, setShowAll] = useState(false);
  const [error, setError] = useState("");
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const response = await fetch(apiUrl(`/api/explainers/${videoId}`), { credentials: "include" });
        const payload = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(payload.message || "Could not load this video.");
        if (!cancelled) setVideo(payload.video as Video);
      } catch (cause) {
        if (!cancelled) setError(cause instanceof Error ? cause.message : "Could not load this video.");
      }
    })();
    return () => { cancelled = true; };
  }, [videoId]);

  const beats = video?.beats ?? [];
  const beat = beats[index];

  const clearTimer = () => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  };

  const advance = () => {
    setIndex((current) => {
      if (current >= beats.length - 1) {
        setPlaying(false);
        return current;
      }
      return current + 1;
    });
  };

  /** The browser's own Arabic voice, used only when the beat's MP3 cannot play. */
  const speak = (current: Beat, next: () => void) => {
    const synth = window.speechSynthesis;
    if (!synth) {
      setVoiceNote("الصوت مش متاح دلوقتي، والشرائح بتتقدّم لوحدها.");
      clearTimer();
      timerRef.current = window.setTimeout(next, Math.min(14000, Math.max(4000, current.narration.length * 62)));
      return;
    }
    synth.cancel();
    const utterance = new SpeechSynthesisUtterance(current.narration);
    const arabic = synth.getVoices().find((voice) => voice.lang?.toLowerCase().startsWith("ar"));
    if (arabic) {
      utterance.voice = arabic;
      utterance.lang = arabic.lang;
      setVoiceNote(`الصوت من المتصفح: ${arabic.name}`);
    } else {
      utterance.lang = "ar-EG";
      setVoiceNote("صوت المتصفح بالعربي غير مثبّت على الجهاز ده، فالكلام ممكن يطلع بلكنة مختلفة.");
    }
    utterance.rate = 0.98;
    utterance.onend = next;
    utterance.onerror = () => {
      clearTimer();
      timerRef.current = window.setTimeout(next, Math.min(14000, Math.max(4000, current.narration.length * 62)));
    };
    synth.speak(utterance);
  };

  useEffect(() => {
    if (!video || !playing || !beat) return;
    let cancelled = false;
    const audio = audioRef.current ?? new Audio();
    audioRef.current = audio;
    audio.preload = "auto";
    clearTimer();
    window.speechSynthesis?.cancel();

    // A beat ends with a pause, not with the next voice starting on its heel:
    // the silence is what makes it sound like a teacher stopping for breath.
    const next = () => {
      if (cancelled) return;
      clearTimer();
      timerRef.current = window.setTimeout(() => { if (!cancelled) advance(); }, 750);
    };
    const fallBack = () => { if (!cancelled) speak(beat, next); };

    audio.onended = next;
    audio.onerror = fallBack;
    audio.src = apiUrl(beat.audioUrl);
    setVoiceNote("بيحمّل الصوت…");
    audio
      .play()
      .then(() => { if (!cancelled) setVoiceNote(""); })
      .catch(fallBack);

    return () => {
      cancelled = true;
      audio.onended = null;
      audio.onerror = null;
      audio.pause();
      window.speechSynthesis?.cancel();
      clearTimer();
    };
    // advance/speak close over the current beat, which is why index is a dependency.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playing, index, video]);

  useEffect(() => () => { clearTimer(); window.speechSynthesis?.cancel(); }, []);

  const subjectLine = useMemo(() => {
    if (!video) return "";
    return [video.faculty?.name, video.subject?.name, video.topic?.name].filter(Boolean).join(" · ");
  }, [video]);

  if (error) {
    return (
      <main className="ex-page">
        <header className="ex-top"><Link to="/videos"><ArrowLeft size={16} /> كل الفيديوهات</Link><span className="ex-brand"><bdi dir="ltr">RECALLDOSE</bdi></span></header>
        <p className="ex-error">{error}</p>
      </main>
    );
  }

  if (!video) {
    return (
      <main className="ex-page">
        <header className="ex-top"><Link to="/videos"><ArrowLeft size={16} /> كل الفيديوهات</Link><span className="ex-brand"><bdi dir="ltr">RECALLDOSE</bdi></span></header>
        <p className="ex-empty">بنجهّز الفيديو…</p>
      </main>
    );
  }

  return (
    <main className="ex-page">
      <header className="ex-top">
        <Link to="/videos"><ArrowLeft size={16} /> كل الفيديوهات</Link>
        <span className="ex-brand"><bdi dir="ltr">RECALLDOSE</bdi><span aria-hidden="true"> · </span><span>شروحات بالذكاء الاصطناعي</span></span>
      </header>

      <div className="ex-player">
        <div className="ex-stage-wrap">
          <section className="ex-stage" aria-label={video.title}>
            <div className="ex-progress" aria-hidden="true">
              {beats.map((item, position) => (
                <span key={item.index} className={position < index ? "done" : position === index ? "now" : ""} />
              ))}
            </div>

            {beat && (
              <div className="ex-slide" key={beat.index}>
                <span className="ex-slide-kicker">
                  {video.topic?.name ?? "شرح"} · {index + 1} / {beats.length}
                </span>
                <h2>{beat.title}</h2>
                <ul className="ex-bullets">
                  {beat.bullets.map((line, position) => <li key={position}>{line}</li>)}
                </ul>
                {beat.imageUrl && (
                  <figure className="ex-figure">
                    <img src={apiUrl(beat.imageUrl)} alt={beat.focus || "شكل من المحاضرة"} loading="eager" />
                    <figcaption>{figureCaption(beat)}</figcaption>
                  </figure>
                )}
              </div>
            )}

            <div className="ex-controls">
              <button type="button" aria-label="السابق" disabled={index === 0} onClick={() => { setPlaying(false); setIndex((current) => Math.max(0, current - 1)); }}>
                <ArrowRight size={18} />
              </button>
              <button
                type="button"
                className="ex-play"
                aria-label={playing ? "إيقاف" : "تشغيل"}
                onClick={() => setPlaying((current) => !current)}
              >
                {playing ? <Pause size={22} /> : <Play size={22} />}
              </button>
              <button type="button" aria-label="التالي" disabled={index >= beats.length - 1} onClick={() => { setPlaying(false); setIndex((current) => Math.min(beats.length - 1, current + 1)); }}>
                <ArrowLeft size={18} />
              </button>
              <span className="ex-count">{index + 1} / {beats.length}</span>
            </div>
          </section>
        </div>

        <div className="ex-side">
          <div className="ex-badge">
            <Sparkles size={15} />
            <span>
              فيديو متولّد بالذكاء الاصطناعي من محاضرة <strong>{video.sourceLectureName ?? "المحاضرة"}</strong>
              {video.voice ? <> · الصوت: <bdi dir="ltr">{video.voice}</bdi></> : null}
            </span>
          </div>

          <div className="ex-transcript">
            <h3>التعليق الصوتي</h3>
            <p>{beat?.narration}</p>
            {beat?.quote && (
              <p className="ex-quote">
                من المحاضرة: <q>{beat.quote}</q>
              </p>
            )}
            {voiceNote && <p className="ex-quote">{voiceNote}</p>}
          </div>

          <div className="ex-transcript">
            <h3>{video.title}</h3>
            <p style={{ fontSize: 12, color: "#8ea6c9" }}>{subjectLine}</p>
            <button
              type="button"
              onClick={() => setShowAll((current) => !current)}
              style={{ marginTop: 10, background: "none", border: 0, color: "#7fb2ff", fontFamily: "inherit", fontSize: 12, cursor: "pointer", padding: 0 }}
            >
              <ListVideo size={13} style={{ verticalAlign: "-2px", marginInlineEnd: 4 }} />
              {showAll ? "اخفاء كل الشرائح" : "كل الشرائح والنص"}
            </button>
            {showAll && (
              <div className="ex-all">
                {beats.map((item) => (
                  <button
                    type="button"
                    key={item.index}
                    aria-current={item.index === index}
                    onClick={() => { setPlaying(false); setIndex(item.index); }}
                  >
                    {item.index + 1}. {item.title}
                    <small>{item.narration}</small>
                  </button>
                ))}
              </div>
            )}
          </div>

          <p className="ex-disclaimer">
            الشرح ده اتولد من محاضرة رفعتها أنت أو مدرّسك، وممكن يكون فيه غلط. راجعه مع المحاضرة الأصلية قبل ما تعتمد عليه. ومش نصيحة طبية لحالة حقيقية.
          </p>
        </div>
      </div>
    </main>
  );
}
