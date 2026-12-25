import { useEffect } from "react";

/**
 * The movement the landing page was missing.
 *
 * One pass over the page at mount: sections get a band treatment so the eye can
 * tell one idea from the next, blocks are marked for reveal and unblurred as
 * they enter the viewport, the hero's glows drift against the scroll, cards
 * warm their border toward the pointer, and the navbar tightens once the page
 * moves. Everything here is additive: no section has to know about it.
 */

const REVEAL_SELECTOR = "[data-craft-reveal]";

export default function LandingMotion() {
  useEffect(() => {
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const sections = Array.from(document.querySelectorAll<HTMLElement>("main > section"));

    // Banding: alternate sections, never the hero.
    sections.forEach((section, index) => {
      if (section.classList.contains("hero")) return;
      if (index % 2 === 1) section.classList.add("craft-band-up");
    });

    // Mark what moves. Headings and the first row of cards in each section
    // stagger; nothing deeper than that, so the page never feels busy.
    const marked: HTMLElement[] = [];
    sections.forEach((section) => {
      if (section.classList.contains("hero")) return;
      const container = section.firstElementChild as HTMLElement | null;
      if (!container) return;
      const blocks = Array.from(container.children).filter(
        (child): child is HTMLElement =>
          child instanceof HTMLElement && !child.classList.contains("craft-band")
      );
      blocks.slice(0, 8).forEach((block, index) => {
        block.setAttribute("data-craft-reveal", "");
        block.style.setProperty("--i", String(index));
        marked.push(block);
      });

      // Cards inside a grid arrive one after another rather than as one slab.
      const cards = Array.from(
        section.querySelectorAll<HTMLElement>(
          ".rd-feature-card, .plan-card, .rd-journey-step, .rd-faq-item, .rd-study-card, .rd-screen, .weak-spots-card"
        )
      ).slice(0, 12);
      cards.forEach((card, index) => {
        if (card.hasAttribute("data-craft-reveal")) return;
        // A card inside a block that already reveals as a unit would appear as
        // an empty shell while the block around it fades in.
        if (marked.some((block) => block !== card && block.contains(card))) return;
        card.setAttribute("data-craft-reveal", "");
        card.style.setProperty("--i", String(Math.min(index, 6)));
        marked.push(card);
      });
    });

    if (reduce) {
      marked.forEach((block) => block.classList.add("is-in"));
      return;
    }

    // Reveal once, then stop: an IntersectionObserver does no per-frame work,
    // and the timer is only a safety net for blocks a fast flick skipped.
    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (!entry.isIntersecting) return;
          entry.target.classList.add("is-in");
          observer.unobserve(entry.target);
        });
      },
      { rootMargin: "0px 0px -6% 0px", threshold: 0.01 }
    );
    marked.forEach((block) => observer.observe(block));
    const sweep = () => {
      const limit = window.innerHeight * 0.94;
      marked.forEach((block) => {
        if (block.classList.contains("is-in")) return;
        if (block.getBoundingClientRect().top <= limit) {
          block.classList.add("is-in");
          observer.unobserve(block);
        }
      });
    };
    const safety = window.setInterval(() => {
      sweep();
      if (marked.every((block) => block.classList.contains("is-in"))) window.clearInterval(safety);
    }, 900);

    // Pointer sheen on the big surfaces.
    const sheenTargets = Array.from(
      document.querySelectorAll<HTMLElement>(
        ".rd-journey-screen, .rd-question-card, .rd-feature-card, .plan-card"
      )
    );
    const onPointerMove = (event: PointerEvent) => {
      const target = (event.target as HTMLElement | null)?.closest<HTMLElement>(
        ".rd-journey-screen, .rd-question-card, .rd-feature-card, .plan-card"
      );
      if (!target) return;
      const rect = target.getBoundingClientRect();
      target.style.setProperty("--mx", `${((event.clientX - rect.left) / rect.width) * 100}%`);
      target.style.setProperty("--my", `${((event.clientY - rect.top) / rect.height) * 100}%`);
    };
    const finePointer = window.matchMedia("(pointer: fine)").matches;
    if (finePointer) document.addEventListener("pointermove", onPointerMove, { passive: true });

    // Scroll state: navbar, hero parallax.
    const glows = Array.from(document.querySelectorAll<HTMLElement>(".rd-hero-glow"));
    let scrollFrame = 0;
    const onScroll = () => {
      if (scrollFrame) return;
      scrollFrame = requestAnimationFrame(() => {
        scrollFrame = 0;
        const y = window.scrollY;
        document.body.classList.toggle("is-scrolled", y > 14);
        if (finePointer && y < window.innerHeight * 1.4) {
          glows.forEach((glow, index) => {
            const depth = index === 0 ? 0.09 : -0.06;
            glow.style.transform = `translate3d(0, ${y * depth}px, 0)`;
          });
        }
      });
    };
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });

    return () => {
      document.removeEventListener("pointermove", onPointerMove);
      observer.disconnect();
      window.removeEventListener("scroll", onScroll);
      window.clearInterval(safety);
      if (scrollFrame) cancelAnimationFrame(scrollFrame);
      document.body.classList.remove("is-scrolled");
      marked.forEach((block) => block.removeAttribute("data-craft-reveal"));
      sheenTargets.forEach((target) => {
        target.style.removeProperty("--mx");
        target.style.removeProperty("--my");
      });
    };
  }, []);

  return null;
}
