/**
 * One explainer scene, drawn in the student's browser.
 *
 * The point of the video is a fast explanation carried by pictures, so a scene
 * is a picture with a short caption, not a slide of bullet text. The picture is
 * the student's own: the lecture's figures are extracted on the server and each
 * scene is given the one that fits it. A scene with no figure gets a simple
 * diagram drawn here instead, a labelled box and an arrow, which still says
 * something at a glance.
 *
 * The browser draws it because the server cannot: its ffmpeg build rendered
 * every letter as an empty box, English included.
 */

export type ExplainerBeat = {
  title: string;
  bullets: string[];
  narration?: string;
  figureUrl?: string | null;
  figurePage?: number | null;
};

const WIDTH = 1080;
const HEIGHT = 1920;
const MARGIN = 90;
const ARABIC = /[\u0600-\u06FF]/;
const FONT_STACK = "'Noto Sans Arabic', 'Segoe UI', 'Tahoma', 'Geeza Pro', system-ui, sans-serif";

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

function roundedBox(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, radius: number, fill: string) {
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
}

/** Load the lecture figure as an image the canvas can draw. */
async function loadImage(url: string): Promise<HTMLImageElement | null> {
  try {
    const response = await fetch(url, { credentials: "include" });
    if (!response.ok) return null;
    const blob = await response.blob();
    const objectUrl = URL.createObjectURL(blob);
    const image = new Image();
    image.src = objectUrl;
    await new Promise<void>((resolve, reject) => {
      image.onload = () => resolve();
      image.onerror = () => reject(new Error("figure did not load"));
    });
    URL.revokeObjectURL(objectUrl);
    return image;
  } catch {
    return null;
  }
}

/** The scene as a PNG blob, ready to upload. */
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

  // The brand line is Latin either way.
  ctx.textAlign = "left";
  ctx.fillStyle = "#7FB2FF";
  ctx.font = `600 40px ${FONT_STACK}`;
  ctx.fillText(`RECALLDOSE · ${index + 1}/${total}`, MARGIN, 200);

  const rtl = ARABIC.test(`${beat.title} ${(beat.bullets || []).join(" ")}`);
  const align: CanvasTextAlign = rtl ? "right" : "left";
  const x = rtl ? WIDTH - MARGIN : MARGIN;
  const column = WIDTH - MARGIN * 2;

  // The title is the caption: one line of words, nothing else.
  ctx.textAlign = align;
  ctx.fillStyle = "#FFFFFF";
  ctx.font = `700 76px ${FONT_STACK}`;
  let y = 330;
  for (const line of wrap(ctx, beat.title, column)) {
    ctx.fillText(line, x, y);
    y += 92;
  }

  const image = beat.figureUrl ? await loadImage(beat.figureUrl) : null;

  if (image) {
    // The lecture's own figure, as large as the frame allows, never stretched.
    const top = Math.max(y + 50, 470);
    const frameHeight = 1330 - top;
    roundedBox(ctx, MARGIN - 10, top - 10, WIDTH - MARGIN * 2 + 20, frameHeight + 20, 28, "#FFFFFF");
    const scale = Math.min((WIDTH - MARGIN * 2) / image.width, frameHeight / image.height);
    const drawWidth = image.width * scale;
    const drawHeight = image.height * scale;
    ctx.drawImage(image, (WIDTH - drawWidth) / 2, top + (frameHeight - drawHeight) / 2, drawWidth, drawHeight);
    if (beat.figurePage) {
      ctx.textAlign = align;
      ctx.fillStyle = "#9FB3D1";
      ctx.font = `400 34px ${FONT_STACK}`;
      const credit = rtl ? `من محاضرتك، صفحة ${beat.figurePage}` : `From your lecture, page ${beat.figurePage}`;
      ctx.fillText(credit, x, 1420);
    }
    return await toBlob(canvas);
  }

  // No figure for this scene: a labelled shape and an arrow, not a wall of text.
  const first = (beat.bullets?.[0] || "").trim();
  const second = (beat.bullets?.[1] || "").trim();
  const boxWidth = column;
  const boxHeight = second ? 300 : 380;
  const firstTop = Math.max(y + 90, 620);
  roundedBox(ctx, MARGIN, firstTop, boxWidth, boxHeight, 34, "rgba(127,178,255,0.14)");
  ctx.strokeStyle = "rgba(127,178,255,0.55)";
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.fillStyle = "#FFFFFF";
  ctx.font = `600 58px ${FONT_STACK}`;
  ctx.textAlign = align;
  let textY = firstTop + boxHeight / 2 - (first ? 20 : 0);
  for (const line of wrap(ctx, first || beat.title, boxWidth - 80).slice(0, 3)) {
    ctx.fillText(line, rtl ? WIDTH - MARGIN - 40 : MARGIN + 40, textY);
    textY += 70;
  }

  if (second) {
    const arrowTop = firstTop + boxHeight;
    ctx.strokeStyle = "#7FB2FF";
    ctx.fillStyle = "#7FB2FF";
    ctx.lineWidth = 10;
    ctx.beginPath();
    ctx.moveTo(WIDTH / 2, arrowTop + 40);
    ctx.lineTo(WIDTH / 2, arrowTop + 190);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(WIDTH / 2 - 34, arrowTop + 180);
    ctx.lineTo(WIDTH / 2, arrowTop + 230);
    ctx.lineTo(WIDTH / 2 + 34, arrowTop + 180);
    ctx.closePath();
    ctx.fill();

    const secondTop = arrowTop + 250;
    roundedBox(ctx, MARGIN, secondTop, boxWidth, boxHeight, 34, "rgba(242,239,248,0.10)");
    ctx.fillStyle = "#E7EEF9";
    ctx.font = `500 52px ${FONT_STACK}`;
    let secondY = secondTop + boxHeight / 2 + 16;
    for (const line of wrap(ctx, second, boxWidth - 80).slice(0, 3)) {
      ctx.fillText(line, rtl ? WIDTH - MARGIN - 40 : MARGIN + 40, secondY);
      secondY += 66;
    }
  }

  return await toBlob(canvas);
}

function toBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("The slide could not be made."))), "image/png");
  });
}
