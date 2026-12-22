import { useEffect, useState } from "react";
import { useLanguage } from "../lib/i18n";
import { ArrowRight, BrainCircuit, BookOpenCheck, Stethoscope, Sparkles } from "lucide-react";

import InstallApp from "./InstallApp";

const headline = "Hey, future doctor.";
const encouragement = "You don't have to remember everything today. Just keep showing up, one recall at a time.";

function useTypewriter(text: string, speed = 72) {
  // With reduced motion asked for, the line is simply there: no typing, and so
  // no caret to park at the end of it.
  const reduced = typeof window !== "undefined"
    && typeof window.matchMedia === "function"
    && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const [value, setValue] = useState(reduced ? text : "");
  useEffect(() => {
    if (reduced) { setValue(text); return; }
    let position = 0;
    const timer = window.setInterval(() => {
      position += 1;
      setValue(text.slice(0, position));
      if (position >= text.length) window.clearInterval(timer);
    }, speed);
    return () => window.clearInterval(timer);
  }, [text, speed, reduced]);
  return value;
}

function TypewriterLine({ text, className = "" }: { text: string; className?: string }) {
  const typed = useTypewriter(text, 30);
  // The caret exists only while there is something still being typed. Once the
  // line is complete it is removed, so nothing sits blinking at the end of it -
  // which is what a student with reduced motion used to be left with, pinned on.
  const typing = typed.length < text.length;
  return <span className={`typewriter-line ${className}`} aria-label={text}>{typed}{typing && <span className="typewriter-caret" aria-hidden="true" />}</span>;
}

const Hero = () => {
  const { t } = useLanguage();
  return (
  <section className="hero hero-modern" id="top">
    <div className="hero-grid-glow" aria-hidden="true" />
    <div className="hero-content hero-copy">
      <span className="hero-eyebrow"><span className="eyebrow-pulse" /> {t("YOUR DAILY DOSE OF MEDICAL RECALL")}</span>
      <h1><TypewriterLine text={t(headline)} /></h1>
      <p className="hero-description hero-motivation"><TypewriterLine text={t(encouragement)} /></p>
      <p className="hero-subtext">{t("A calmer way to learn medicine, remember what matters, and walk into every exam with more confidence.")}</p>
      <div className="hero-flow" aria-label={t("Learning journey")}>
        <span><BookOpenCheck size={15} /> {t("Learn")}</span><i>·</i><span><BrainCircuit size={15} /> {t("Recall")}</span><i>·</i><span><Sparkles size={15} /> {t("Master")}</span>
      </div>
      <div className="hero-actions">
        <a href="/register" className="primary-button">{t("Start your journey")} <ArrowRight size={18} /></a>
        <p>{t("Already have an account?")} <a href="/login">{t("Log in")}</a></p>
      </div>
      <InstallApp />
      <div className="hero-trustline"><span className="trust-dot" /> {t("Built for curious minds in medicine")}</div>
    </div>

    <div className="hero-visual hero-scene" aria-label={t("Recalldose learning system illustration")}>
      <div className="scene-orbit scene-orbit-a" /><div className="scene-orbit scene-orbit-b" />
      <div className="scene-halo" />
      <div className="scene-core"><div className="scene-core-icon"><Stethoscope size={34} strokeWidth={1.5} /></div><span className="scene-core-kicker">{t("YOUR MEMORY,")}</span><strong>{t("IN TRAINING")}</strong><small>{t("RECALLDOSE SYSTEM")}</small></div>
      <div className="scene-card scene-card-top"><span className="scene-card-icon violet"><BrainCircuit size={18} /></span><span><small>{t("ACTIVE RECALL")}</small><strong>{t("Make it stick")}</strong></span><span className="scene-card-spark" aria-hidden="true">✧</span></div>
      <div className="scene-card scene-card-right"><span className="scene-card-icon cyan"><BookOpenCheck size={18} /></span><span><small>{t("DAILY PRACTICE")}</small><strong>{t("One step closer")}</strong></span><span className="scene-status"><i /> {t("LIVE")}</span></div>
      <div className="scene-card scene-card-bottom"><span className="scene-mini-bars"><i /><i /><i /><i /><i /></span><span><small>{t("YOUR PROGRESS")}</small><strong>{t("Small wins add up.")}</strong></span></div>
      <div className="scene-orbit-label label-left">{t("LEARN")} <b>↗</b></div><div className="scene-orbit-label label-right">{t("REMEMBER")} <b>✳</b></div>
    </div>
  </section>
  );
};

export default Hero;
