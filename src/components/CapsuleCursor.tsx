import { useEffect, useRef } from "react";
import "../styles/capsule-cursor.css";

/**
 * Spinning capsule desktop cursor.
 *
 * The approved design: a 32px two-tone capsule that turns once every 9s, with
 * the click point fixed at its centre. A CSS `cursor: url(...)` image cannot
 * animate, so the capsule is a 32px follower that tracks the pointer.
 *
 * The native arrow is hidden on the single element under the pointer and put
 * back as soon as the pointer leaves it, so text fields, links, buttons, text
 * selection and any cursor the app already defines keep working untouched.
 */

const CURSOR_SRC = "/cursor/capsule-32.png";

const NATIVE_CURSOR_SELECTOR = [
  "a",
  "button",
  "input",
  "textarea",
  "select",
  "option",
  "summary",
  "label",
  "iframe",
  '[role="button"]',
  '[role="link"]',
  '[role="tab"]',
  '[role="menuitem"]',
  '[role="checkbox"]',
  '[role="radio"]',
  '[role="switch"]',
  '[contenteditable=""]',
  '[contenteditable="true"]',
  "[data-native-cursor]",
  // The rail's icons are small enough that a 32px capsule on top of them reads
  // as an overlap rather than a cursor, so the rail keeps the native arrow.
  ".ed-rail-nav",
].join(",");

export default function CapsuleCursor() {
  const followerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const follower = followerRef.current;
    if (!follower) return;

    // Touch-only devices have no arrow to replace: leave them alone.
    const coarse = window.matchMedia("(pointer: coarse)");
    const anyFine = window.matchMedia("(any-pointer: fine)");
    const root = document.documentElement;

    let frame = 0;
    let nextX = 0;
    let nextY = 0;
    let shown: boolean | null = null;
    let hiddenEl: HTMLElement | null = null;
    let hiddenPrev = "";

    const restoreArrow = () => {
      if (!hiddenEl) return;
      hiddenEl.style.cursor = hiddenPrev;
      hiddenEl = null;
      hiddenPrev = "";
    };

    const hideArrowOn = (el: Element | null) => {
      if (hiddenEl && hiddenEl === el) return;
      restoreArrow();
      if (!(el instanceof HTMLElement)) return;
      hiddenPrev = el.style.cursor;
      el.style.setProperty("cursor", "none", "important");
      hiddenEl = el;
    };

    const paint = () => {
      frame = 0;
      follower.style.transform = `translate3d(${nextX}px, ${nextY}px, 0)`;
      const target = document.elementFromPoint(nextX, nextY);
      const keepNative = !!target?.closest?.(NATIVE_CURSOR_SELECTOR);
      if (keepNative) {
        restoreArrow();
        if (shown !== false) {
          shown = false;
          follower.style.opacity = "0";
        }
        return;
      }
      hideArrowOn(target);
      if (shown !== true) {
        shown = true;
        follower.style.opacity = "1";
      }
    };

    const onMove = (event: PointerEvent) => {
      if (event.pointerType === "touch") return;
      nextX = event.clientX;
      nextY = event.clientY;
      if (!frame) frame = requestAnimationFrame(paint);
    };

    const hide = () => {
      shown = false;
      follower.style.opacity = "0";
      restoreArrow();
    };

    // Scrolling moves the page under a still pointer. The capsule is fixed to
    // the pointer, so it holds its shape and position; only the element under
    // it changes, which paint() picks up. It used to vanish here, which read as
    // the capsule collapsing the moment the page moved.
    const onScroll = () => { if (!frame) frame = requestAnimationFrame(paint); };

    const enable = () => {
      document.addEventListener("pointermove", onMove, { passive: true });
      document.addEventListener("pointerdown", onMove, { passive: true });
      document.documentElement.addEventListener("pointerleave", hide);
      window.addEventListener("blur", hide);
      window.addEventListener("scroll", onScroll, { passive: true, capture: true });
    };

    const disable = () => {
      document.removeEventListener("pointermove", onMove);
      document.removeEventListener("pointerdown", onMove);
      document.documentElement.removeEventListener("pointerleave", hide);
      window.removeEventListener("blur", hide);
      window.removeEventListener("scroll", onScroll, { capture: true });
      hide();
    };

    const sync = () => {
      if (coarse.matches && !anyFine.matches) disable();
      else enable();
    };

    sync();
    coarse.addEventListener("change", sync);
    anyFine.addEventListener("change", sync);

    return () => {
      coarse.removeEventListener("change", sync);
      anyFine.removeEventListener("change", sync);
      if (frame) cancelAnimationFrame(frame);
      disable();
      root.classList.remove("capsule-cursor-on");
    };
  }, []);

  return (
    <div ref={followerRef} className="capsule-cursor" aria-hidden="true">
      <img src={CURSOR_SRC} alt="" width={32} height={32} draggable={false} />
    </div>
  );
}
