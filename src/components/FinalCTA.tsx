import { useEffect, useRef, useState } from "react";
import { useLanguage } from "../lib/i18n";

const FinalCTA = () => {
  const { t } = useLanguage();
  const sectionRef = useRef<HTMLElement>(null);
  const [isVisible, setIsVisible] = useState(false);

  useEffect(() => {
    const section = sectionRef.current;

    if (!section) return;

    const observer = new IntersectionObserver(
      ([entry]) => {
        setIsVisible(entry.isIntersecting);
      },
      { threshold: 0.2 }
    );

    observer.observe(section);

    return () => observer.disconnect();
  }, []);

  return (
    <section
      ref={sectionRef}
      className={`final-cta-section ${
        isVisible ? "final-cta-visible" : ""
      }`}
    >
      <div className="final-cta-orb final-cta-orb-one"></div>
      <div className="final-cta-orb final-cta-orb-two"></div>

      <div className="final-cta-container">
      {/* Outlined anatomical line-art as depth around the headline, the same
          drawn register as the step visuals: no fill, no photograph. */}
      <img className="final-cta-lineart final-cta-lineart--left" src="/landing/line-heart.webp" alt="" aria-hidden="true" loading="lazy" decoding="async" width="389" height="520" />
      <img className="final-cta-lineart final-cta-lineart--right" src="/landing/line-neuron.webp" alt="" aria-hidden="true" loading="lazy" decoding="async" width="276" height="520" />

        <span className="section-eyebrow">
          {t("YOUR NEXT RECALL STARTS HERE")}
        </span>

        <h2>
          {t("Ready to become")}
          <span>{t("harder to forget?")}</span>
        </h2>

        <p>
          {t("Open today's dose.")}
          <br />
          {t("Answer what is due.")}
        </p>

        <div className="final-cta-actions">
          <a
            href="/register"
            className="final-primary-button"
          >
            {t("Start today's dose")}
            <span>→</span>
          </a>

          <a
            href="/login"
            className="final-login-link"
          >
            {t("Already have an account?")}
            <span>{t("Log in")}</span>
          </a>
        </div>

        <div className="final-cta-line">
          <span></span>
          <strong>RECALLDOSE</strong>
          <span></span>
        </div>

      </div>
    </section>
  );
};

export default FinalCTA;