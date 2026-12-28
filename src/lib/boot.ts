// The boot screen is plain HTML in index.html so it paints before the bundle
// arrives. This is what takes it away: the first screen is on the glass, and
// the screen has been up long enough to read rather than flicker.
const MIN_VISIBLE_MS = 620;

export function finishBoot(): void {
  if (typeof document === "undefined") return;
  const screen = document.getElementById("boot-screen");
  if (!screen || screen.dataset.leaving === "1") return;
  screen.dataset.leaving = "1";

  const started = Number((window as unknown as { __rdBootStart?: number }).__rdBootStart ?? Date.now());
  const remaining = Math.max(0, MIN_VISIBLE_MS - (Date.now() - started));

  window.setTimeout(() => {
    screen.classList.add("boot-out");
    window.setTimeout(() => screen.remove(), 420);
  }, remaining);
}
