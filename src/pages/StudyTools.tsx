import { ChangeEvent, FormEvent, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useEffect } from "react";
import { apiUrl } from "../lib/api";
import { ArrowLeft, BookOpen, Brain, Check, ChevronLeft, ChevronRight, FileText, Layers, Plus, Send, Trash2, Upload, X } from "lucide-react";
import "./study-tools.css";

type Note = { id: string; title: string; subject: string; content: string; updatedAt: string };
type Flashcard = { id: string; front: string; back: string; subject: string; createdAt: string; figureId?: string | null; mnemonic?: string | null };
type Lecture = { fileId: string; name: string; readable: boolean; characters: number; uploadedAt: string };
type LectureSummary = {
  title: string;
  structure: Array<{ text: string; quote: string }>;
  definitions: Array<{ term: string; meaning: string; quote: string }>;
  numbers: Array<{ fact: string; value: string; quote: string }>;
  traps: Array<{ text: string; quote: string }>;
  droppedLines: number;
  fileName?: string;
};
type LectureQuestions = {
  questions: Array<{ stem: string; answer: string; why: string; quote: string }>;
  droppedQuestions: number;
  practiceNotPrediction: true;
  fileName?: string;
};
type Figure = {
  id: string;
  fileId: string;
  page: number;
  url: string;
  source: string;
  attributionRequired: boolean;
  credit: string | null;
  creditUrl: string | null;
  licence: string | null;
  licenceUrl: string | null;
  modified: boolean;
};
const NOTES_KEY = "recalldose.study-tools.notes.v1";
const CARDS_KEY = "recalldose.study-tools.flashcards.v1";
function read<T,>(key: string): T[] { try { const value = localStorage.getItem(key); return value ? JSON.parse(value) as T[] : []; } catch { return []; } }
function uid() { return crypto.randomUUID(); }

/**
 * The credit line under a plate: creator, source, the licence with its deed
 * linked, whether the image was changed, and the share-alike note. A plate that
 * needs no attribution (the student's own material, or public domain) shows
 * nothing at all.
 */
function Credit({ figure }: { figure: Figure }) {
  if (!figure.attributionRequired) return null;
  const licenceUrl = figure.licenceUrl ?? (figure.licence === "CC BY-SA 4.0" ? "https://creativecommons.org/licenses/by-sa/4.0/" : null);
  return (
    <p className="st-card-credit">
      <span>{figure.credit ?? "Creator not recorded"}</span>
      {figure.creditUrl && <><span aria-hidden="true"> · </span><a href={figure.creditUrl} target="_blank" rel="noreferrer">source</a></>}
      {figure.licence && <><span aria-hidden="true"> · </span>{licenceUrl ? <a href={licenceUrl} target="_blank" rel="noreferrer">{figure.licence}</a> : <span>{figure.licence}</span>}</>}
      {figure.modified && <><span aria-hidden="true"> · </span><span>cropped and scaled for this card</span></>}
      {figure.licence === "CC BY-SA 4.0" && <><span aria-hidden="true"> · </span><span>share-alike applies to adaptations</span></>}
    </p>
  );
}

export default function StudyTools() {
  const navigate = useNavigate();
  const [tab, setTab] = useState<"notes" | "cards">("notes");
  const [notes, setNotes] = useState<Note[]>(() => read<Note>(NOTES_KEY));
  const [cards, setCards] = useState<Flashcard[]>(() => read<Flashcard>(CARDS_KEY));
  const [title, setTitle] = useState("");
  const [subject, setSubject] = useState("General");
  const [content, setContent] = useState("");
  const [front, setFront] = useState("");
  const [back, setBack] = useState("");
  const [cardSubject, setCardSubject] = useState("General");
  const [figures, setFigures] = useState<Figure[]>([]);
  const [cardFigureId, setCardFigureId] = useState("");
  const [mnemonic, setMnemonic] = useState("");
  const [playing, setPlaying] = useState(false);
  const [lectures, setLectures] = useState<Lecture[]>([]);
  const [lectureBusy, setLectureBusy] = useState<string | null>(null);
  const [lectureError, setLectureError] = useState<string | null>(null);
  const [summary, setSummary] = useState<LectureSummary | null>(null);
  const [questions, setQuestions] = useState<LectureQuestions | null>(null);
  const [listening, setListening] = useState(false);
  const [videoBusy, setVideoBusy] = useState(false);
  const [videoUrl, setVideoUrl] = useState<string | null>(null);
  const [videoNote, setVideoNote] = useState<string | null>(null);
  const [activeCard, setActiveCard] = useState(0);
  const [revealed, setRevealed] = useState(false);
  const [notice, setNotice] = useState("");
  const currentCard = cards.length ? cards[activeCard % cards.length] : null;
  const figureFor = (card: Flashcard) => (card.figureId ? figures.find(figure => figure.id === card.figureId) ?? null : null);
  const subjectOptions = useMemo(() => ["General", "Anatomy", "Physiology", "Pharmacology", "Biochemistry", "Pathology", "Microbiology", "Other"], []);

  useEffect(() => {
    let alive = true;
    fetch(apiUrl("/api/study-tools/notes"), { credentials: "include" }).then(async response => {
      const data = await response.json().catch(() => ({}));
      if (alive && response.ok && Array.isArray(data.notes)) { setNotes(data.notes); localStorage.setItem(NOTES_KEY, JSON.stringify(data.notes)); }
    }).catch(() => undefined);
    fetch(apiUrl("/api/study-tools/lectures"), { credentials: "include" }).then(async response => {
      const data = await response.json().catch(() => ({}));
      if (alive && response.ok && Array.isArray(data.lectures)) setLectures(data.lectures as Lecture[]);
    }).catch(() => undefined);
    fetch(apiUrl("/api/study-tools/figures"), { credentials: "include" }).then(async response => {
      const data = await response.json().catch(() => ({}));
      if (alive && response.ok && Array.isArray(data.figures)) setFigures(data.figures as Figure[]);
    }).catch(() => undefined);
    fetch(apiUrl("/api/study-tools/cards"), { credentials: "include" }).then(async response => {
      const data = await response.json().catch(() => ({}));
      if (alive && response.ok && Array.isArray(data.cards)) { setCards(data.cards); localStorage.setItem(CARDS_KEY, JSON.stringify(data.cards)); }
    }).catch(() => undefined);
    return () => { alive = false; };
  }, []);

  function saveNotes(next: Note[]) {
    const added = next.filter(note => !notes.some(current => current.id === note.id));
    const removed = notes.filter(note => !next.some(current => current.id === note.id));
    setNotes(next);
    localStorage.setItem(NOTES_KEY, JSON.stringify(next));
    const tasks = [
      ...added.map(note => fetch(apiUrl("/api/study-tools/notes"), {
        method: "POST", credentials: "include", headers: { "Content-Type": "application/json" }, body: JSON.stringify(note),
      })),
      ...removed.map(note => fetch(apiUrl(`/api/study-tools/notes/${encodeURIComponent(note.id)}`), {
        method: "DELETE", credentials: "include",
      })),
    ];
    void Promise.all(tasks).then(async responses => {
      const failed = responses.find(response => !response.ok);
      if (failed) {
        const data = await failed.json().catch(() => ({}));
        setNotice(data.message || "Your browser copy was updated, but account storage could not be updated.");
      } else if (tasks.length) {
        setNotice("Your notes are saved to your account.");
      }
    }).catch(() => setNotice("Your browser copy was updated, but account storage is unavailable."));
  }
  function saveCards(next: Flashcard[]) {
    const added = next.filter(card => !cards.some(current => current.id === card.id));
    const removed = cards.filter(card => !next.some(current => current.id === card.id));
    setCards(next);
    localStorage.setItem(CARDS_KEY, JSON.stringify(next));
    const tasks = [
      ...added.map(card => fetch(apiUrl("/api/study-tools/cards"), {
        method: "POST", credentials: "include", headers: { "Content-Type": "application/json" }, body: JSON.stringify(card),
      })),
      ...removed.map(card => fetch(apiUrl(`/api/study-tools/cards/${encodeURIComponent(card.id)}`), {
        method: "DELETE", credentials: "include",
      })),
    ];
    void Promise.all(tasks).then(async responses => {
      const failed = responses.find(response => !response.ok);
      if (failed) {
        const data = await failed.json().catch(() => ({}));
        setNotice(data.message || "Your browser deck was updated, but account storage could not be updated.");
      } else if (tasks.length) {
        setNotice("Your flashcards are saved to your account.");
      }
    }).catch(() => setNotice("Your browser deck was updated, but account storage is unavailable."));
  }
  function addNote(event: FormEvent) { event.preventDefault(); if (!title.trim() || !content.trim()) return; saveNotes([{ id: uid(), title: title.trim(), subject, content: content.trim(), updatedAt: new Date().toISOString() }, ...notes]); setTitle(""); setContent(""); setNotice("Saving note to your account…"); }
  function addCard(event: FormEvent) { event.preventDefault(); if (!front.trim() || !back.trim()) return; saveCards([{ id: uid(), front: front.trim(), back: back.trim(), subject: cardSubject, createdAt: new Date().toISOString(), figureId: cardFigureId || null, mnemonic: mnemonic.trim() || null }, ...cards]); setFront(""); setBack(""); setMnemonic(""); setCardFigureId(""); setNotice("Saving flashcard to your account…"); }
  async function importText(event: ChangeEvent<HTMLInputElement>) { const file = event.target.files?.[0]; if (!file) return; if (!/\.(txt|md|csv)$/i.test(file.name)) { setNotice("For now, import .txt, .md, or .csv text files. PDF/image OCR is not implemented yet."); event.target.value = ""; return; } if (file.size > 1_000_000) { setNotice("Please choose a text file smaller than 1 MB."); event.target.value = ""; return; } const text = await file.text(); setTitle(file.name.replace(/\.[^.]+$/, "")); setContent(text); setTab("notes"); setNotice("Text loaded into the editor. Review it and press Save note."); event.target.value = ""; }
  function sendNoteToAI(note: Note) { navigate("/ai-tutor", { state: { context: `Study note: ${note.title}\nSubject: ${note.subject}\n\n${note.content}` } }); }

  /**
   * Reads the card out loud on the device itself: no server call, no audio file,
   * no cost. The plate stays on screen while it speaks, the caption and the
   * mnemonic sit over it, and it moves to the next card a moment after the voice
   * finishes. Nothing is recorded or exported, because a canvas capture carries
   * no device speech: a video made that way would be silent.
   */
  function speakCard(card: Flashcard, onDone?: () => void) {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) { onDone?.(); return; }
    const parts = [card.front, card.mnemonic ? card.mnemonic : "", card.back];
    const utterance = new SpeechSynthesisUtterance(parts.filter(Boolean).join(". "));
    const voice = window.speechSynthesis.getVoices().find(v => v.lang?.toLowerCase().startsWith("en"));
    if (voice) utterance.voice = voice;
    utterance.rate = 0.95;
    utterance.pitch = 1;
    utterance.onend = () => { if (onDone) window.setTimeout(onDone, 1400); };
    utterance.onerror = () => { if (onDone) window.setTimeout(onDone, 1400); };
    window.speechSynthesis.cancel();
    window.speechSynthesis.speak(utterance);
  }

  function startPlayback() {
    if (!cards.length) return;
    setRevealed(true);
    setPlaying(true);
    const step = (index: number) => {
      const card = cards[index % cards.length];
      setActiveCard(index % cards.length);
      speakCard(card, () => {
        setPlaying(current => {
          if (current && index + 1 < cards.length) step(index + 1);
          return current && index + 1 < cards.length;
        });
      });
    };
    step(activeCard % cards.length);
  }

  function stopPlayback() {
    setPlaying(false);
    if (typeof window !== "undefined" && "speechSynthesis" in window) window.speechSynthesis.cancel();
  }

  async function summariseLecture(fileId: string) {
    setLectureBusy(fileId); setLectureError(null); setQuestions(null); setSummary(null);
    try {
      const response = await fetch(apiUrl(`/api/study-tools/lectures/${fileId}/summary`), { method: "POST", credentials: "include" });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(typeof data.message === "string" ? data.message : "Could not summarise this lecture.");
      setSummary(data as LectureSummary);
    } catch (error) {
      setLectureError(error instanceof Error ? error.message : "Could not summarise this lecture.");
    } finally { setLectureBusy(null); }
  }

  async function makeMindMap(fileId: string) {
    setLectureBusy(fileId); setLectureError(null);
    try {
      const response = await fetch(apiUrl("/api/mindmaps"), {
        method: "POST", credentials: "include",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ fileId }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data?.message || "The map could not be built right now.");
      if (data?.id) navigate(`/maps/${data.id}`);
    } catch (error) {
      setLectureError(error instanceof Error ? error.message : "The map could not be built right now.");
    } finally { setLectureBusy(null); }
  }

  async function lectureQuestions(fileId: string) {
    setLectureBusy(fileId); setLectureError(null); setSummary(null); setQuestions(null);
    try {
      const response = await fetch(apiUrl(`/api/study-tools/lectures/${fileId}/questions`), {
        method: "POST", credentials: "include", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ count: 8 }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(typeof data.message === "string" ? data.message : "Could not build practice questions.");
      setQuestions(data as LectureQuestions);
    } catch (error) {
      setLectureError(error instanceof Error ? error.message : "Could not build practice questions.");
    } finally { setLectureBusy(null); }
  }

  /**
   * Reads the student's own lecture aloud, on this device. The text comes from
   * their material, split into sentence-sized chunks because a phone cuts off a
   * single very long utterance. Nothing is recorded, uploaded or billed.
   */
  async function listenToLecture(fileId: string) {
    setLectureError(null); setListening(true);
    try {
      const response = await fetch(apiUrl(`/api/study-tools/lectures/${fileId}/listen`), { credentials: "include" });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(typeof data.message === "string" ? data.message : "Could not load this lecture.");
      const text: string = typeof data.text === "string" ? data.text : "";
      if (!text) throw new Error("There is no readable text in this lecture to read aloud.");
      if (typeof window === "undefined" || !("speechSynthesis" in window)) throw new Error("This browser cannot read aloud.");
      const chunks = text.match(/[^.!?\n]+[.!?]?/g) ?? [text];
      const queue: string[] = [];
      let current = "";
      for (const chunk of chunks) {
        if ((current + chunk).length > 240) { if (current.trim()) queue.push(current.trim()); current = chunk; }
        else current += chunk;
      }
      if (current.trim()) queue.push(current.trim());
      window.speechSynthesis.cancel();
      const speakNext = (index: number) => {
        if (index >= queue.length) { setListening(false); return; }
        const utterance = new SpeechSynthesisUtterance(queue[index]);
        utterance.rate = 0.98;
        utterance.onend = () => speakNext(index + 1);
        utterance.onerror = () => setListening(false);
        window.speechSynthesis.speak(utterance);
      };
      speakNext(0);
    } catch (error) {
      setLectureError(error instanceof Error ? error.message : "Could not read this lecture aloud.");
      setListening(false);
    }
  }

  function stopListening() {
    setListening(false);
    if (typeof window !== "undefined" && "speechSynthesis" in window) window.speechSynthesis.cancel();
  }

  /**
   * One card as a file she can keep or send: the voice comes from the server
   * (cached there before it is offered), and the picture and the audio are
   * recorded together in this browser. If the voice is unavailable, the video is
   * still made, silent, and says so.
   */
  async function makeCardVideo(card: Flashcard) {
    setVideoBusy(true); setVideoNote(null);
    if (videoUrl) { URL.revokeObjectURL(videoUrl); setVideoUrl(null); }
    try {
      let audioUrl: string | null = null;
      let silentNote: string | null = null;
      try {
        const response = await fetch(apiUrl(`/api/study-tools/cards/${card.id}/voice`), { method: "POST", credentials: "include" });
        const data = await response.json().catch(() => ({}));
        if (response.ok && data.available) audioUrl = apiUrl(data.url as string);
        else silentNote = typeof data.reason === "string" ? data.reason : "The voice is unavailable right now, so this video is silent.";
      } catch {
        silentNote = "The voice is unavailable right now, so this video is silent.";
      }
      const figure = figureFor(card);
      const credit = figure && figure.attributionRequired
        ? [figure.credit ?? "Creator not recorded", figure.licence, figure.modified ? "cropped and scaled" : ""].filter(Boolean).join(" · ")
        : null;
      const { recordCardVideo } = await import("../lib/card-video");
      const result = await recordCardVideo({
        caption: card.front,
        mnemonic: card.mnemonic ?? null,
        credit,
        plateUrl: figure ? apiUrl(figure.url) : null,
        audioUrl,
        silentNote,
        subject: card.subject,
      });
      setVideoUrl(URL.createObjectURL(result.blob));
      setVideoNote(silentNote ?? `Video ready: ${result.seconds.toFixed(0)} seconds, with the voice.`);
    } catch (error) {
      setVideoNote(error instanceof Error ? error.message : "Could not make the video in this browser.");
    } finally { setVideoBusy(false); }
  }

  return <main className="st-page"><header className="st-top"><Link to="/dashboard" className="st-back"><ArrowLeft size={16}/> Dashboard</Link><div className="st-brand"><span>R</span> RECALLDOSE</div><Link to="/upload-ocr" className="st-back"><Upload size={16}/> Upload lecture</Link></header><div className="st-shell"><div className="st-heading"><span className="st-eyebrow"><Brain size={15}/> YOUR PERSONAL STUDY WORKSPACE</span><h1>Make knowledge <em>stick.</em></h1><p>Keep your own study notes and turn the hardest facts into active-recall flashcards.</p></div>
    <div className="st-tabs"><button className={tab === "notes" ? "active" : ""} onClick={() => { setTab("notes"); setNotice(""); }}><FileText size={17}/> Notes <span>{notes.length}</span></button><button className={tab === "cards" ? "active" : ""} onClick={() => { setTab("cards"); setNotice(""); }}><Layers size={17}/> Flashcards <span>{cards.length}</span></button></div>
    {notice && <div className="st-notice"><Check size={16}/>{notice}<button aria-label="Dismiss" onClick={() => setNotice("")}><X size={14}/></button></div>}
    {tab === "notes" ? <div className="st-layout"><section className="st-panel"><div className="st-panel-head"><div><h2><Plus size={19}/> Create a note</h2><p>Write a summary or upload a PDF/image to extract its text.</p></div><div className="st-import-actions"><label className="st-import"><Upload size={16}/> Import text<input type="file" accept=".txt,.md,.csv,text/plain,text/markdown,text/csv" onChange={importText}/></label><Link className="st-import" to="/upload-ocr"><Upload size={16}/> PDF / Image OCR</Link><Link className="st-import" to="/oral-exam"><Brain size={16}/> AI Oral Exam</Link><Link className="st-import" to="/advanced-tutor"><Brain size={16}/> Lecture AI</Link><Link className="st-import" to="/question-resources"><BookOpen size={16}/> Medical question resources</Link></div></div><form onSubmit={addNote} className="st-form"><label>Note title<input value={title} onChange={e => setTitle(e.target.value)} placeholder="e.g. Beta blockers — key facts" maxLength={120} required/></label><label>Subject<select value={subject} onChange={e => setSubject(e.target.value)}>{subjectOptions.map(s => <option key={s}>{s}</option>)}</select></label><label>Study content<textarea value={content} onChange={e => setContent(e.target.value)} placeholder="Add your own notes, lecture summary, or key concepts…" rows={8} maxLength={30000} required/></label><div className="st-form-foot"><small>{content.length.toLocaleString()} / 30,000 characters</small><button className="st-primary" type="submit"><Check size={16}/> Save note</button></div></form></section><section className="st-panel"><div className="st-panel-head"><div><h2><BookOpen size={19}/> Your lectures</h2><p>One screen to revise from, the questions a professor would ask, and a voice for the walk home. Everything comes from your own upload.</p></div></div>
      {lectureError && <p className="st-notice" role="alert">{lectureError}</p>}
      {lectures.length ? <div className="st-lecture-list">{lectures.map(lecture => <article className="st-lecture-item" key={lecture.fileId}><div><strong>{lecture.name}</strong><small>{lecture.readable ? `${lecture.characters.toLocaleString()} characters read` : "Not enough readable text"}</small></div><div className="st-lecture-actions"><button disabled={!lecture.readable || lectureBusy === lecture.fileId} onClick={() => summariseLecture(lecture.fileId)}>{lectureBusy === lecture.fileId ? "Working…" : "One-page summary"}</button><button disabled={!lecture.readable || lectureBusy === lecture.fileId} onClick={() => lectureQuestions(lecture.fileId)}>Practice questions</button><button disabled={!lecture.readable || lectureBusy === lecture.fileId} onClick={() => makeMindMap(lecture.fileId)}>{lectureBusy === lecture.fileId ? "Working…" : "Mind map"}</button><button disabled={!lecture.readable} onClick={() => (listening ? stopListening() : listenToLecture(lecture.fileId))}>{listening ? "Stop reading" : "Listen"}</button></div></article>)}</div> : <div className="st-empty"><Upload size={26}/><strong>No lectures yet</strong><p>Upload a lecture PDF and it appears here with a summary, practice questions and a voice.</p></div>}
      {summary && <div className="st-lecture-result"><header><h3>{summary.title}</h3><small>From {summary.fileName ?? "your material"} only. {summary.droppedLines > 0 ? `${summary.droppedLines} line${summary.droppedLines === 1 ? "" : "s"} removed because the lecture did not back them up.` : "Every line checked against your lecture."}</small></header>{summary.structure.length > 0 && <section><h4>How the lecture runs</h4><ul>{summary.structure.map((line, i) => <li key={i}>{line.text}<span className="st-quote">from your lecture: “{line.quote}”</span></li>)}</ul></section>}{summary.definitions.length > 0 && <section><h4>Definitions</h4><ul>{summary.definitions.map((row, i) => <li key={i}><b>{row.term}</b> — {row.meaning}<span className="st-quote">from your lecture: “{row.quote}”</span></li>)}</ul></section>}{summary.numbers.length > 0 && <section><h4>Numbers to remember</h4><ul>{summary.numbers.map((row, i) => <li key={i}><b>{row.value}</b> — {row.fact}<span className="st-quote">from your lecture: “{row.quote}”</span></li>)}</ul></section>}{summary.traps.length > 0 && <section><h4>Traps</h4><ul>{summary.traps.map((row, i) => <li key={i}>{row.text}<span className="st-quote">from your lecture: “{row.quote}”</span></li>)}</ul></section>}{summary.structure.length + summary.definitions.length + summary.numbers.length + summary.traps.length === 0 && <p className="st-figure-hint">Nothing in this lecture could be backed by a direct quote, so nothing is shown rather than showing something invented.</p>}</div>}
      {questions && <div className="st-lecture-result"><header><h3>Practice questions</h3><small>Practice, not a prediction of your real exam. From {questions.fileName ?? "your material"} only.{questions.droppedQuestions > 0 ? ` ${questions.droppedQuestions} question${questions.droppedQuestions === 1 ? "" : "s"} removed because the lecture did not back them up.` : ""}</small></header><ol>{questions.questions.map((row, i) => <li key={i}><p className="st-question-stem">{row.stem}</p><p className="st-question-answer"><b>Answer:</b> {row.answer}</p>{row.why && <p className="st-question-why">{row.why}</p>}<span className="st-quote">from your lecture: “{row.quote}”</span></li>)}</ol>{questions.questions.length === 0 && <p className="st-figure-hint">No question could be tied to a quote from this lecture, so none are shown.</p>}</div>}
      </section><section className="st-panel"><div className="st-panel-head"><div><h2><BookOpen size={19}/> Saved notes</h2><p>Stored securely in your account and available when you sign in on another device.</p></div></div>{notes.length ? <div className="st-note-list">{notes.map(note => <article className="st-note-item" key={note.id}><div className="st-note-meta"><span>{note.subject}</span><time>{new Date(note.updatedAt).toLocaleDateString()}</time></div><h3>{note.title}</h3><p>{note.content.slice(0, 180)}{note.content.length > 180 ? "…" : ""}</p><div className="st-note-actions"><button onClick={() => sendNoteToAI(note)}><Send size={14}/> Explain with AI</button><button className="danger" aria-label={`Delete ${note.title}`} onClick={() => saveNotes(notes.filter(n => n.id !== note.id))}><Trash2 size={14}/> Delete</button></div></article>)}</div> : <div className="st-empty"><FileText size={28}/><strong>No notes yet</strong><p>Create your first note or import a .txt, .md, or .csv file.</p></div>}</section></div> : <div className="st-layout st-card-layout"><section className="st-panel"><div className="st-panel-head"><div><h2><Plus size={19}/> Build a flashcard</h2><p>Use a question on the front and the answer on the back.</p></div></div><form onSubmit={addCard} className="st-form"><label>Subject<select value={cardSubject} onChange={e => setCardSubject(e.target.value)}>{subjectOptions.map(s => <option key={s}>{s}</option>)}</select></label><label>Front — prompt<input value={front} onChange={e => setFront(e.target.value)} placeholder="What is the mechanism of action?" maxLength={500} required/></label><label>Back — answer<textarea value={back} onChange={e => setBack(e.target.value)} placeholder="Write the answer in your own words…" rows={4} maxLength={3000} required/></label><label>Mnemonic or a light line that makes it stick (optional)<input value={mnemonic} onChange={e => setMnemonic(e.target.value)} placeholder="e.g. SAL: Slow, ACE, Low pressure" maxLength={200}/></label><label>Figure from your own material (optional)<select value={cardFigureId} onChange={e => setCardFigureId(e.target.value)}><option value="">No figure, clean text front</option>{figures.map(figure => <option key={figure.id} value={figure.id}>Page {figure.page} — {figure.credit ? figure.credit : "your upload"}</option>)}</select></label>{figures.length === 0 && <small className="st-figure-hint">Upload a lecture PDF and its figures appear here, ready to attach to a card.</small>}<button className="st-primary" type="submit"><Plus size={16}/> Add flashcard</button></form></section><section className="st-panel st-review-panel"><div className="st-panel-head"><div><h2><Brain size={19}/> Active recall</h2><p>{cards.length ? `${activeCard + 1} of ${cards.length} cards` : "Your review deck will appear here."}</p></div></div>{currentCard ? <><div className={`st-flip ${revealed ? "is-flipped" : ""}`} role="button" tabIndex={0} aria-label={revealed ? "Answer. Tap to flip back to the question." : "Question. Tap to flip for the answer."} onClick={() => setRevealed(v => !v)} onKeyDown={e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setRevealed(v => !v); } }}><div className="st-flip-inner"><div className="st-flip-face st-flip-front"><span className="st-card-subject">{currentCard.subject}</span><small>QUESTION · TAP TO FLIP</small>{figureFor(currentCard) ? <><div className="st-plate"><img className="st-card-figure" src={apiUrl(figureFor(currentCard)!.url)} alt=""/><div className="st-card-overlay"><p className="st-card-caption">{currentCard.front}</p>{currentCard.mnemonic && <p className="st-card-mnemonic">{currentCard.mnemonic}</p>}</div></div><Credit figure={figureFor(currentCard)!}/></> : <><strong>{currentCard.front}</strong>{currentCard.mnemonic && <p className="st-card-mnemonic">{currentCard.mnemonic}</p>}</>}<span className="st-flip-hint">Flip for the answer</span></div><div className="st-flip-face st-flip-back"><span className="st-card-subject">{currentCard.subject}</span><small>ANSWER</small><strong>{currentCard.back}</strong>{currentCard.mnemonic && <p className="st-card-mnemonic">{currentCard.mnemonic}</p>}{figureFor(currentCard) && <Credit figure={figureFor(currentCard)!}/>}<span className="st-flip-hint">Flip back to the question</span></div></div></div><div className="st-play-row">{playing ? <button className="st-primary" onClick={stopPlayback}>Stop reading aloud</button> : <button className="st-primary" onClick={startPlayback} disabled={!cards.length}>Read the deck aloud</button>}{typeof window !== "undefined" && !("speechSynthesis" in window) && <small className="st-figure-hint">This browser cannot read aloud. The cards still flip.</small>}<small className="st-figure-hint">A few seconds a card, spoken by this device.</small>
          <button className="st-video-button" onClick={() => currentCard && makeCardVideo(currentCard)} disabled={videoBusy || !currentCard}>{videoBusy ? "Making the video…" : "Make a video of this card"}</button>
          {videoNote && <small className="st-figure-hint">{videoNote}</small>}
          {videoUrl && <div className="st-video-result"><video src={videoUrl} controls playsInline /><a href={videoUrl} download={`recall-dose-${currentCard?.subject ?? "card"}.webm`}>Download the video</a></div>}
        </div><div className="st-review-controls"><button disabled={cards.length < 2} onClick={() => { setActiveCard(i => (i - 1 + cards.length) % cards.length); setRevealed(false); }}><ChevronLeft size={18}/> Previous</button><button disabled={cards.length < 2} onClick={() => { setActiveCard(i => (i + 1) % cards.length); setRevealed(false); }}>Next <ChevronRight size={18}/></button></div><div className="st-card-bottom"><span>Keep it honest: try to recall before revealing.</span><button className="danger" onClick={() => { const next = cards.filter(c => c.id !== currentCard.id); saveCards(next); setActiveCard(0); setRevealed(false); }}><Trash2 size={14}/> Delete card</button></div></> : <div className="st-empty"><Layers size={28}/><strong>Your deck is empty</strong><p>Add a few cards, then test yourself without looking at the answer.</p></div>}</section></div>}
    <p className="st-privacy"><strong>Privacy note:</strong> Notes and flashcards are saved to your account database and cached in this browser for convenience. Uploaded files and extracted lecture text currently use local server storage, which must be replaced with private durable storage before production. Don’t store patient-identifiable information here.</p>
  </div></main>;
}
