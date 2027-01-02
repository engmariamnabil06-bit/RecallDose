/**
 * One explainer slide, drawn in the student's browser.
 *
 * The server cannot draw text: its ffmpeg build rendered every letter as an
 * empty box, English included, with the font bundled as a file and again with
 * the font embedded in the code. The browser has the fonts, shapes Arabic
 * correctly and lays out right-to-left without help, so the slide is drawn here
 * at the video's own size (1080x1920) and uploaded as a PNG. The server keeps
 * the picture, muxes it with the voice and joins the scenes.
 */

export type ExplainerBeat = { title: string; bullets: string[]; narration?: string };

const WIDTH = 1080;
const HEIGHT = 1920;
const MARGIN = 90;
const ARABIC = /[\u0600-\u06FF]/;

/** The app's own stack, with Arabic faces first so a phone never falls back to boxes. */
const FONT_STACK = "'Noto Sans Arabic', 'Segoe UI', 'Tahoma', 'Geeza Pro', system-ui, sans-serif";

/** Break a line to fit the column, keeping the words whole. */
function wrap(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const words = String(text ?? "").split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let line = "";
  for (const word of words) {
    const candidate = line ? `${line} ${word}` : word;
    if (ctx.measureText(candidate).width > maxWidth && line) {
      lines.push(line);
      line = word;
    } else {
      line = candidate;
    }
  }
  if (line) lines.push(line);
  return lines;
}

/** The slide as a PNG blob, ready to upload. */
export async function drawExplainerSlide(beat: ExplainerBeat, index: number, total: number): Promise<Blob> {
  const canvas = document.createElement("canvas");
  canvas.width = WIDTH;
  canvas.height = HEIGHT;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("This browser cannot draw the slide.");

  const background = ctx.createLinearGradient(0, 0, WIDTH, HEIGHT);
  background.addColorStop(0, "#0B1425");
  background.addColorStop(1, "#122240");
  ctx.fillStyle = background;
  ctx.fillRect(0, 0, WIDTH, HEIGHT);

  // The brand line is Latin either way, so it stays on the left.
  ctx.textAlign = "left";
  (ctx as CanvasRenderingContext2D & { direction?: string }).direction = "ltr";
  ctx.fillStyle = "#7FB2FF";
  ctx.font = `600 40px ${FONT_STACK}`;
  ctx.fillText(`RECALLDOSE · ${index + 1}/${total}`, MARGIN, 210);

  const rtl = ARABIC.test(`${beat.title} ${(beat.bullets || []).join(" ")}`);
  ctx.textAlign = rtl ? "right" : "left";
  (ctx as CanvasRenderingContext2D & { direction?: string }).direction = rtl ? "rtl" : "ltr";
  const x = rtl ? WIDTH - MARGIN : MARGIN;
  const column = WIDTH - MARGIN * 2;

  ctx.fillStyle = "#FFFFFF";
  ctx.font = `700 86px ${FONT_STACK}`;
  let y = 430;
  for (const line of wrap(ctx, beat.title, column)) {
    ctx.fillText(line, x, y);
    y += 104;
  }

  ctx.fillStyle = "#D7E4F5";
  ctx.font = `400 52px ${FONT_STACK}`;
  y = Math.max(y + 90, 760);
  for (const bullet of beat.bullets || []) {
    for (const line of wrap(ctx, `• ${bullet}`, column)) {
      ctx.fillText(line, x, y);
      y += 78;
    }
    y += 28;
  }

  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("The slide could not be made."))), "image/png");
  });
}
