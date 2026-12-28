import { useEffect } from "react";

/**
 * The site's entrance motion. Anything marked `data-reveal` fades and rises a
 * little the first time it comes into view, and an optional
 * `data-reveal-delay="120"` staggers a group. It only ever touches opacity and
 * transform, never layout, and it does nothing at all when the person has asked
 * their system for reduced motion.
 */
export function useRevealOnRoute(pathname: string) {
  useEffect(() => {
    if (typeof window === "undefined") return;
    const nodes = Array.from(document.querySelectorAll<HTMLElement>("[data-reveal]:not(.is-in)"));
    if (!nodes.length) return;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduced || !("IntersectionObserver" in window)) {
      nodes.forEach((node) => node.classList.add("is-in"));
      return;
    }
    const observer = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (!entry.isIntersecting) return;
        const node = entry.target as HTMLElement;
        const delay = Number(node.dataset.revealDelay ?? 0);
        window.setTimeout(() => node.classList.add("is-in"), Number.isFinite(delay) ? delay : 0);
        observer.unobserve(node);
      });
    }, { threshold: 0.08, rootMargin: "0px 0px -6% 0px" });
    nodes.forEach((node) => observer.observe(node));
    return () => observer.disconnect();
  }, [pathname]);
}
