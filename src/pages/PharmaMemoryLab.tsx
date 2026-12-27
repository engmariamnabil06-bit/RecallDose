import { useEffect, useMemo, useState } from "react";
import AppMast from "../components/AppMast";
import AppRail from "../components/AppRail";
import { ArrowLeft, ArrowRight, BookOpen, Check, Clock3, Layers3, RotateCcw, Sparkles, Target, X } from "lucide-react";
import FlashDeck from "../components/FlashDeck";
import { Link } from "react-router-dom";
import { apiUrl } from "../lib/api";
import { useLanguage, LanguageToggle } from "../lib/i18n";
import StructuredText from "../components/StructuredText";
import { apiMessage } from "../lib/apiMessage";

type StudyCard = {
  id: string;
  front: string;
  back: string;
  subject: string;
  reviewCount: number;
  easeFactor: number;
  intervalDays: number;
  lastRating: string | null;
  nextReviewAt: string | null;
  mnemonic?: string | null;
  detail?: string | null;
};

type CardDetail = { name?: string; className?: string; uses?: string; sideEffects?: string; memoryLine?: string; memoryNote?: string };

/** A generated card keeps its six blocks on the row; older cards fall back to front/back. */
function deckCardFrom(item: StudyCard) {
  let detail: CardDetail = {};
  if (item.detail) { try { detail = JSON.parse(item.detail) as CardDetail; } catch { detail = {}; } }
  const [head, ...rest] = String(item.front || "").split(/\s+[—-]\s+/);
  return {
    id: item.id,
    name: (detail.name || head || item.front || "").trim(),
    className: detail.className || rest.join(": ").trim() || undefined,
    uses: detail.uses || String(item.back || "").trim() || undefined,
    sideEffects: detail.sideEffects || undefined,
    memoryLine: detail.memoryLine || item.mnemonic || undefined,
    memoryNote: detail.memoryNote || undefined,
    language: (detail as { language?: "ar" | "en" }).language,
  };
}

type Rating = "again" | "hard" | "easy";

export default function PharmaMemoryLab() {
  const { t, tn, language, setLanguage } = useLanguage();
  const [cards, setCards] = useState<StudyCard[]>([]);
  const [activeIndex, setActiveIndex] = useState(0);
  const [revealed, setRevealed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [filter, setFilter] = useState("All subjects");

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const response = await fetch(apiUrl("/api/study-tools/cards"), { credentials: "include" });
        const payload = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(apiMessage(payload, t, "Could not load your saved flashcards."));
        const loaded = Array.isArray(payload.cards) ? payload.cards as StudyCard[] : [];
        loaded.sort((a, b) => {
          const aDue = a.nextReviewAt ? Date.parse(a.nextReviewAt) : 0;
          const bDue = b.nextReviewAt ? Date.parse(b.nextReviewAt) : 0;
          return aDue - bDue;
        });
        if (active) setCards(loaded);
      } catch (cause) {
        if (active) setError(cause instanceof Error ? cause.message : "Could not load your cards.");
      } finally { if (active) setLoading(false); }
    }
    void load();
    return () => { active = false; };
  }, []);

  const subjects = useMemo(() => ["All subjects", ...Array.from(new Set(cards.map((card) => card.subject || "General")))], [cards]);
  const filtered = useMemo(() => filter === "All subjects" ? cards : cards.filter((card) => (card.subject || "General") === filter), [cards, filter]);
  const safeIndex = Math.min(activeIndex, Math.max(0, filtered.length - 1));
  const card = filtered[safeIndex];
  const dueCount = cards.filter((item) => !item.nextReviewAt || Date.parse(item.nextReviewAt) <= Date.now()).length;
  // Cards are written in one language; the page says so rather than showing
  // English chrome around Arabic content and leaving the reader to work it out.
  const deckLanguage: "ar" | "en" | null = (() => {
    for (const item of cards) {
      if (item.detail) {
        try {
          const parsed = JSON.parse(item.detail) as { language?: string };
          if (parsed.language === "ar" || parsed.language === "en") return parsed.language;
        } catch { /* older row */ }
      }
    }
    const first = cards[0];
    if (first) return /[\u0600-\u06FF]/.test(`${first.front} ${first.back}`) ? "ar" : "en";
    return null;
  })();

  function move(direction: -1 | 1) {
    if (!filtered.length) return;
    setActiveIndex((index) => (index + direction + filtered.length) % filtered.length);
    setRevealed(false); setNotice("");
  }

  async function rate(rating: Rating) {
    if (!card || busy) return;
    setBusy(true); setError(""); setNotice("");
    try {
      const response = await fetch(apiUrl(`/api/study-tools/cards/${card.id}/review`), {
        method: "POST", credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ rating }),
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(apiMessage(payload, t, "Could not save your review."));
      setCards((current) => current.map((item) => item.id === card.id ? { ...item, ...payload.card } : item));
      setNotice(`Saved. Review this card again in ${payload.intervalDays} day(s).`);
      setRevealed(false);
      if (safeIndex < filtered.length - 1) setActiveIndex(safeIndex + 1);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not save your review.");
    } finally { setBusy(false); }
  }

  return <main className="pharma-page ed-shell">
      <><AppMast /><AppRail /></>
    <div className="pharma-shell">
      <header className="pharma-topbar">
        <Link to="/dashboard" className="pharma-back"><ArrowLeft size={17}/> {t("Dashboard")}</Link>
        <Link to="/" className="pharma-brand"><span className="pharma-brand-mark">R</span> RECALLDOSE</Link>
        <LanguageToggle />
        <span className="pharma-preview-pill"><span/> {t("Account-backed review")}</span>
      </header>
      <section className="pharma-intro">
        <div className="pharma-eyebrow"><Sparkles size={15}/> {t("PHARMA MEMORY LAB")}</div>
        <h1>{t("Make the medicine")} <span>{t("stick.")}</span></h1>
        <p>{t("Review your own saved flashcards.")} {t("Each confidence rating updates its next review date in your account.")}</p>
        <div className="pharma-intro-meta"><span><Layers3 size={15}/> {t("Saved cards")}</span><span><RotateCcw size={15}/> {t("Spaced review")}</span><span><Target size={15}/> {t("Active recall")}</span></div>
      </section>
      <section className="pharma-stats" aria-label={t("Study summary")}>
        <article className="pharma-stat"><span className="pharma-stat-icon"><Layers3 size={18}/></span><div><strong>{cards.length.toString().padStart(2,"0")}</strong><small>{t("Saved cards")}</small></div></article>
        <article className="pharma-stat"><span className="pharma-stat-icon"><Clock3 size={18}/></span><div><strong>{dueCount.toString().padStart(2,"0")}</strong><small>{t("Due for review")}</small></div></article>
        <article className="pharma-stat"><span className="pharma-stat-icon"><Check size={18}/></span><div><strong>{cards.reduce((sum,item)=>sum+(Number(item.reviewCount)||0),0).toString().padStart(2,"0")}</strong><small>{t("Reviews recorded")}</small></div></article>
      </section>
      <section className="pharma-workspace">
        <aside className="pharma-sidebar">
          <div className="pharma-section-label">{t("YOUR STUDY SET")}</div><h2>{t("Saved flashcards")}</h2><p className="pharma-sidebar-copy">{t("The review queue is personal to your signed-in account.")}</p>
          <div className="pharma-category-list">{subjects.map((subject) => <button key={subject} className={`pharma-category ${filter === subject ? "is-active" : ""}`} onClick={() => {setFilter(subject);setActiveIndex(0);setRevealed(false);}}><span>{t(subject)}</span><small>{subject === "All subjects" ? cards.length : cards.filter((item)=> (item.subject || "General")===subject).length}</small></button>)}</div>
          <div className="pharma-sidebar-note"><BookOpen size={17}/><p>{t("Study tip: try to recall the answer before revealing it.")}</p></div>
          <Link to="/study-tools" className="pharma-outline-btn">{t("Manage flashcards")} <ArrowRight size={15}/></Link>
        </aside>
        <div className="pharma-study-area">
          {loading ? <div className="pharma-empty-state">{t("Loading your saved cards…")}</div> : error && cards.length === 0 ? <div className="pharma-empty-state">{error}</div> : card ? <>
            <div className="pharma-card-heading"><div style={{ flex: "1 1 100%", minWidth: 0 }}><span className="pharma-section-label" dir="ltr">{tn("{a} of {n} cards", { a: safeIndex + 1, n: filtered.length })}</span><h2 dir="auto" style={{ overflowWrap: "anywhere", maxWidth: "100%" }}>{card.subject || "General"}</h2></div><span className="pharma-topic-chip">{tn("{n} reviews", { n: card.reviewCount })}</span></div>
            {deckLanguage && deckLanguage !== language && (
              <p className="pharma-language-note">
                {deckLanguage === "ar"
                  ? t("These cards are written in Arabic.")
                  : t("These cards are written in English.")}
                {" "}
                <button type="button" onClick={() => setLanguage(deckLanguage)}>
                  {deckLanguage === "ar" ? t("Show the page in Arabic") : t("Show the page in English")}
                </button>
              </p>
            )}
            <FlashDeck
              cards={cards.map(deckCardFrom)}
              label={t("Saved flashcards")}
              onFlip={setRevealed}
            />
            {revealed && <div className="pharma-rating-block"><div><h3>{t("How well did you remember it?")}</h3><p>{t("Your rating sets the next review interval.")}</p></div><div className="pharma-rating-actions"><button disabled={busy} className="rating-again" onClick={()=>void rate("again")}><X size={16}/> {t("Forgot")}</button><button disabled={busy} className="rating-hard" onClick={()=>void rate("hard")}><RotateCcw size={16}/> {t("With effort")}</button><button disabled={busy} className="rating-easy" onClick={()=>void rate("easy")}><Check size={16}/> {t("Got it")}</button></div></div>}
            <div className="pharma-card-navigation"><button className="pharma-outline-btn" onClick={()=>move(-1)}><ArrowLeft size={16}/> {t("Previous")}</button><div className="pharma-progress-dots">{filtered.map((item,index)=><button key={item.id} aria-label={`Go to card ${index+1}`} className={index===safeIndex?"is-current":""} onClick={()=>{setActiveIndex(index);setRevealed(false);}}/>)}</div><button className="pharma-outline-btn" onClick={()=>move(1)}>{t("Next")} <ArrowRight size={16}/></button></div>
          </> : <div className="pharma-empty-state"><h3>{t("No saved flashcards yet")}</h3><p>{t("Create your first card in Study Tools. It will appear here automatically and its review history will be saved to your account.")}</p><Link to="/study-tools" className="pharma-primary-btn">{t("Create flashcards")} <ArrowRight size={16}/></Link></div>}
          {notice && <p className="insight-success" role="status">{notice}</p>}
          {error && <p className="insight-error" role="alert">{error}</p>}
        </div>
      </section>
      </div>
  </main>;
}
