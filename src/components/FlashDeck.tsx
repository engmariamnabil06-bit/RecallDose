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
};

export default function FlashDeck({ cards, label, onFlip }: { cards: DeckCard[]; label?: string; onFlip?: (flipped: boolean) => void }) {
  const { t, language } = useLanguage();
  const [index, setIndex] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [announcement, setAnnouncement] = useState("");
  const cardRef = useRef<HTMLButtonElement>(null);

  useEffect(() => { setFlipped(false); }, [index]);
  useEffect(() => { if (index > cards.length - 1) setIndex(0); }, [cards.length, index]);

  if (!cards.length) return null;
  const card = cards[Math.min(index, cards.length - 1)];

  function flip() {
    setFlipped((value) => {
      const next = !value;
      setAnnouncement(next ? t("Card turned over") : t("Card back to the front"));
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
    <section className="fd-wrap" aria-label={label ?? t("Flashcards")}>
      <div className="fd-stage">
        <button
          ref={cardRef}
          type="button"
          className={`fd-card ${flipped ? "is-flipped" : ""}`}
          onClick={flip}
          aria-pressed={flipped}
          aria-label={flipped ? t("Card showing the answer. Press to see the front.") : t("Card showing the name. Press to turn it over.")}
        >
          <div className="fd-face fd-front" aria-hidden={flipped}>
            <span className="fd-kicker">{t("NAME")}</span>
            <h3>{card.name}</h3>
            {card.className ? <span className="fd-class">{card.className}</span> : null}
            <span className="fd-hint">{t("Tap to turn over")}</span>
          </div>
          <div className="fd-face fd-back" aria-hidden={!flipped}>
            <span className="fd-kicker">{t("WHAT IT DOES")}</span>
            {card.uses ? <p>{card.uses}</p> : null}
            {card.sideEffects ? <p className="fd-cost"><strong>{t("What it costs")}:</strong> {card.sideEffects}</p> : null}
            {card.memoryLine ? <p className="fd-memory">{card.memoryLine}</p> : null}
            {card.memoryNote ? <small className="fd-memory-note">{card.memoryNote}</small> : null}
            <span className="fd-hint">{t("Tap to go back")}</span>
          </div>
        </button>
      </div>

      <div className="fd-controls">
        <button type="button" className="fd-nav" onClick={() => move(-1)} aria-label={t("Previous card")}>
          {language === "ar" ? <ChevronRight size={18} /> : <ChevronLeft size={18} />}
        </button>
        <span className="fd-count" aria-live="polite" dir="ltr">{index + 1} / {cards.length}</span>
        <button type="button" className="fd-nav" onClick={() => move(1)} aria-label={t("Next card")}>
          {language === "ar" ? <ChevronLeft size={18} /> : <ChevronRight size={18} />}
        </button>
      </div>
      <p className="fd-announce" role="status" aria-live="polite">{announcement}</p>
    </section>
  );
}
