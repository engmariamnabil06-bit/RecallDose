import { ChangeEvent, FormEvent, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useEffect } from "react";
import { apiUrl, extractUpload } from "../lib/api";
import { deviceVoiceFor } from "../lib/device-voice";
import { teacherNameEn } from "../lib/teacher-voice";
import { useLanguage } from "../lib/i18n";
import { useDateFormat } from "../lib/dates";
import StructuredText from "../components/StructuredText";
import AppMast from "../components/AppMast";
import AppRail from "../components/AppRail";
import { ArrowLeft, BookOpen, Brain, Check, ChevronLeft, ChevronRight, FileText, Layers, Plus, Send, Trash2, Upload, X } from "lucide-react";
import "./study-tools.css";
import { apiMessage } from "../lib/apiMessage";
import { recordExplainerScene, type ExplainerBeat } from "../lib/explainer-slide";

type Note = { id: string; title: string; subject: string; content: string; updatedAt: string };
type Flashcard = { id: string; front: string; back: string; subject: string; createdAt: string; figureId?: string | null; mnemonic?: string | null };
type Lecture = { fileId: string; name: string; readable: boolean; characters: number; uploadedAt: string; status?: string; reading?: boolean };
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
  const { t } = useLanguage();
  if (!figure.attributionRequired) return null;
  const licenceUrl = figure.licenceUrl ?? (figure.licence === "CC BY-SA 4.0" ? "https://creativecommons.org/licenses/by-sa/4.0/" : null);
  return (
    <p className="st-card-credit">
      <span>{figure.credit ?? t("Creator not recorded")}</span>
      {figure.creditUrl && <><span aria-hidden="true"> · </span><a href={figure.creditUrl} target="_blank" rel="noreferrer">{t("source")}</a></>}
      {figure.licence && <><span aria-hidden="true"> · </span>{licenceUrl ? <a href={licenceUrl} target="_blank" rel="noreferrer">{figure.licence}</a> : <span>{figure.licence}</span>}</>}
      {figure.modified && <><span aria-hidden="true"> · </span><span>{t("cropped and scaled for this card")}</span></>}
      {figure.licence === "CC BY-SA 4.0" && <><span aria-hidden="true"> · </span><span>{t("share-alike applies to adaptations")}</span></>}
    </p>
  );
}

export default function StudyTools() {
  const { t, tn, language } = useLanguage();
  const { date } = useDateFormat();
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
  // The drug cards for the lecture the student opened, in the shape she approved.
  const [drugCards, setDrugCards] = useState<Array<{ name: string; className: string; uses: string; sideEffects: string; memoryLine: string; memoryNote: string; quotes?: string[]; quote?: string }> | null>(null);
  const [drugDropped, setDrugDropped] = useState(0);
  const [drugBusy, setDrugBusy] = useState<string | null>(null);
  /**
   * The explainer video is built scene by scene, because one request cannot hold
   * a whole video inside the function limit. The student sees the scene count
   * move instead of a spinner that says nothing.
   */
  const [explainerBusy, setExplainerBusy] = useState<string | null>(null);
  const [explainerProgress, setExplainerProgress] = useState<string>("");
  const [explainerUrl, setExplainerUrl] = useState<string>("");
  /** Re-reads the lecture rows, so a row that is still being read can turn ready. */
  /**
   * Deleting one uploaded lecture. It asks once, because the file and everything
   * the app built from it go for good, then removes the row from the list the
   * student is looking at.
   */
  async function deleteLecture(fileId: string, name: string) {
    if (!window.confirm(t(`Delete "${name}" and everything built from it? This cannot be undone.`))) return;
    setLectureBusy(fileId); setLectureError(null);
    try {
      const response = await fetch(apiUrl(`/api/study-tools/uploads/${encodeURIComponent(fileId)}`), { method: "DELETE", credentials: "include" });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(apiMessage(data, t, "Could not delete that lecture."));
      setLectures(current => current.filter(item => item.fileId !== fileId));
    } catch (error) {
      setLectureError(error instanceof Error ? error.message : t("Could not delete that lecture."));
    } finally { setLectureBusy(""); }
  }

  async function loadLectures() {
    const response = await fetch(apiUrl("/api/study-tools/lectures"), { credentials: "include" }).catch(() => null);
    if (!response?.ok) return;
    const data = await response.json().catch(() => ({}));
    if (Array.isArray(data.lectures)) setLectures(data.lectures as Lecture[]);
  }
  /** The drug cards for one lecture: name, class, uses, side effects, a hook, and the lecture sentence. */
  async function lectureDrugCards(fileId: string) {
    setDrugBusy(fileId);
    setLectureError(null);
    setSummary(null);
    setQuestions(null);
    setDrugCards(null);
    try {
      const response = await fetch(apiUrl(`/api/study-tools/lectures/${fileId}/drug-cards`), {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        // The cards follow the language the page is in. They used to be Arabic
        // always, which put an Arabic memory hook inside an English card.
        body: JSON.stringify({ count: 3, language: language === "ar" ? "ar" : "en" }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(apiMessage(data, t, t("The cards did not come back this time.")));
      const returned = Array.isArray(data.cards) ? data.cards : [];
      setDrugCards(returned);
      setDrugDropped(Number(data.dropped) || 0);
      if (!returned.length) {
        setLectureError(t("The AI did not keep a single card from this lecture. Try again; if it keeps happening, upload the lecture as a PDF."));
      }
    } catch (error) {
      setLectureError(error instanceof Error ? error.message : t("The cards did not come back this time."));
    } finally {
      setDrugBusy(null);
    }
  }

  /**
   * Make the explainer video for one lecture, one scene per request.
   *
   * The route cannot render a minute of video inside the function limit, so the
   * client walks the job: start writes the script, each call renders one scene,
   * and the last call joins them. A scene that fails keeps the ones already made.
   */
  async function lectureExplainer(fileId: string) {
    setExplainerBusy(fileId);
    setExplainerProgress("");
    setExplainerUrl("");
    setLectureError(null);
    try {
      const start = await fetch(apiUrl(`/api/study-tools/lectures/${fileId}/explainer`), {
        method: "POST", credentials: "include", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ language: language === "ar" ? "ar" : "en" }),
      });
      const started = await start.json().catch(() => ({}));
      if (!start.ok) throw new Error(apiMessage(started, t, t("The video could not be started.")));
      const jobId = String(started.jobId || "");
      const total = Number(started.total) || 0;
      const beats: ExplainerBeat[] = Array.isArray(started.beats) ? started.beats : [];
      setExplainerProgress(tn("Scene {a} of {n}", { a: 0, n: total }));
      for (let index = 0; index < total; index += 1) {
        // The slide is drawn here, where the fonts are, and sent to the server
        // that muxes it with the voice. Each scene is then two server steps:
        // the voice, then the picture.
        if (beats[index]) {
          // The scene is motion: a few seconds drawn here and recorded, so the
          // server has a moving picture to loop under the voice.
          const scene = await recordExplainerScene(beats[index], index, total);
          const upload = await fetch(apiUrl(`/api/study-tools/explainer/${jobId}/slide?index=${index}`), {
            method: "POST", credentials: "include", headers: { "Content-Type": scene.type }, body: scene.blob,
          });
          if (!upload.ok) {
            const failed = await upload.json().catch(() => ({}));
            throw new Error(apiMessage(failed, t, t("The slide for this scene could not be sent.")));
          }
        }
        for (let step = 0; step < 2; step += 1) {
          const response = await fetch(apiUrl(`/api/study-tools/explainer/${jobId}/beat`), { method: "POST", credentials: "include" });
          const data = await response.json().catch(() => ({}));
          if (!response.ok) throw new Error(apiMessage(data, t, t("One scene of this video could not be made.")));
          if (String(data.status) === "beats" || String(data.status) === "ready") break;
        }
        setExplainerProgress(tn("Scene {a} of {n}", { a: index + 1, n: total }));
      }
      const finish = await fetch(apiUrl(`/api/study-tools/explainer/${jobId}/finish`), { method: "POST", credentials: "include" });
      const finished = await finish.json().catch(() => ({}));
      if (!finish.ok) throw new Error(apiMessage(finished, t, t("The video could not be finished.")));
      setExplainerUrl(apiUrl(String(finished.videoUrl || "")));
      setExplainerProgress(t("The video is ready."));
    } catch (error) {
      setLectureError(error instanceof Error ? error.message : t("The video could not be made."));
    } finally {
      setExplainerBusy(null);
    }
  }

  /** Tries the reading again for a saved file whose text never arrived. */
  async function retryRead(fileId: string) {
    setLectureBusy(fileId);
    setLectureError(null);
    try {
      const result = await extractUpload(fileId);
      if (!result.upload) setLectureError(apiMessage(result, t, "Reading this file did not finish. Try again in a moment."));
      await loadLectures();
    } finally {
      setLectureBusy(null);
    }
  }
  const [lectureBusy, setLectureBusy] = useState<string | null>(null);
  const [lectureError, setLectureError] = useState<string | null>(null);
  /**
   * The flashcard message for the note it belongs to.
   *
   * It used to go to the page-wide notice at the top, which sits a screen above
   * the note list: a student who pressed "Make flashcards" on a long lecture
   * saw the button stop and nothing else, because the answer was rendered out of
   * view. This one is drawn above the list, next to the button that caused it.
   */
  const [cardError, setCardError] = useState<string | null>(null);
  const [summary, setSummary] = useState<LectureSummary | null>(null);
  const [scopeWarning, setScopeWarning] = useState<{ fileId: string; reason: string; profile: { faculty?: string; year?: string } | null; material: { faculty?: string | null; year?: string | null } | null } | null>(null);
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
        setNotice(apiMessage(data, t, "Your browser copy was updated, but account storage could not be updated."));
      } else if (tasks.length) {
        setNotice(t("Your notes are saved to your account."));
      }
    }).catch(() => setNotice(t("Your browser copy was updated, but account storage is unavailable.")));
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
        setNotice(apiMessage(data, t, "Your browser deck was updated, but account storage could not be updated."));
      } else if (tasks.length) {
        setNotice(t("Your flashcards are saved to your account."));
      }
    }).catch(() => setNotice(t("Your browser deck was updated, but account storage is unavailable.")));
  }
  function addNote(event: FormEvent) { event.preventDefault(); if (!title.trim() || !content.trim()) return; saveNotes([{ id: uid(), title: title.trim(), subject, content: content.trim(), updatedAt: new Date().toISOString() }, ...notes]); setTitle(""); setContent(""); setNotice(t("Saving note to your account…")); }
  function addCard(event: FormEvent) { event.preventDefault(); if (!front.trim() || !back.trim()) return; saveCards([{ id: uid(), front: front.trim(), back: back.trim(), subject: cardSubject, createdAt: new Date().toISOString(), figureId: cardFigureId || null, mnemonic: mnemonic.trim() || null }, ...cards]); setFront(""); setBack(""); setMnemonic(""); setCardFigureId(""); setNotice(t("Saving flashcard to your account…")); }
  async function importText(event: ChangeEvent<HTMLInputElement>) { const file = event.target.files?.[0]; if (!file) return; if (!/\.(txt|md|csv)$/i.test(file.name)) { setNotice(t("This box takes .txt, .md or .csv files. For a PDF or a photo of your notes, use PDF / Image OCR.")); event.target.value = ""; return; } if (file.size > 1_000_000) { setNotice(t("Please choose a text file smaller than 1 MB.")); event.target.value = ""; return; } const text = await file.text(); setTitle(file.name.replace(/\.[^.]+$/, "")); setContent(text); setTab("notes"); setNotice(t("Text loaded into the editor. Review it and press Save note.")); event.target.value = ""; }
  const [generatingFor, setGeneratingFor] = useState("");
  /**
   * The AI writes the cards from the note the student already saved, in the same
   * six-block shape the deck shows. Each card keeps those blocks on its row, so
   * the deck renders the drug card and not a flat front/back.
   */
  async function generateCardsFromNote(note: Note) {
    if (generatingFor) return;
    setGeneratingFor(note.id);
    setCardError(null);
    setNotice(t("The AI is building cards from this note…"));
    try {
      const response = await fetch(apiUrl("/api/study-tools/cards/generate"), {
        method: "POST", credentials: "include", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ material: note.content, subject: note.subject, count: 4, language }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(apiMessage(data, t, "Could not build cards from that note."));
      if (Array.isArray(data.cards)) { setCards(data.cards); localStorage.setItem(CARDS_KEY, JSON.stringify(data.cards)); }
      setTab("cards");
      setNotice(data.cached === true
        ? tn("These {n} cards were already generated from this lecture, so they opened instantly.", { n: Number(data.created) || 0 })
        : tn("The AI added {n} cards from this note. Check every card before you trust it.", { n: Number(data.created) || 0 }));
    } catch (cause) {
      setCardError(cause instanceof Error ? cause.message : t("Could not build cards from that note."));
    } finally { setGeneratingFor(""); }
  }

  function sendNoteToAI(note: Note) { navigate("/ai-tutor", { state: { context: `Study note: ${note.title}\nSubject: ${note.subject}\n\n${note.content}`, message: t("Explain this note step by step, and tell me what I am most likely to forget from it.") } }); }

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
    const spoken = parts.filter(Boolean).join(". ");
    const utterance = new SpeechSynthesisUtterance(spoken);
    const voice = deviceVoiceFor(spoken, teacherNameEn());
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

  async function checkScope(fileId: string): Promise<boolean> {
    try {
      const response = await fetch(apiUrl(`/api/study-tools/lectures/${fileId}/scope`), { credentials: "include" });
      if (!response.ok) return true;
      const data = await response.json().catch(() => ({}));
      if (!data?.mismatch) return true;
      setScopeWarning({
        fileId,
        reason: String(data.reason || ""),
        profile: data.profile ?? null,
        material: data.material ?? null,
      });
      return false;
    } catch { return true; }
  }

  async function summariseLecture(fileId: string, force = false) {
    setLectureBusy(fileId); setLectureError(null); setQuestions(null); setSummary(null);
    try {
      if (!force && !(await checkScope(fileId))) { setLectureBusy(null); return; }
      const response = await fetch(apiUrl(`/api/study-tools/lectures/${fileId}/summary`), { method: "POST", credentials: "include", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ language }) });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.code === "SHORT_TEXT" ? t("This lecture does not have enough readable text to summarise. If it is a scan, upload clearer page images.") : (apiMessage(data, t, t("Could not summarise this lecture."))));
      setSummary(data as LectureSummary);
    } catch (error) {
      setLectureError(error instanceof Error ? error.message : "Could not summarise this lecture.");
    } finally { setLectureBusy(null); }
  }

  /**
   * One map per lecture, built from that lecture only. A lecture that already has
   * a map hands the same one back, so pressing twice does not cost a second
   * generation; the server decides that, not this button.
   */
  async function makeMindMap(fileId: string) {
    setLectureBusy(fileId);
    setLectureError(null);
    try {
      const response = await fetch(apiUrl("/api/mindmaps"), {
        method: "POST",
        credentials: "include",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ fileId }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data?.message || t("The map could not be built right now."));
      if (data?.id) navigate(`/maps/${data.id}`);
    } catch (error) {
      setLectureError(error instanceof Error ? error.message : t("The map could not be built right now."));
    } finally {
      setLectureBusy(null);
    }
  }

  async function lectureQuestions(fileId: string, force = false) {
    setLectureBusy(fileId); setLectureError(null); setSummary(null); setQuestions(null);
    try {
      if (!force && !(await checkScope(fileId))) { setLectureBusy(null); return; }
      const response = await fetch(apiUrl(`/api/study-tools/lectures/${fileId}/questions`), {
        method: "POST", credentials: "include", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ count: 8 }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.code === "SHORT_TEXT" ? t("This lecture does not have enough readable text to build practice questions.") : (apiMessage(data, t, t("Could not build practice questions."))));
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
      if (!response.ok) throw new Error(apiMessage(data, t, t("Could not load this lecture.")));
      const text: string = typeof data.text === "string" ? data.text : "";
      if (!text) throw new Error(t("There is no readable text in this lecture to read aloud."));
      if (typeof window === "undefined" || !("speechSynthesis" in window)) throw new Error(t("This browser cannot read aloud."));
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
        const voice = deviceVoiceFor(queue[index], teacherNameEn());
        if (voice) utterance.voice = voice;
        utterance.rate = 0.98;
        utterance.onend = () => speakNext(index + 1);
        utterance.onerror = () => setListening(false);
        window.speechSynthesis.speak(utterance);
      };
      speakNext(0);
    } catch (error) {
      setLectureError(error instanceof Error ? error.message : t("Could not read this lecture aloud."));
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
        else silentNote = typeof data.reason === "string" ? data.reason : t("The voice is unavailable right now, so this video is silent.");
      } catch {
        silentNote = t("The voice is unavailable right now, so this video is silent.");
      }
      const figure = figureFor(card);
      const credit = figure && figure.attributionRequired
        ? [figure.credit ?? t("Creator not recorded"), figure.licence, figure.modified ? t("cropped and scaled") : ""].filter(Boolean).join(" · ")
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
      setVideoNote(silentNote ?? tn("Video ready: {n} seconds, with the voice.", { n: result.seconds.toFixed(0) }));
    } catch (error) {
      setVideoNote(error instanceof Error ? t(error.message) : t("Could not make the video in this browser."));
    } finally { setVideoBusy(false); }
  }

  return <main className="st-page ed-shell"><><AppMast /><AppRail /></><div className="st-shell"><div className="st-heading"><span className="st-eyebrow"><Brain size={15}/> {t("YOUR PERSONAL STUDY WORKSPACE")}</span><h1>{t(t("Make knowledge "))}<em>{t("stick.")}</em></h1><p>{t("Keep your own study notes and turn the hardest facts into active-recall flashcards.")}</p></div>
    <div className="st-tabs"><button className={tab === "notes" ? "active" : ""} onClick={() => { setTab("notes"); setNotice(""); }}><FileText size={17}/> {t("Notes")} <span>{notes.length}</span></button><button className={tab === "cards" ? "active" : ""} onClick={() => { setTab("cards"); setNotice(""); }}><Layers size={17}/> {t("Flashcards")} <span>{cards.length}</span></button></div>
    {notice && <div className="st-notice"><Check size={16}/>{notice}<button aria-label={t("Dismiss")} onClick={() => setNotice("")}><X size={14}/></button></div>}
    {tab === "notes" ? <div className="st-layout"><section className="st-panel"><div className="st-panel-head"><div><h2><Plus size={19}/> {t("Create a note")}</h2><p>{t("Write a summary or upload a PDF/image to extract its text.")}</p></div><div className="st-import-actions"><label className="st-import"><Upload size={16}/> {t("Import text")}<input type="file" accept=".txt,.md,.csv,text/plain,text/markdown,text/csv" onChange={importText}/></label><Link className="st-import" to="/upload-ocr"><Upload size={16}/> {t("PDF / Image OCR")}</Link><Link className="st-import" to="/oral-exam"><Brain size={16}/> {t("AI Oral Exam")}</Link><Link className="st-import" to="/advanced-tutor"><Brain size={16}/> {t("Lecture AI")}</Link><Link className="st-import" to="/question-resources"><BookOpen size={16}/> {t("Medical question resources")}</Link></div></div><form onSubmit={addNote} className="st-form"><label>{t(t("Note title"))}<input value={title} onChange={e => setTitle(e.target.value)} placeholder={t("e.g. Beta blockers, key facts")} maxLength={120} required/></label><label>{t("Subject")}<select value={subject} onChange={e => setSubject(e.target.value)}>{subjectOptions.map(s => <option key={s} value={s}>{t(s)}</option>)}</select></label><label>{t("Study content")}<textarea value={content} onChange={e => setContent(e.target.value)} placeholder={t("Add your own notes, lecture summary, or key concepts…")} rows={8} maxLength={30000} required/></label><div className="st-form-foot"><small>{tn("{n} / 30,000 characters", { n: content.length.toLocaleString() })}</small><button className="st-primary" type="submit"><Check size={16}/> {t("Save note")}</button></div></form></section><section className="st-panel"><div className="st-panel-head"><div><h2><BookOpen size={19}/> {t("Your lectures")}</h2><p>{t("One screen to revise from, the questions a professor would ask, and a voice for the walk home. Everything comes from your own upload.")}</p></div></div>
      {lectureError && <p className="st-notice" role="alert">{lectureError}</p>}
      {explainerProgress && <p className="st-notice" role="status">{explainerProgress}</p>}{explainerUrl && <video className="st-explainer" controls playsInline src={explainerUrl} />}{lectures.length ? <div className="st-lecture-list">{lectures.map(lecture => <article className="st-lecture-item" key={lecture.fileId}><div><strong>{lecture.name}</strong><small>{lecture.reading ? t("Reading the text…") : lecture.readable ? tn("{n} characters read", { n: lecture.characters.toLocaleString() }) : t("The text has not been read yet")}</small></div><div className="st-lecture-actions">{!lecture.readable && !lecture.reading && <button onClick={() => void retryRead(lecture.fileId)} disabled={lectureBusy === lecture.fileId}>{lectureBusy === lecture.fileId ? t("Reading…") : t("Read the text now")}</button>}<button disabled={!lecture.readable || lectureBusy === lecture.fileId} onClick={() => summariseLecture(lecture.fileId)}>{lectureBusy === lecture.fileId ? t("Working…") : t("One-page summary")}</button><button disabled={!lecture.readable || lectureBusy === lecture.fileId} onClick={() => lectureQuestions(lecture.fileId)}>{t(t("Practice questions"))}</button><button disabled={!lecture.readable || lectureBusy === lecture.fileId} onClick={() => void makeMindMap(lecture.fileId)}>{lectureBusy === lecture.fileId ? t("Working…") : t("Mind map")}</button><button disabled={!lecture.readable || drugBusy === lecture.fileId} onClick={() => void lectureDrugCards(lecture.fileId)}>{drugBusy === lecture.fileId ? t("Working…") : t("Drug cards")}</button><button disabled={!lecture.readable || explainerBusy === lecture.fileId} onClick={() => void lectureExplainer(lecture.fileId)}>{explainerBusy === lecture.fileId ? t("Making the video…") : t("Video")}</button><button disabled={!lecture.readable} onClick={() => (listening ? stopListening() : listenToLecture(lecture.fileId))}>{listening ? t("Stop reading") : t("Listen")}</button><button className="danger" aria-label={`Delete ${lecture.name}`} disabled={lectureBusy === lecture.fileId} onClick={() => void deleteLecture(lecture.fileId, lecture.name)}><Trash2 size={14}/> {t("Delete")}</button></div></article>)}</div> : <div className="st-empty"><Upload size={26}/><strong>{t(t("No lectures yet"))}</strong><p>{t("Upload a lecture PDF and it appears here with a summary, practice questions and a voice.")}</p></div>}
      {scopeWarning && (
        <div className="st-scope-warning" role="status">
          <strong>{t("This lecture does not match your profile")}</strong>
          <p>
            {t("Your profile says")} {[scopeWarning.profile?.year, scopeWarning.profile?.faculty].filter(Boolean).join(" · ") || t("not set")}
            {", "}
            {scopeWarning.reason}
          </p>
          <p className="st-scope-note">{t("You can fix your profile first, or carry on and the explanation will be written at your own level.")}</p>
          <div className="st-scope-actions">
            <Link className="st-import" to="/profile">{t("Fix my profile")}</Link>
            <button type="button" className="st-primary" onClick={() => { const id = scopeWarning.fileId; setScopeWarning(null); void summariseLecture(id, true); }}>{t("Explain it anyway")}</button>
          </div>
        </div>
      )}
      {summary && <div className="st-lecture-result"><header><h3 dir="auto">{summary.title}</h3><small dir="auto">{tn("From {name} only.", { name: summary.fileName ?? t("your material") })} {summary.droppedLines === 1 ? t("One line removed because the lecture did not back it up.") : summary.droppedLines > 1 ? tn("{n} lines removed because the lecture did not back them up.", { n: summary.droppedLines }) : t("Every line checked against your lecture.")}</small></header>{summary.structure.length > 0 && <section><h4>{t(t("How the lecture runs"))}</h4><ul>{summary.structure.map((line, i) => <li key={i} dir="auto">{line.text}<span className="st-quote"><span>{t("from your lecture:")}</span> <span dir="auto">“{line.quote}”</span></span></li>)}</ul></section>}{summary.definitions.length > 0 && <section><h4>{t(t("Definitions"))}</h4><ul>{summary.definitions.map((row, i) => <li key={i} dir="auto"><b>{row.term}</b>: {row.meaning}<span className="st-quote"><span>{t("from your lecture:")}</span> <span dir="auto">“{row.quote}”</span></span></li>)}</ul></section>}{summary.numbers.length > 0 && <section><h4>{t(t("Numbers to remember"))}</h4><ul>{summary.numbers.map((row, i) => <li key={i} dir="auto"><b>{row.value}</b>: {row.fact}<span className="st-quote"><span>{t("from your lecture:")}</span> <span dir="auto">“{row.quote}”</span></span></li>)}</ul></section>}{summary.traps.length > 0 && <section><h4>{t("Traps")}</h4><ul>{summary.traps.map((row, i) => <li key={i} dir="auto">{row.text}<span className="st-quote"><span>{t("from your lecture:")}</span> <span dir="auto">“{row.quote}”</span></span></li>)}</ul></section>}{summary.structure.length + summary.definitions.length + summary.numbers.length + summary.traps.length === 0 && <p className="st-figure-hint">{t("Nothing in this lecture could be backed by a direct quote, so nothing is shown rather than showing something invented.")}</p>}</div>}
      {questions && <div className="st-lecture-result"><header><h3>{t(t("Practice questions"))}</h3><small dir="auto">{t("Practice, not a prediction of your real exam.")} {tn("From {name} only.", { name: questions.fileName ?? t("your material") })}{questions.droppedQuestions === 1 ? " " + t("One question removed because the lecture did not back it up.") : questions.droppedQuestions > 1 ? " " + tn("{n} questions removed because the lecture did not back them up.", { n: questions.droppedQuestions }) : ""}</small></header><ol>{questions.questions.map((row, i) => <li key={i} dir="auto"><p className="st-question-stem">{row.stem}</p><p className="st-question-answer"><b>{t("Answer:")}</b> {row.answer}</p>{row.why && <p className="st-question-why">{row.why}</p>}<span className="st-quote"><span>{t("from your lecture:")}</span> <span dir="auto">“{row.quote}”</span></span></li>)}</ol>{questions.questions.length === 0 && <p className="st-figure-hint">{t("No question could be tied to a quote from this lecture, so none are shown.")}</p>}</div>}
      {drugCards && <div className="st-lecture-result"><header><h3>{t("Drug cards")}</h3><small>{t("Every card carries the sentence from your lecture that it came from.")}{drugDropped > 0 ? " " + (drugDropped === 1 ? t("One card removed because the lecture did not back it up.") : tn("{n} cards removed because the lecture did not back them up.", { n: drugDropped })) : ""}</small></header>
        {drugCards.length === 0 && <p className="st-figure-hint">{t("Nothing in this lecture could be backed by a direct quote, so no cards are shown.")}</p>}
        {drugCards.map((card, index) => <article className="st-drug-card" key={`${index}-${card.name.slice(0, 12)}`}>
          <header><strong dir="auto">{card.name}</strong>{card.className && <small dir="auto">{card.className}</small>}</header>
          {card.uses && <p dir="auto"><b>{t("What it is for:")}</b> {card.uses}</p>}
          {card.sideEffects && <p dir="auto"><b>{t("Watch out for:")}</b> {card.sideEffects}</p>}
          {card.memoryLine && <div className="st-drug-memory" dir="auto"><b>{t("Memory hook (an aid, not from the lecture):")}</b> {card.memoryLine}<small>{card.memoryNote}</small></div>}
          {(card.quotes ?? (card.quote ? [card.quote] : [])).map((quote, qIndex) => <span className="st-quote" key={qIndex}><span>{t("from your lecture:")}</span> <span dir="auto">“{quote}”</span></span>)}
        </article>)}
      </div>}
      </section><section className="st-panel"><div className="st-panel-head"><div><h2><BookOpen size={19}/> {t("Saved notes")}</h2><p>{t("Stored securely in your account and available when you sign in on another device.")}</p></div></div>{cardError && <p className="st-notice" role="alert">{cardError}</p>}{notes.length ? <div className="st-note-list">{notes.map(note => <article className="st-note-item" key={note.id}><div className="st-note-meta"><span>{t(note.subject)}</span><time>{date(note.updatedAt)}</time></div><h3>{note.title}</h3><p dir="auto">{note.content.slice(0, 180)}{note.content.length > 180 ? "…" : ""}</p><div className="st-note-actions"><button onClick={() => void generateCardsFromNote(note)} disabled={Boolean(generatingFor)}><Layers size={14}/> {generatingFor === note.id ? t("Building cards…") : t("Make flashcards")}</button><button onClick={() => sendNoteToAI(note)}><Send size={14}/> {t("Explain with AI")}</button><button className="danger" aria-label={`Delete ${note.title}`} onClick={() => saveNotes(notes.filter(n => n.id !== note.id))}><Trash2 size={14}/> {t("Delete")}</button></div></article>)}</div> : <div className="st-empty"><FileText size={28}/><strong>{t(t("No notes yet"))}</strong><p>{t(t("Create your first note or import a .txt, .md, or .csv file."))}</p></div>}</section></div> : <div className="st-layout st-card-layout"><section className="st-panel"><div className="st-panel-head"><div><h2><Plus size={19}/> {t("Build a flashcard")}</h2><p>{t("Use a question on the front and the answer on the back.")}</p></div></div><form onSubmit={addCard} className="st-form"><label>{t("Subject")}<select value={cardSubject} onChange={e => setCardSubject(e.target.value)}>{subjectOptions.map(s => <option key={s} value={s}>{t(s)}</option>)}</select></label><label>{t(t("Front: prompt"))}<input value={front} onChange={e => setFront(e.target.value)} placeholder={t("What is the mechanism of action?")} maxLength={500} required/></label><label>{t(t("Back: answer"))}<textarea value={back} onChange={e => setBack(e.target.value)} placeholder={t("Write the answer in your own words…")} rows={4} maxLength={3000} required/></label><label>{t(t("Mnemonic or a light line that makes it stick (optional)"))}<input value={mnemonic} onChange={e => setMnemonic(e.target.value)} placeholder={t("e.g. SAL: Slow, ACE, Low pressure")} maxLength={200}/></label><label>{t(t("Figure from your own material (optional)"))}<select value={cardFigureId} onChange={e => setCardFigureId(e.target.value)}><option value="">{t(t("No figure, clean text front"))}</option>{figures.map(figure => <option key={figure.id} value={figure.id}>{tn("Page {n}", { n: figure.page })}, {figure.credit ? figure.credit : t("your upload")}</option>)}</select></label>{figures.length === 0 && <small className="st-figure-hint">{t("Upload a lecture PDF and its figures appear here, ready to attach to a card.")}</small>}<button className="st-primary" type="submit"><Plus size={16}/> {t("Add flashcard")}</button></form></section><section className="st-panel st-review-panel"><div className="st-panel-head"><div><h2><Brain size={19}/> {t("Active recall")}</h2><p>{cards.length ? tn("{a} of {n} cards", { a: activeCard + 1, n: cards.length }) : t("Your review deck will appear here.")}</p></div></div>{currentCard ? <><div className={`st-flip ${revealed ? "is-flipped" : ""}`} role="button" tabIndex={0} aria-label={revealed ? t("Answer. Tap to flip back to the question.") : t("Question. Tap to flip for the answer.")} onClick={() => setRevealed(v => !v)} onKeyDown={e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setRevealed(v => !v); } }}><div className="st-flip-inner"><div className="st-flip-face st-flip-front"><span className="st-card-subject">{currentCard.subject}</span><small>{t("QUESTION · TAP TO FLIP")}</small>{figureFor(currentCard) ? <><div className="st-plate"><img className="st-card-figure" src={apiUrl(figureFor(currentCard)!.url)} alt=""/><div className="st-card-overlay"><p className="st-card-caption">{currentCard.front}</p>{currentCard.mnemonic && <p className="st-card-mnemonic">{currentCard.mnemonic}</p>}</div></div><Credit figure={figureFor(currentCard)!}/></> : <><strong><StructuredText text={currentCard.front} /></strong>{currentCard.mnemonic && <p className="st-card-mnemonic">{currentCard.mnemonic}</p>}</>}<span className="st-flip-hint">{t(t("Flip for the answer"))}</span></div><div className="st-flip-face st-flip-back"><span className="st-card-subject">{currentCard.subject}</span><small>{t("ANSWER")}</small><strong><StructuredText text={currentCard.back} /></strong>{currentCard.mnemonic && <p className="st-card-mnemonic">{currentCard.mnemonic}</p>}{figureFor(currentCard) && <Credit figure={figureFor(currentCard)!}/>}<span className="st-flip-hint">{t(t("Flip back to the question"))}</span></div></div></div><div className="st-play-row">{playing ? <button className="st-primary" onClick={stopPlayback}>{t("Stop reading aloud")}</button> : <button className="st-primary" onClick={startPlayback} disabled={!cards.length}>{t("Read the deck aloud")}</button>}{typeof window !== "undefined" && !("speechSynthesis" in window) && <small className="st-figure-hint">{t("This browser cannot read aloud. The cards still flip.")}</small>}<small className="st-figure-hint">{t(t("A few seconds a card, spoken by this device."))}</small>
          <button className="st-video-button" onClick={() => currentCard && makeCardVideo(currentCard)} disabled={videoBusy || !currentCard}>{videoBusy ? t("Making the video…") : t("Make a video of this card")}</button>
          {videoNote && <small className="st-figure-hint">{videoNote}</small>}
          {videoUrl && <div className="st-video-result"><video src={videoUrl} controls playsInline /><a href={videoUrl} download={`recall-dose-${currentCard?.subject ?? "card"}.webm`}>{t(t("Download the video"))}</a></div>}
        </div><div className="st-review-controls"><button disabled={cards.length < 2} onClick={() => { setActiveCard(i => (i - 1 + cards.length) % cards.length); setRevealed(false); }}><ChevronLeft size={18}/> {t("Previous")}</button><button disabled={cards.length < 2} onClick={() => { setActiveCard(i => (i + 1) % cards.length); setRevealed(false); }}>{t(t("Next "))}<ChevronRight size={18}/></button></div><div className="st-card-bottom"><span>{t(t("Keep it honest: try to recall before revealing."))}</span><button className="danger" onClick={() => { const next = cards.filter(c => c.id !== currentCard.id); saveCards(next); setActiveCard(0); setRevealed(false); }}><Trash2 size={14}/> {t("Delete card")}</button></div></> : <div className="st-empty"><Layers size={28}/><strong>{t("Your deck is empty")}</strong><p>{t(t("Add a few cards, then test yourself without looking at the answer."))}</p></div>}</section></div>}
  </div></main>;
}
