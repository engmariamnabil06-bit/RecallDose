import { useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useLanguage } from "../lib/i18n";
import "./flash-deck.css";

/**
 * One card at a time, flipped by hand.
 *
 * Front: the name and what it is. Back: what it is used for, what it costs, and the
 * line that makes it stick. Both faces are rendered before the flip, so nothing
 * reflows while the card is turning.
 *
 * Keyboard and screen readers are first-class here: the card itself is a button,
 * the flip is announced in a live region, and the previous and next controls are
 * ordinary buttons reachable with the tab key. The old pharma site had none of that.
 */
export type DeckCard = {
  id: string;
  name: string;
  className?: string;
  uses?: string;
  sideEffects?: string;
  memoryLine?: string;
  memoryNote?: string;
  language?: "ar" | "en";
};

/**
 * The labels inside the card follow the card, not the page.
 *
 * A student reading English can open a deck whose cards were written in Arabic;
 * the page chrome stays English and the card's own labels stay Arabic, so no
 * label ever sits in one language over content in the other.
 */
const CARD_LABELS = {
  ar: {
    name: "الاسم",
    whatItDoes: "بتعمل إيه",
    sideEffects: "الأعراض الجانبية",
    turnOver: "دوس تقلب البطاقة",
    goBack: "دوس ترجع للأمام",
    turned: "البطاقة اتقلبت على الخلف",
    backToFront: "البطاقة رجعت للأمام",
    previous: "البطاقة اللي فاتت",
    next: "البطاقة اللي بعدها",
    showAnswer: "البطاقة بتوري الإجابة. دوس تشوف الاسم.",
    showName: "البطاقة بتوري الاسم. دوس تقلبها.",
  },
  en: {
    name: "NAME",
    whatItDoes: "WHAT IT DOES",
    sideEffects: "Side effects",
    turnOver: "Tap to turn over",
    goBack: "Tap to go back",
    turned: "Card turned over",
    backToFront: "Card back to the front",
    previous: "Previous card",
    next: "Next card",
    showAnswer: "Card showing the answer. Press to see the front.",
    showName: "Card showing the name. Press to turn it over.",
  },
};

export default function FlashDeck({ cards, label, onFlip }: { cards: DeckCard[]; label?: string; onFlip?: (flipped: boolean) => void }) {
  const { t, language: pageLanguage } = useLanguage();
  const [index, setIndex] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [announcement, setAnnouncement] = useState("");
  const cardRef = useRef<HTMLButtonElement>(null);

  useEffect(() => { setFlipped(false); }, [index]);
  useEffect(() => { if (index > cards.length - 1) setIndex(0); }, [cards.length, index]);

  if (!cards.length) return null;
  const card = cards[Math.min(index, cards.length - 1)];
  // The card's own language wins; a card stored before this existed falls back to
  // the page, and Arabic content under an English page still gets Arabic labels.
  const cardLanguage: "ar" | "en" = card.language ?? (/[\u0600-\u06FF]/.test(`${card.name} ${card.uses ?? ""}`) ? "ar" : pageLanguage);
  const labels = CARD_LABELS[cardLanguage];
  const rtl = cardLanguage === "ar";

  function flip() {
    setFlipped((value) => {
      const next = !value;
      setAnnouncement(next ? labels.turned : labels.backToFront);
      onFlip?.(next);
      return next;
    });
  }

  function move(step: number) {
    setIndex((current) => (current + step + cards.length) % cards.length);
    setAnnouncement("");
    window.setTimeout(() => cardRef.current?.focus(), 0);
  }

  return (
    <section className="fd-wrap" aria-label={label ?? t("Flashcards")} lang={cardLanguage} dir={rtl ? "rtl" : "ltr"}>
      <div className="fd-stage">
        <button
          ref={cardRef}
          type="button"
          className={`fd-card ${flipped ? "is-flipped" : ""}`}
          onClick={flip}
          aria-pressed={flipped}
          aria-label={flipped ? labels.showAnswer : labels.showName}
        >
          <div className="fd-face fd-front" aria-hidden={flipped}>
            <span className="fd-kicker">{labels.name}</span>
            <h3>{card.name}</h3>
            {card.className ? <span className="fd-class">{card.className}</span> : null}
            <span className="fd-hint">{labels.turnOver}</span>
          </div>
          <div className="fd-face fd-back" aria-hidden={!flipped}>
            <span className="fd-kicker">{labels.whatItDoes}</span>
            {card.uses ? <p>{card.uses}</p> : null}
            {card.sideEffects ? <p className="fd-cost"><strong>{labels.sideEffects}:</strong> {card.sideEffects}</p> : null}
            {card.memoryLine ? <p className="fd-memory">{card.memoryLine}</p> : null}
            {card.memoryNote ? <small className="fd-memory-note">{card.memoryNote}</small> : null}
            <span className="fd-hint">{labels.goBack}</span>
          </div>
        </button>
      </div>

      <div className="fd-controls">
        <button type="button" className="fd-nav" onClick={() => move(-1)} aria-label={labels.previous}>
          {rtl ? <ChevronRight size={18} /> : <ChevronLeft size={18} />}
        </button>
        <span className="fd-count" aria-live="polite" dir="ltr">{index + 1} / {cards.length}</span>
        <button type="button" className="fd-nav" onClick={() => move(1)} aria-label={labels.next}>
          {rtl ? <ChevronLeft size={18} /> : <ChevronRight size={18} />}
        </button>
      </div>
      <p className="fd-announce" role="status" aria-live="polite">{announcement}</p>
    </section>
  );
}
