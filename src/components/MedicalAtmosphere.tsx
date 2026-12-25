import { useEffect, useRef } from "react";

const MedicalAtmosphere = () => {
  const progressRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const selector = [
      ".rd-feature-card", ".rd-journey-step", ".exam-feature", ".rd-study-demo",
      ".rd-lecture-window", ".rd-bank-sidebar", ".rd-bank-content", ".rd-bank-topic",
      ".rd-station-card", ".rd-faq-item", ".rd-lecture-output", ".insight-panel",
      ".insight-stat", ".pharma-stat", ".pharma-workspace", ".st-panel",
      ".plans-card", ".rd-stat-card", ".rd-continue-card", ".rd-today-card",
      ".rd-question-card",
    ].join(",");

    if (!("IntersectionObserver" in window)) return;
    document.documentElement.classList.add("rd-motion-ready");

    const observer = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          entry.target.classList.add("rd-is-visible");
          observer.unobserve(entry.target);
        }
      });
    }, { threshold: 0.08, rootMargin: "0px 0px -5% 0px" });

    const attach = (node: Node) => {
      if (!(node instanceof Element)) return;
      if (node.matches(selector) && !node.classList.contains("rd-scroll-reveal")) {
        node.classList.add("rd-scroll-reveal");
        observer.observe(node);
      }
      node.querySelectorAll(selector).forEach((element) => {
        if (!element.classList.contains("rd-scroll-reveal")) {
          element.classList.add("rd-scroll-reveal");
          observer.observe(element);
        }
      });
    };

    attach(document.body);
    const mutations = new MutationObserver((records) => {
      records.forEach((record) => record.addedNodes.forEach(attach));
    });
    mutations.observe(document.body, { childList: true, subtree: true });

    return () => {
      mutations.disconnect();
      observer.disconnect();
      document.documentElement.classList.remove("rd-motion-ready");
    };
  }, []);

  useEffect(() => {
    const updateProgress = () => {
      const maxScroll = document.documentElement.scrollHeight - window.innerHeight;
      const progress = maxScroll > 0 ? Math.min(1, Math.max(0, window.scrollY / maxScroll)) : 0;
      progressRef.current?.style.setProperty("--rd-scroll-progress", `${progress * 100}%`);
    };

    updateProgress();
    window.addEventListener("scroll", updateProgress, { passive: true });
    window.addEventListener("resize", updateProgress);
    return () => {
      window.removeEventListener("scroll", updateProgress);
      window.removeEventListener("resize", updateProgress);
    };
  }, []);

  return (
    <>
      <div className="rd-global-scroll-progress" ref={progressRef} aria-hidden="true" />
      <div className="rd-medical-atmosphere" aria-hidden="true">
    <svg className="rd-medical-heart" viewBox="0 0 520 520" fill="none">
      <defs>
        <linearGradient id="rdHeartStroke" x1="70" y1="70" x2="450" y2="440" gradientUnits="userSpaceOnUse">
          <stop stopColor="#B3A6D9" /><stop offset=".55" stopColor="#A06A93" /><stop offset="1" stopColor="#B3A6D9" />
        </linearGradient>
        <radialGradient id="rdHeartFill" cx="0" cy="0" r="1" gradientTransform="matrix(0 260 -240 0 260 245)" gradientUnits="userSpaceOnUse">
          <stop stopColor="#B3A6D9" stopOpacity=".18" /><stop offset="1" stopColor="#A06A93" stopOpacity="0" />
        </radialGradient>
      </defs>
      <circle cx="260" cy="260" r="218" stroke="url(#rdHeartStroke)" strokeOpacity=".16" strokeDasharray="2 13" />
      <circle cx="260" cy="260" r="184" stroke="url(#rdHeartStroke)" strokeOpacity=".12" />
      <path d="M260 430C224 398 104 311 92 217C82 144 126 101 187 109C221 113 245 137 260 164C275 137 299 113 333 109C394 101 438 144 428 217C416 311 296 398 260 430Z" fill="url(#rdHeartFill)" stroke="url(#rdHeartStroke)" strokeWidth="3.2" />
      <path d="M260 165C246 191 232 211 214 232C194 254 170 263 148 264M260 165C274 191 287 212 306 232C326 254 350 263 372 264" stroke="url(#rdHeartStroke)" strokeWidth="2.2" strokeLinecap="round" />
      <path d="M260 166C250 133 249 105 265 83C280 62 308 65 316 86C325 111 312 135 300 159" stroke="url(#rdHeartStroke)" strokeWidth="3" strokeLinecap="round" />
      <path d="M278 145C298 122 327 117 346 130C363 141 359 166 344 179C330 190 311 186 298 173" stroke="url(#rdHeartStroke)" strokeWidth="2.5" strokeLinecap="round" />
      <path d="M245 167C229 139 207 126 187 132C167 138 163 161 177 177C189 190 208 191 226 180" stroke="url(#rdHeartStroke)" strokeWidth="2.5" strokeLinecap="round" />
      <path d="M260 165C251 211 252 245 261 281C270 314 277 344 260 382" stroke="url(#rdHeartStroke)" strokeWidth="2.6" strokeLinecap="round" />
      <path d="M260 382C237 354 207 329 186 299C171 278 158 254 151 230M260 382C283 354 313 329 334 299C349 278 362 254 369 230" stroke="url(#rdHeartStroke)" strokeWidth="2" strokeLinecap="round" />
      <path d="M40 275H136L160 275L181 245L204 306L232 263L251 275H294L316 275L336 244L358 306L383 275H480" stroke="url(#rdHeartStroke)" strokeWidth="3.4" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="260" cy="275" r="6" fill="#B3A6D9" /><circle cx="92" cy="217" r="5" fill="#A06A93" /><circle cx="428" cy="217" r="5" fill="#B3A6D9" />
    </svg>
    <svg className="rd-medical-dna" viewBox="0 0 280 420" fill="none">
      <defs><linearGradient id="rdDnaStroke" x1="18" y1="20" x2="252" y2="390" gradientUnits="userSpaceOnUse"><stop stopColor="#B3A6D9" /><stop offset="1" stopColor="#A06A93" /></linearGradient></defs>
      <path d="M54 18C54 98 224 110 224 200C224 290 54 310 54 402" stroke="url(#rdDnaStroke)" strokeWidth="3" strokeLinecap="round"/>
      <path d="M224 18C224 98 54 110 54 200C54 290 224 310 224 402" stroke="url(#rdDnaStroke)" strokeWidth="3" strokeLinecap="round"/>
      <path d="M68 50H210M93 91H185M123 128H155M57 173H221M57 226H221M123 271H155M93 309H185M68 352H210" stroke="url(#rdDnaStroke)" strokeOpacity=".6" strokeWidth="2" strokeLinecap="round"/>
      <circle cx="54" cy="18" r="7" fill="#B3A6D9"/><circle cx="224" cy="402" r="7" fill="#A06A93"/>
    </svg>
    <svg className="rd-medical-molecule" viewBox="0 0 260 220" fill="none">
      <defs><linearGradient id="rdMoleculeStroke" x1="30" y1="20" x2="230" y2="200" gradientUnits="userSpaceOnUse"><stop stopColor="#B3A6D9"/><stop offset="1" stopColor="#A06A93"/></linearGradient></defs>
      <g stroke="url(#rdMoleculeStroke)" strokeWidth="2"><path d="M45 112L105 53L174 82L215 151L140 187L78 164L45 112Z"/><path d="M105 53L140 187M174 82L78 164M45 112L215 151"/></g>
      <g fill="#B3A6D9" stroke="#14101F" strokeWidth="5"><circle cx="45" cy="112" r="12"/><circle cx="105" cy="53" r="12"/><circle cx="174" cy="82" r="12"/><circle cx="215" cy="151" r="12"/><circle cx="140" cy="187" r="12"/><circle cx="78" cy="164" r="12"/></g>
    </svg>
      </div>
    </>
  );
};
export default MedicalAtmosphere;
