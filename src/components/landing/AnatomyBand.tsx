import { useEffect, useRef } from "react";

/**
 * The anatomy band: the one place on the page where the subject itself is the
 * picture. The plates are Servier Medical Art, CC BY 4.0, credited in the
 * footer. They drift at different speeds against the scroll, so the band reads
 * as a layer the page moves over rather than a row of stickers.
 */
const PLATES = [
  { src: "/landing/line-heart.png", label: "Cardiovascular", depth: 0.16 },
  { src: "/landing/line-brain.png", label: "Neuroanatomy", depth: 0.34 },
  { src: "/landing/line-lungs.png", label: "Respiratory", depth: 0.2 },
  { src: "/landing/line-neuron.png", label: "Histology", depth: 0.42 },
];

const AnatomyBand = () => {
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
      <div className="craft-anatomy-head">
        <span className="craft-kicker">THE ANATOMY YOU ARE ACTUALLY EXAMINED ON</span>
        <h2>
          Understand it. <span className="rd-gradient-ink">Then remember it.</span>
        </h2>
        <p>
          Every question in RecallDose sits on a real subject: the heart you are tracing, the neuron you keep
          getting wrong, the renal tubule you read twice and still could not say out loud.
        </p>
      </div>
      <div className="craft-anatomy-rail" aria-hidden="true">
        {PLATES.map((plate) => (
          <figure className="craft-plate" key={plate.src} data-depth={plate.depth}>
            <span
              className="craft-plate-art"
              style={{ WebkitMaskImage: `url(${plate.src})`, maskImage: `url(${plate.src})` }}
            />
            <figcaption>{plate.label}</figcaption>
          </figure>
        ))}
      </div>
    </section>
  );
};

export default AnatomyBand;
