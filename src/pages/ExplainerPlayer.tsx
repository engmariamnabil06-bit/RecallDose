import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { ArrowLeft, ArrowRight, ListVideo, Music2, Pause, Play, Sparkles } from "lucide-react";
import BoardDiagram, { diagramFor } from "../components/BoardDiagram";
import { apiUrl } from "../lib/api";
import "../styles/explainers.css";

/** The bed's tempo, measured from the track, so a beat change lands on its pulse. */
const MUSIC_BPM = 139;

type Box = { x: number; y: number; w: number; h: number };
type Visual =
  | {
      kind: "figure";
      figure: number;
      zoom: Box | null;
      callouts: { box: Box; label: string; side: string }[];
      imageUrl: string;
      plate?: { w: number; h: number };
    }
  | { kind: "steps"; steps: string[] }
  | { kind: "compare"; left: { title: string; items: string[] }; right: { title: string; items: string[] } };

type BoardLine = {
  write: string;
  say: string;
  /** A licensed photograph for a line whose teaching point is the picture. */
  image?: { src: string; credit: string; caption?: string; crop?: { x: number; y: number; w: number; h: number } } | null;
  /** A picture that belongs to every line of this board, named by the board. */
  diagram?: string | null;
  /** Which part of that picture this line is about, so the drawing can point at it. */
  focus?: string | null;
  quote: string;
  sketch: { kind: "timeline" | "arrow" | "box" | "none"; labels: string[] };
  audio: string;
  words: { text: string; offsetMs: number; durationMs: number }[];
  durationMs: number;
};
export type BoardVideo = { format: "board"; title: string; kind: "theory" | "clinical"; boards: { lines: BoardLine[] }[] };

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
  visual?: Visual | null;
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
  mine?: boolean;
  topic: { id: string; name: string } | null;
  subject: { id: string; name: string } | null;
  faculty: { id: string; name: string } | null;
  beats: Beat[];
  board?: BoardVideo | null;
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
/**
 * The blackboard.
 *
 * A teacher writes one thing at a time, says it, then writes the next. So the
 * board is not a slide: each line appears word by word in reading order, timed
 * by the engine's own word boundaries in that line's audio, and stays on the
 * board while the next line is written under it. A sketch beside a line draws
 * itself when the line lands.
 */
export function BoardSurface({ board, atLine, revealAll, keepVisuals }: { board: BoardVideo; atLine: number; revealAll?: boolean; keepVisuals?: boolean }) {
  const flat = board.boards.flatMap((item, boardIndex) => item.lines.map((line, lineIndex) => ({ line, boardIndex, lineIndex })));
  const start = Math.max(0, Math.min(atLine, flat.length - 1));
  const [index, setIndex] = useState(start);
  const [revealed, setRevealed] = useState(revealAll ? Number.MAX_SAFE_INTEGER : 0);
  const [playing, setPlaying] = useState(false);
  const [musicOn, setMusicOn] = useState(() => {
    try { return localStorage.getItem("recalldose.explainer.music") !== "off"; } catch { return true; }
  });
  const lineAudioRef = useRef<HTMLAudioElement | null>(null);
  // The bed on the board is the same track as on the beat player, on its own
  // element and its own gain so it can be swapped or turned off.
  const bedRef = useRef<HTMLAudioElement | null>(null);
  const bedGainRef = useRef<GainNode | null>(null);
  const contextRef = useRef<AudioContext | null>(null);
  const current = flat[index];

  const bedLevel = (level: number) => {
    const context = contextRef.current;
    const gain = bedGainRef.current;
    if (!context || !gain) return;
    gain.gain.setTargetAtTime(level, context.currentTime, 0.12);
  };

  useEffect(() => {
    const bed = bedRef.current;
    if (!bed) return;
    if (!playing || !musicOn) {
      bed.pause();
      bedLevel(0);
      return;
    }
    if (!contextRef.current) {
      const context = new AudioContext();
      const source = context.createMediaElementSource(bed);
      const gain = context.createGain();
      gain.gain.value = 0;
      source.connect(gain).connect(context.destination);
      contextRef.current = context;
      bedGainRef.current = gain;
    }
    void contextRef.current.resume();
    void bed.play().catch(() => undefined);
    bedLevel(0.8);
  }, [playing, musicOn]);

  useEffect(() => {
    try { localStorage.setItem("recalldose.explainer.music", musicOn ? "on" : "off"); } catch { /* private mode */ }
  }, [musicOn]);

  useEffect(() => {
    if (!playing || !current) return;
    const audio = lineAudioRef.current ?? new Audio();
    lineAudioRef.current = audio;
    let cancelled = false;
    audio.src = apiUrl(current.line.audio || "");
    const tick = () => {
      if (cancelled) return;
      const ms = audio.currentTime * 1000;
      const spoken = current.line.words.filter((word) => word.offsetMs <= ms).length;
      // Without word timings the line is revealed by proportion, never all at once.
      setRevealed(current.line.words.length ? spoken : Math.round((ms / Math.max(1, current.line.durationMs)) * current.line.write.split(/\s+/).length));
    };
    const next = () => {
      if (cancelled) return;
      setRevealed(Number.MAX_SAFE_INTEGER);
      bedLevel(0.8);
      window.setTimeout(() => {
        if (cancelled) return;
        setIndex((value) => (value + 1) % flat.length);
        setRevealed(0);
      }, 700);
    };
    audio.addEventListener("timeupdate", tick);
    audio.addEventListener("ended", next);
    bedLevel(0.22);
    if (current.line.audio) void audio.play().catch(() => next());
    else window.setTimeout(next, Math.max(2500, current.line.durationMs));
    return () => {
      cancelled = true;
      audio.removeEventListener("timeupdate", tick);
      audio.removeEventListener("ended", next);
      audio.pause();
    };
  }, [playing, index, current, flat.length]);

  const wordCount = current ? current.line.write.split(/\s+/).filter(Boolean).length : 0;
  const shownLines = flat.filter((item, position) => item.boardIndex === current?.boardIndex && position <= index);

  return (
    <div className="ex-board-wrap">
      <div
        className="ex-board"
        style={{
          ["--lines" as string]: Math.max(2, board.boards[current?.boardIndex ?? 0]?.lines.length ?? 3),
          // The longest line sets the writing size, so no line has to wrap.
          ["--fit" as string]: Math.max(
            0.66,
            Math.min(1, 26 / Math.max(20, ...board.boards.flatMap((item) => item.lines.map((line) => line.write.length)))),
          ),
        } as React.CSSProperties}
      >
        <audio ref={bedRef} src="/audio/explainer-bed.mp3" loop preload="auto" aria-hidden="true" />
        <span className="ex-board-kind">{board.kind === "clinical" ? "بورد إكلينيكي" : "بورد نظري"}</span>
        <div className="ex-board-lines">
          {shownLines.map((item) => {
            const isCurrent = item.lineIndex === current?.lineIndex;
            const visible = isCurrent ? wordGroupsSlice(item.line.write, revealed) : wordGroups(item.line.write);
            return (
              <div className={`ex-board-line${isCurrent ? " is-current" : ""}`} key={`${item.boardIndex}-${item.lineIndex}`}>
                {/* dir="auto": a line written in English must not be laid out
                    right to left, which would reverse its words. */}
                <p className="ex-chalk" dir="auto">
                  {visible.map((group, position) => (
                    group.latin
                      // dir="ltr": a phrase written in Latin letters reads left to
                      // right even inside an Arabic line.
                      ? <span key={position} className="ex-word" dir="ltr">{group.words.join(" ")} </span>
                      : group.words.map((word, inner) => <span key={`${position}-${inner}`} className="ex-word">{word} </span>)
                  ))}
                </p>
                {/* Only the line being spoken carries a picture. Every earlier
                    line keeps its words but drops its drawing, so the board
                    shows one thing at a time instead of a wall of stacked
                    panels that pushes the newest line off the frame. */}
                {(isCurrent || keepVisuals) && item.line.image ? (
                  <div className="ex-diagram-wrap ex-slide">
                    {item.line.image.caption ? <p className="ex-slide-caption">{item.line.image.caption}</p> : null}
                    {item.line.image.crop ? (
                      // The picture answers the sentence: the crop moves to the
                      // chamber or valve being spoken about, so the drawing is
                      // teaching this line instead of sitting beside it.
                      <div
                        className="ex-slide-zoom"
                        style={{
                          backgroundImage: `url(${item.line.image.src})`,
                          backgroundSize: `${(100 / item.line.image.crop.w) * 100}% auto`,
                          backgroundPosition: `${(item.line.image.crop.x / (100 - item.line.image.crop.w)) * 100}% ${(item.line.image.crop.y / (100 - item.line.image.crop.h)) * 100}%`,
                        }}
                        role="img"
                        aria-label=""
                      />
                    ) : (
                      <img className="ex-slide-img" src={item.line.image.src} alt="" />
                    )}
                    <p className="ex-credit">{item.line.image.credit}</p>
                  </div>
                ) : null}
                {(isCurrent || keepVisuals) && !item.line.image && (() => {
                  const d = (item.line.diagram as never) ?? diagramFor(item.line.write, item.line.say);
                  // A note that makes a choice claim only appears on the line that
                  // is about choosing, so it cannot ride along on an unrelated beat.
                  const showNote = /أول اختيار|first choice|الاختيار الأول/i.test(`${item.line.write} ${item.line.say}`);
                  return d ? <BoardDiagram id={d} showNote={showNote} focus={item.line.focus as never} /> : null;
                })()}
                {(isCurrent || keepVisuals) && item.line.sketch.kind === "arrow" && (
                  // Arabic reads right to left, so the cause sits on the right and
                  // the arrow points left, the way the sentence runs. The labels are
                  // text, not part of the drawing, so they never clip.
                  <div className="ex-sketch ex-sketch-arrow">
                    <span className="ex-sketch-label">{item.line.sketch.labels[0] ?? ""}</span>
                    <span className="ex-sketch-line" aria-hidden="true" />
                    <span className="ex-sketch-label">{item.line.sketch.labels[1] ?? ""}</span>
                  </div>
                )}
                {(isCurrent || keepVisuals) && item.line.sketch.kind === "timeline" && (
                  <div className="ex-sketch ex-sketch-timeline">
                    {item.line.sketch.labels.slice(0, 3).map((label, position) => (
                      <span className="ex-sketch-stop" key={position}>
                        <span className="ex-sketch-label">{label}</span>
                        <span className="ex-sketch-dot" aria-hidden="true" />
                      </span>
                    ))}
                  </div>
                )}
                {(isCurrent || keepVisuals) && item.line.sketch.kind === "box" && (
                  <div className="ex-sketch ex-sketch-box">
                    <span className="ex-sketch-label">{item.line.sketch.labels[0] ?? ""}</span>
                  </div>
                )}
              </div>
            );
          })}
        </div>
        <div className="ex-board-foot">
          <button type="button" onClick={() => setPlaying((value) => !value)} aria-label={playing ? "إيقاف" : "تشغيل"}>
            {playing ? <Pause size={18} /> : <Play size={18} />}
          </button>
          <button
            type="button"
            className={musicOn ? "" : "ex-music-off"}
            aria-pressed={musicOn}
            aria-label={musicOn ? "اقفل الموسيقى" : "شغّل الموسيقى"}
            onClick={() => setMusicOn((value) => !value)}
          >
            <Music2 size={16} />
          </button>
          <span dir="ltr">{index + 1} / {flat.length}</span>
        </div>
      </div>
    </div>
  );
}

/**
 * What a beat shows.
 *
 * A plate from the lecture, zoomed to the part being talked about, with boxes
 * that appear one after another as the narration names each detail; or a
 * procedure revealed step by step; or two things put side by side. The point is
 * that the screen carries the reasoning while the voice explains it, so the
 * words on screen stay labels.
 */
function BeatVisual({ beat }: { beat: Beat }) {
  const visual = beat.visual;
  if (!visual) {
    return beat.imageUrl ? (
      <figure className="ex-plate ex-plate-plain">
        <img src={apiUrl(beat.imageUrl)} alt={beat.focus || "شكل من المحاضرة"} />
      </figure>
    ) : (
      <ul className="ex-bullets ex-bullets-stage">
        {beat.bullets.map((line, position) => <li key={position} style={{ animationDelay: `${0.25 + position * 0.35}s` }}>{line}</li>)}
      </ul>
    );
  }

  if (visual.kind === "figure") {
    const zoom = visual.zoom ?? { x: 0, y: 0, w: 1, h: 1 };
    const scale = Math.min(4, Math.max(1, 1 / Math.max(zoom.w, zoom.h)));
    const originX = (zoom.x + zoom.w / 2) * 100;
    const originY = (zoom.y + zoom.h / 2) * 100;
    return (
      <div className="ex-visual">
        <div
          className={`ex-plate${visual.zoom ? " ex-plate-zoom" : ""}`}
          style={visual.plate ? { aspectRatio: `${visual.plate.w} / ${visual.plate.h}`, flex: "0 1 auto" } : undefined}
        >
          <div
            className="ex-plate-inner"
            style={
              {
                // The zoom lives in a custom property, not in `transform`: the
                // drift animation owns `transform`, and an inline transform would
                // be overridden by it and silently lose the zoom.
                ["--ex-scale" as string]: scale.toFixed(2),
                transformOrigin: `${originX}% ${originY}%`,
              } as React.CSSProperties
            }
          >
            <img src={apiUrl(visual.imageUrl)} alt={beat.title} />
            <svg className="ex-overlay" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
              {visual.callouts.map((callout, position) => (
                <rect
                  key={position}
                  x={callout.box.x * 100}
                  y={callout.box.y * 100}
                  width={callout.box.w * 100}
                  height={callout.box.h * 100}
                  vectorEffect="non-scaling-stroke"
                  style={{ animationDelay: `${0.4 + position * 1.6}s` }}
                />
              ))}
            </svg>
          </div>
        </div>
        {visual.callouts.length > 0 && (
          <ol className="ex-callouts">
            {visual.callouts.map((callout, position) => (
              <li key={position} style={{ animationDelay: `${0.4 + position * 1.6}s` }}>
                <span className="ex-callout-index">{position + 1}</span>
                {callout.label}
              </li>
            ))}
          </ol>
        )}
      </div>
    );
  }

  if (visual.kind === "steps") {
    return (
      <ol className="ex-steps">
        {visual.steps.map((step, position) => (
          <li key={position} style={{ animationDelay: `${0.3 + position * 0.9}s` }}>
            <span className="ex-step-dot" aria-hidden="true" />
            <span>{step}</span>
          </li>
        ))}
      </ol>
    );
  }

  return (
    <div className="ex-compare">
      {[visual.left, visual.right].map((column, columnIndex) => (
        <div className="ex-compare-col" key={columnIndex} style={{ animationDelay: `${0.3 + columnIndex * 0.35}s` }}>
          {/* Title and list are one block: the heading belongs to its lines, not
              floating above them with a gap in between. */}
          <div className="ex-compare-block">
            <strong>{column.title}</strong>
            <ul>
              {column.items.map((item, position) => (
                <li key={position} style={{ animationDelay: `${0.6 + columnIndex * 0.35 + position * 0.45}s` }}>{item}</li>
              ))}
            </ul>
          </div>
        </div>
      ))}
    </div>
  );
}

/** The line under a plate: what to look at, then where it came from, said once. */
function figureCaption(beat: Beat): string {
  const page = beat.page ? `صفحة ${beat.page} من المحاضرة` : "";
  if (!beat.focus) return page;
  if (!page || beat.focus.includes("صفحة")) return beat.focus;
  return `${beat.focus} · ${page}`;
}

/**
 * Group a line's words so a Latin phrase keeps its reading order.
 *
 * "أشهر سبب للـ heart failure" is laid out right to left, and the two English
 * words inside it are reordered to "failure heart" unless they are held
 * together in a left-to-right box of their own. Each run of Latin words becomes
 * one such box, so the phrase reads the way it is written and the Arabic around
 * it stays right to left. Grouping by run, not by word, also keeps the phrase
 * correct while it is being written out one word at a time.
 */
function wordGroups(text: string): { latin: boolean; words: string[] }[] {
  const groups: { latin: boolean; words: string[] }[] = [];
  for (const word of text.split(/\s+/).filter(Boolean)) {
    const latin = /[A-Za-z]/.test(word);
    const last = groups[groups.length - 1];
    if (last && last.latin === latin) last.words.push(word);
    else groups.push({ latin, words: [word] });
  }
  return groups;
}

/** The same grouping over the first `count` words, for the reveal. */
function wordGroupsSlice(text: string, count: number): { latin: boolean; words: string[] }[] {
  return wordGroups(text.split(/\s+/).filter(Boolean).slice(0, count).join(" "));
}

export default function ExplainerPlayer() {
  const { videoId } = useParams();
  const [video, setVideo] = useState<Video | null>(null);
  const [index, setIndex] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [voiceNote, setVoiceNote] = useState("");
  const [showAll, setShowAll] = useState(false);
  const [redrawing, setRedrawing] = useState(false);
  // The bed is its own track: its own element, its own gain, so it can be
  // swapped for another file or turned off without touching the narration.
  // "Trap Hamza" by Arulo, Mixkit Stock Music Free License — see MUSIC.md.
  const [musicOn, setMusicOn] = useState(() => {
    try { return localStorage.getItem("recalldose.explainer.music") !== "off"; } catch { return true; }
  });
  const bedRef = useRef<HTMLAudioElement | null>(null);
  const bedGainRef = useRef<GainNode | null>(null);
  const audioContextRef = useRef<AudioContext | null>(null);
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

  const reload = async () => {
    const response = await fetch(apiUrl(`/api/explainers/${videoId}`), { credentials: "include" });
    const payload = await response.json().catch(() => ({}));
    if (response.ok) setVideo(payload.video as Video);
  };

  /** Redraw one beat's picture without touching its words or the rest of the video. */
  const redrawBeat = async () => {
    if (redrawing) return;
    setRedrawing(true);
    setVoiceNote("");
    try {
      const response = await fetch(apiUrl(`/api/explainers/${videoId}/beats/${index}/rerun`), { method: "POST", credentials: "include" });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(payload.message || "Could not redraw this beat.");
      await reload();
      setVoiceNote("الشريحة اتعدلت. الصوت وباقي الفيديو زي ما هما.");
    } catch (cause) {
      setVoiceNote(cause instanceof Error ? cause.message : "Could not redraw this beat.");
    } finally {
      setRedrawing(false);
    }
  };

  const beats = video?.beats ?? [];
  const beat = beats[index];

  const clearTimer = () => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  };

  /** The bed's gain: up in the gaps, well under the voice while it speaks. */
  const setBedLevel = (level: number) => {
    const context = audioContextRef.current;
    const gain = bedGainRef.current;
    if (!context || !gain) return;
    gain.gain.setTargetAtTime(level, context.currentTime, 0.12);
  };

  /** Milliseconds to wait before the next beat, rounded to the music's own pulse. */
  const beatGapMs = () => {
    const base = 750;
    const bed = bedRef.current;
    if (!musicOn || !bed || bed.paused) return base;
    const beatSeconds = 60 / MUSIC_BPM;
    const target = Math.ceil((bed.currentTime + base / 1000) / beatSeconds) * beatSeconds;
    return Math.min(1600, Math.max(base, (target - bed.currentTime) * 1000));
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
      timerRef.current = window.setTimeout(() => { if (!cancelled) advance(); }, beatGapMs());
    };
    const fallBack = () => { if (!cancelled) speak(beat, next); };

    // The voice leads: the bed drops the moment the narration starts and comes
    // back in the gap after it.
    setBedLevel(beat.kind === "provenance" ? 0 : 0.3);
    audio.onended = () => { setBedLevel(0.85); next(); };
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
      setBedLevel(beat.kind === "provenance" ? 0 : 0.85);
      window.speechSynthesis?.cancel();
      clearTimer();
    };
    // advance/speak close over the current beat, which is why index is a dependency.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playing, index, video]);

  useEffect(() => () => { clearTimer(); window.speechSynthesis?.cancel(); }, []);

  // The bed starts with the first press of play and stops when the video stops.
  // Browsers refuse audio before a gesture, and the play button is the gesture.
  useEffect(() => {
    const bed = bedRef.current;
    if (!bed || !video) return;
    if (!playing) {
      bed.pause();
      setBedLevel(0);
      return;
    }
    if (!audioContextRef.current) {
      const context = new AudioContext();
      const source = context.createMediaElementSource(bed);
      const gain = context.createGain();
      gain.gain.value = 0;
      source.connect(gain).connect(context.destination);
      audioContextRef.current = context;
      bedGainRef.current = gain;
    }
    void audioContextRef.current.resume();
    if (bed.currentTime === 0) bed.currentTime = 0;
    void bed.play().catch(() => undefined);
    setBedLevel(beat?.kind === "provenance" ? 0 : 0.85);
  }, [playing, video, beat?.kind]);

  // The music button is remembered, so a student who turns it off keeps it off.
  useEffect(() => {
    try { localStorage.setItem("recalldose.explainer.music", musicOn ? "on" : "off"); } catch { /* private mode */ }
    const bed = bedRef.current;
    if (!bed) return;
    if (!musicOn) { setBedLevel(0); bed.pause(); }
    else if (playing) { void bed.play().catch(() => undefined); setBedLevel(0.85); }
  }, [musicOn, playing]);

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

  if (video.board) {
    const params = new URLSearchParams(window.location.search);
    const at = Number(params.get("at") ?? "0");
    const revealAll = params.get("reveal") === "all";
    return (
      <main className="ex-page">
        <header className="ex-top">
          <Link to="/videos"><ArrowLeft size={16} /> كل الفيديوهات</Link>
          <span className="ex-brand"><bdi dir="ltr">RECALLDOSE</bdi><span aria-hidden="true"> · </span><span>شروحات بالذكاء الاصطناعي</span></span>
        </header>
        <section className="ex-head">
          <span className="ex-kicker"><Sparkles size={13} /> {video.board.kind === "clinical" ? "تطبيق إكلينيكي" : "شرح نظري"}</span>
          <h1>{video.title}</h1>
          <p>من محاضرة <bdi>{video.sourceLectureName}</bdi> · الشرح مكتوب على السبورة كلمة كلمة مع الصوت.</p>
        </section>
        <BoardSurface board={video.board} atLine={Number.isFinite(at) ? at : 0} revealAll={revealAll} />
        <p className="ex-disclaimer">الفيديو اتولد بالذكاء الاصطناعي من محاضرة {video.sourceLectureName}. راجعه مع المحاضرة الأصلية.</p>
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
                <BeatVisual beat={beat} />
                {beat.imageUrl && (!beat.visual || beat.visual.kind === "figure") && (
                  <p className="ex-plate-note">{figureCaption(beat)}</p>
                )}
              </div>
            )}

            <audio ref={bedRef} src="/audio/explainer-bed.mp3" loop preload="auto" aria-hidden="true" />

            <div className="ex-controls">
              <button
                type="button"
                aria-label={musicOn ? "اقفل الموسيقى" : "شغّل الموسيقى"}
                aria-pressed={musicOn}
                className={musicOn ? "" : "ex-music-off"}
                onClick={() => setMusicOn((current) => !current)}
              >
                <Music2 size={18} />
              </button>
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
            {video.mine && (
              <button type="button" className="ex-redraw" disabled={redrawing} onClick={() => void redrawBeat()}>
                {redrawing ? "بیرسم الشريحة…" : "أعد رسم الشريحة دي"}
              </button>
            )}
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
