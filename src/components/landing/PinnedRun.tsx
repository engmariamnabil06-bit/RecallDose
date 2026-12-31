import { useEffect, useRef, useState } from "react";

import { useLanguage } from "../../lib/i18n";

/**
 * The pinned run: the section holds still while the scroll walks through one
 * lecture's life inside RecallDose. The plate on the right is the subject, the
 * panel in front of it is the product, and both advance with the scroll instead
 * of arriving as four more stacked cards.
 */
const STEPS = [
  {
    plate: "/landing/anat-heart.webp",
    plateWidth: 389,
    tag: "01 · BRING THE MATERIAL IN",
    title: "A lecture goes in.",
    body: "PDF, photo or text. The figures stay attached to the material, so a question about the sinoatrial node can still show the node.",
    panel: "upload",
  },
  {
    plate: "/landing/anat-brain.webp",
    plateWidth: 431,
    tag: "02 · ANSWER BEFORE RE-READING",
    title: "A question comes back.",
    body: "Active recall first: pick an answer, then read why the other three are wrong. The explanation stays next to the option you chose.",
    panel: "question",
  },
  {
    plate: "/landing/anat-neuron.webp",
    plateWidth: 276,
    tag: "03 · KEEP THE MISSES",
    title: "The wrong answer is kept.",
    body: "Every miss is filed under its subject and topic, so the next session already knows what to bring back.",
    panel: "mistake",
  },
  {
    plate: "/landing/anat-kidney.webp",
    plateWidth: 386,
    tag: "04 · RETURN ON A RHYTHM",
    title: "The date sets the rhythm.",
    body: "Save the exam date and the review schedule follows it. Daily Dose shows what today needs, not everything you have ever read.",
    panel: "plan",
  },
];

const PinnedRun = () => {
  const { t } = useLanguage();
  const sectionRef = useRef<HTMLElement>(null);
  const [active, setActive] = useState(0);
  const [progress, setProgress] = useState(0);

  useEffect(() => {
    const section = sectionRef.current;
    if (!section) return;
    // Below 900px the section is not pinned, so there is nothing to measure.
    if (window.matchMedia("(max-width: 900px)").matches) {
      setActive(0);
      setProgress(1);
      return;
    }
    let frame = 0;

    const paint = () => {
      frame = 0;
      const rect = section.getBoundingClientRect();
      const travel = rect.height - window.innerHeight;
      const raw = travel > 0 ? -rect.top / travel : 0;
      const clamped = Math.min(Math.max(raw, 0), 1);
      setProgress(clamped);
      setActive(Math.min(STEPS.length - 1, Math.floor(clamped * STEPS.length)));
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

  const step = STEPS[active];

  return (
    <section className="craft-pinned" id="inside-the-app" ref={sectionRef} aria-label={t("Inside RecallDose, step by step")}>
      <div className="craft-pinned-sticky">
        <div className="craft-pinned-stage">
          {STEPS.map((item, index) => (
            <img
              key={item.plate}
              className={"craft-pinned-plate" + (index === active ? " is-on" : "")}
              src={item.plate}
              alt=""
              loading="lazy"
              decoding="async"
              width={item.plateWidth}
              height={520}
            />
          ))}
          <div className="craft-pinned-halo" aria-hidden="true" />
        </div>

        <div className="craft-pinned-copy">
          <span className="craft-kicker">{t("INSIDE THE APP")}</span>
          <div className="craft-pinned-track" role="progressbar" aria-valuemin={1} aria-valuemax={STEPS.length} aria-valuenow={active + 1}>
            {STEPS.map((item, index) => (
              <span key={item.tag} className={index <= active ? "is-done" : ""} style={{ ["--fill" as string]: index < active ? "100%" : index === active ? `${((progress * STEPS.length) % 1) * 100}%` : "0%" }} />
            ))}
          </div>
          {STEPS.map((item, index) => (
            <article className={"craft-pinned-step" + (index === active ? " is-on" : "")} key={item.title} aria-hidden={index !== active}>
              <span className="craft-pinned-tag">{t(item.tag)}</span>
              <h3>{t(item.title)}</h3>
              <p>{t(item.body)}</p>
            </article>
          ))}
          <span className="craft-pinned-count">
            {String(active + 1).padStart(2, "0")} <i /> {String(STEPS.length).padStart(2, "0")}
          </span>
        </div>
      </div>
    </section>
  );
};

export default PinnedRun;
