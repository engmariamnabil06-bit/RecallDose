import { useEffect, useRef, useState } from "react";
import { Headphones, LoaderCircle, Pause, Play, SkipBack, SkipForward, Volume2 } from "lucide-react";
import AppMast from "../components/AppMast";
import AppRail from "../components/AppRail";
import { apiUrl } from "../lib/api";
import { apiMessage } from "../lib/apiMessage";
import { useLanguage } from "../lib/i18n";
import "./listen.css";

type Note = { id: string; title: string; subject: string; content: string; updatedAt: string };
type Segment = { index: number; characters: number; arabic: boolean; voice: string; seconds: number; ready: boolean };
type Plan = { noteId: string; title: string; subject: string; revision: string; seconds: number; segments: Segment[] };

/**
 * Listen to your notes.
 *
 * The same voice path as a card's video, cut into parts: a part is fetched the
 * moment it plays, so a ten-minute note starts in a second instead of waiting
 * for the whole file, and the next part is fetched while the current one is
 * still playing. Parts switch voice with the text - Arabic parts in the
 * Egyptian teacher voice, English parts in the English one - because a note
 * written the way these notes are written is both.
 */
export default function NotesAudio() {
  const { t, tn } = useLanguage();
  const [notes, setNotes] = useState<Note[]>([]);
  const [activeId, setActiveId] = useState("");
  const [plan, setPlan] = useState<Plan | null>(null);
  const [index, setIndex] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [rate, setRate] = useState(1);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const audioRef = useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    fetch(apiUrl("/api/study-tools/notes"), { credentials: "include" })
      .then(async (response) => {
        const payload = await response.json().catch(() => ({}));
        if (response.ok && Array.isArray(payload.notes)) setNotes(payload.notes);
      })
      .catch(() => undefined);
  }, []);

  async function openNote(noteId: string) {
    setActiveId(noteId); setBusy("plan"); setError(""); setPlan(null); setIndex(0); setPlaying(false);
    try {
      const response = await fetch(apiUrl(`/api/study-tools/notes/${noteId}/audio`), { credentials: "include" });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(apiMessage(payload, t, "The voice is unavailable right now. Try again in a moment."));
      setPlan(payload as Plan);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : t("The voice is unavailable right now. Try again in a moment."));
    } finally { setBusy(""); }
  }

  // A part plays from its own endpoint; the browser caches it per revision, and
  // the server caches the MP3, so replaying a part is instant.
  const segmentUrl = plan ? apiUrl(`/api/study-tools/notes/${plan.noteId}/audio/${index}`) : "";

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio || !plan) return;
    audio.playbackRate = rate;
    if (playing) audio.play().catch(() => setPlaying(false));
  }, [index, plan, rate]);

  function toggle() {
    const audio = audioRef.current;
    if (!audio) return;
    if (playing) { audio.pause(); setPlaying(false); return; }
    audio.playbackRate = rate;
    audio.play().then(() => setPlaying(true)).catch(() => setError(t("Your browser blocked playback. Tap play again.")));
  }

  function move(delta: number) {
    if (!plan) return;
    const next = Math.min(plan.segments.length - 1, Math.max(0, index + delta));
    setIndex(next);
  }

  const current = plan?.segments[index];
  const totalParts = plan?.segments.length ?? 0;

  return (
    <main className="la-page ed-shell">
      <><AppMast /><AppRail /></>
      <section className="la-shell">
        <div className="la-heading">
          <span className="la-kicker"><Headphones size={15} /> {t("LISTEN TO YOUR NOTES")}</span>
          <h1>{t("Your notes, read out on the way.")}</h1>
          <p>{t("Pick a note and play it. Arabic parts are read in the Egyptian voice and English parts in the English one, because your notes are both. Nothing is generated: it reads exactly what you wrote.")}</p>
        </div>

        {error && <p className="la-error" role="alert">{error}</p>}

        <section className="la-panel">
          <h2>{t("Your notes")}</h2>
          {notes.length === 0 ? (
            <p className="la-hint">{t("No notes yet. Write one in Study tools and it appears here, ready to listen to.")}</p>
          ) : (
            <ul className="la-notes">
              {notes.map((note) => (
                <li key={note.id} className={activeId === note.id ? "is-active" : ""}>
                  <button type="button" onClick={() => void openNote(note.id)} disabled={busy === "plan"}>
                    <div>
                      <strong>{note.title}</strong>
                      <small>{note.subject} · {tn("{n} characters", { n: note.content.trim().length })}</small>
                    </div>
                    {busy === "plan" && activeId === note.id
                      ? <LoaderCircle className="la-spin" size={16} />
                      : <Headphones size={16} />}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>

        {plan && (
          <section className="la-panel la-player">
            <div className="la-player-head">
              <div>
                <h2>{plan.title}</h2>
                <p>{plan.subject} · {tn("{n} parts", { n: totalParts })} · {tn("about {n} minutes", { n: Math.max(1, Math.round(plan.seconds / 60)) })}</p>
              </div>
              {current && (
                <span className={`la-voice ${current.arabic ? "is-ar" : "is-en"}`}>
                  <Volume2 size={14} /> {current.arabic ? t("Arabic voice") : t("English voice")}
                </span>
              )}
            </div>

            <audio
              ref={audioRef}
              src={segmentUrl}
              onPlay={() => setPlaying(true)}
              onPause={() => setPlaying(false)}
              onEnded={() => {
                if (index + 1 < totalParts) setIndex(index + 1);
                else setPlaying(false);
              }}
              onError={() => { setError(t("The voice is unavailable right now. Try again in a moment.")); setPlaying(false); }}
              preload="auto"
            />

            <div className="la-controls">
              <button type="button" className="la-icon" onClick={() => move(-1)} disabled={index === 0} aria-label={t("Previous part")}><SkipBack size={18} /></button>
              <button type="button" className="la-play" onClick={toggle} aria-label={playing ? t("Pause") : t("Play")}>
                {playing ? <Pause size={20} /> : <Play size={20} />}
              </button>
              <button type="button" className="la-icon" onClick={() => move(1)} disabled={index >= totalParts - 1} aria-label={t("Next part")}><SkipForward size={18} /></button>
              <span className="la-position">{tn("Part {a} of {b}", { a: index + 1, b: totalParts })}</span>
              <div className="la-rates">
                {[1, 1.25, 1.5, 2].map((value) => (
                  <button key={value} type="button" className={rate === value ? "is-on" : ""} onClick={() => { setRate(value); if (audioRef.current) audioRef.current.playbackRate = value; }}>
                    {value}×
                  </button>
                ))}
              </div>
            </div>

            <ol className="la-parts">
              {plan.segments.map((segment) => (
                <li key={segment.index} className={segment.index === index ? "is-current" : ""}>
                  <button type="button" onClick={() => setIndex(segment.index)}>
                    <span>{segment.index + 1}</span>
                    {segment.arabic ? t("Arabic") : t("English")} · {tn("{n}s", { n: segment.seconds })}
                    {segment.ready && <em>{t("ready")}</em>}
                  </button>
                </li>
              ))}
            </ol>
          </section>
        )}
      </section>
    </main>
  );
}
