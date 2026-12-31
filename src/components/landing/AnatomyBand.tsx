import { useEffect, useRef } from "react";

import { useLanguage } from "../../lib/i18n";

/**
 * The anatomy band: the one place on the page where the subject itself is the
 * picture. The plates are Servier Medical Art, CC BY 4.0, credited in the
 * footer. They drift at different speeds against the scroll, so the band reads
 * as a layer the page moves over rather than a row of stickers.
 */
const PLATES = [
  { src: "/landing/ink-heart.webp", depth: 0.14 },
  { src: "/landing/ink-brain.webp", depth: 0.3 },
  { src: "/landing/ink-lungs.webp", depth: 0.2 },
];

/* The panel beside the drawings carries real product substance: the modules
   that exist in the build today, each linking to the section that shows it. */
const MODULES = [
  { label: "Question bank", note: "Every discipline in the Egyptian curriculum", href: "#question-bank" },
  { label: "Daily Dose & exam planner", note: "One focused task a day, to your exam date", href: "#how-it-works" },
  { label: "Exam practice", note: "Timed sittings, then a result you can read", href: "#features" },
  { label: "Mistake Bank", note: "Every miss comes back until it holds", href: "#features" },
  { label: "Notes & flashcards", note: "Built from your own lecture", href: "#features" },
  { label: "Lecture upload & OCR", note: "Your slides, searchable and grounded", href: "#features" },
  { label: "Medical AI Tutor", note: "Answers that cite your source", href: "#features" },
  { label: "AI Oral Exam", note: "Practise out loud, marked like a station", href: "#clinical-practice" },
];

const AnatomyBand = () => {
  const { t } = useLanguage();
  const sectionRef = useRef<HTMLElement>(null);

  useEffect(() => {
    const section = sectionRef.current;
    if (!section) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    // Phones skip the parallax: it is another scroll listener doing writes, and
    // the band reads fine without it.
    if (window.matchMedia("(max-width: 900px)").matches) return;

    const plates = Array.from(section.querySelectorAll<HTMLElement>("[data-depth]"));
    let frame = 0;

    const paint = () => {
      frame = 0;
      const rect = section.getBoundingClientRect();
      const progress = (window.innerHeight - rect.top) / (window.innerHeight + rect.height);
      const clamped = Math.min(Math.max(progress, 0), 1) - 0.5;
      plates.forEach((plate) => {
        const depth = Number(plate.dataset.depth || 0);
        plate.style.transform = `translate3d(0, ${(clamped * depth * 320).toFixed(1)}px, 0)`;
      });
    };

    const onScroll = () => {
      if (frame) return;
      frame = window.requestAnimationFrame(paint);
    };

    paint();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
      if (frame) window.cancelAnimationFrame(frame);
    };
  }, []);

  return (
    <section className="craft-anatomy" id="anatomy" ref={sectionRef}>
      <div className="craft-anatomy-body">
      <div className="craft-anatomy-head">
        <span className="craft-kicker">{t("THE ANATOMY YOU ARE ACTUALLY EXAMINED ON")}</span>
        <h2>
          {t("Understand it.")} <span className="rd-gradient-ink">{t("Then remember it.")}</span>
        </h2>
        <p>{t("Every question in RecallDose sits on a real subject: the heart you are tracing, the neuron you keep getting wrong, the renal tubule you read twice and still could not say out loud.")}</p>
      </div>
      <div className="craft-anatomy-rail" aria-hidden="true">
        {PLATES.map((plate) => (
          <figure className="craft-plate" key={plate.src} data-depth={plate.depth}>
            <span
              className="craft-plate-art"
              style={{ WebkitMaskImage: `url(${plate.src})`, maskImage: `url(${plate.src})` }}
            />
          </figure>
        ))}
      </div>

      <aside className="craft-anatomy-panel">
        <p className="craft-anatomy-panel-title">{t("Inside the platform")}</p>
        <ul>
          {MODULES.map((m) => (
            <li key={m.label}>
              <a href={m.href}>
                <span className="craft-anatomy-panel-label">{t(m.label)}</span>
                <span className="craft-anatomy-panel-note">{t(m.note)}</span>
              </a>
            </li>
          ))}
        </ul>
        <a className="craft-anatomy-panel-link" href="#features">
          {t("See everything inside")} <span aria-hidden="true">→</span>
        </a>
      </aside>
      </div>
    </section>
  );
};

export default AnatomyBand;
