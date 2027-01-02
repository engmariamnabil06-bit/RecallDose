/**
 * One explainer scene, drawn in the student's browser and drawn as motion.
 *
 * The point of the video is a fast explanation carried by pictures, so a scene
 * is a picture with a short caption that moves with the narration, not a slide
 * of bullet text. The picture is the student's own: the lecture's figures are
 * extracted on the server and each scene is given the one that fits it. A scene
 * with no figure gets a simple diagram that builds itself: a labelled shape, an
 * arrow, a second shape.
 *
 * The motion is deliberately modest. A figure drifts in slowly and its caption
 * fades up; a drawn diagram draws its arrow between the two things it compares.
 * Nothing animates anatomy the lecture did not state, because a medical student
 * notices a wrong arrow.
 *
 * The frames are recorded here with MediaRecorder and sent as one short WebM;
 * the server loops it under the voice and muxes it, exactly as it did with the
 * still. The browser draws because the server cannot: its ffmpeg build rendered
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

/** How long one scene's motion runs. The server loops it under the narration. */
const SCENE_SECONDS = 3;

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

/** One frame at time `t` seconds, out of `seconds`. */
function drawScene(
  ctx: CanvasRenderingContext2D,
  beat: ExplainerBeat,
  index: number,
  total: number,
  image: HTMLImageElement | null,
  t: number,
  seconds: number,
) {
  const progress = Math.max(0, Math.min(1, t / seconds));

  const background = ctx.createLinearGradient(0, 0, WIDTH, HEIGHT);
  background.addColorStop(0, "#0B1425");
  background.addColorStop(1, "#122240");
  ctx.fillStyle = background;
  ctx.fillRect(0, 0, WIDTH, HEIGHT);

  ctx.textAlign = "left";
  ctx.fillStyle = "#7FB2FF";
  ctx.font = `600 40px ${FONT_STACK}`;
  ctx.fillText(`RECALLDOSE · ${index + 1}/${total}`, MARGIN, 200);

  const rtl = ARABIC.test(`${beat.title} ${(beat.bullets || []).join(" ")}`);
  const align: CanvasTextAlign = rtl ? "right" : "left";
  const x = rtl ? WIDTH - MARGIN : MARGIN;
  const column = WIDTH - MARGIN * 2;

  // The caption fades up in the first half second, then stays still.
  const captionAlpha = Math.min(1, t / 0.5);
  ctx.save();
  ctx.globalAlpha = captionAlpha;
  ctx.textAlign = align;
  ctx.fillStyle = "#FFFFFF";
  ctx.font = `700 76px ${FONT_STACK}`;
  let y = 330;
  for (const line of wrap(ctx, beat.title, column)) {
    ctx.fillText(line, x, y);
    y += 92;
  }
  ctx.restore();

  if (image) {
    // The lecture's own figure, drifting in very slowly. No invented detail.
    const top = Math.max(y + 50, 470);
    const frameHeight = 1330 - top;
    roundedBox(ctx, MARGIN - 10, top - 10, WIDTH - MARGIN * 2 + 20, frameHeight + 20, 28, "#FFFFFF");
    const fit = Math.min((WIDTH - MARGIN * 2) / image.width, frameHeight / image.height);
    const zoom = 1 + 0.05 * progress;
    const drawWidth = image.width * fit * zoom;
    const drawHeight = image.height * fit * zoom;
    ctx.save();
    ctx.beginPath();
    ctx.rect(MARGIN, top, WIDTH - MARGIN * 2, frameHeight);
    ctx.clip();
    ctx.drawImage(image, (WIDTH - drawWidth) / 2, top + (frameHeight - drawHeight) / 2, drawWidth, drawHeight);
    ctx.restore();
    if (beat.figurePage) {
      ctx.textAlign = align;
      ctx.fillStyle = "#9FB3D1";
      ctx.font = `400 34px ${FONT_STACK}`;
      const credit = rtl ? `من محاضرتك، صفحة ${beat.figurePage}` : `From your lecture, page ${beat.figurePage}`;
      ctx.fillText(credit, x, 1420);
    }
    return;
  }

  // No figure: the diagram builds itself, one labelled shape, an arrow, another.
  const first = (beat.bullets?.[0] || "").trim();
  const second = (beat.bullets?.[1] || "").trim();
  const boxWidth = column;
  const boxHeight = second ? 300 : 380;
  const firstTop = Math.max(y + 90, 620);

  const firstAlpha = Math.min(1, t / 0.6);
  ctx.save();
  ctx.globalAlpha = firstAlpha;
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
  ctx.restore();

  if (!second) return;

  // The arrow draws itself between the two shapes.
  const arrowTop = firstTop + boxHeight + 40;
  const arrowGrow = Math.max(0, Math.min(1, (t - 0.7) / 0.6));
  if (arrowGrow > 0) {
    const length = 190 * arrowGrow;
    ctx.strokeStyle = "#7FB2FF";
    ctx.fillStyle = "#7FB2FF";
    ctx.lineWidth = 10;
    ctx.beginPath();
    ctx.moveTo(WIDTH / 2, arrowTop);
    ctx.lineTo(WIDTH / 2, arrowTop + length);
    ctx.stroke();
    if (arrowGrow > 0.75) {
      ctx.beginPath();
      ctx.moveTo(WIDTH / 2 - 34, arrowTop + 140);
      ctx.lineTo(WIDTH / 2, arrowTop + 190);
      ctx.lineTo(WIDTH / 2 + 34, arrowTop + 140);
      ctx.closePath();
      ctx.fill();
    }
  }

  const secondAlpha = Math.max(0, Math.min(1, (t - 1.3) / 0.6));
  if (secondAlpha <= 0) return;
  ctx.save();
  ctx.globalAlpha = secondAlpha;
  const secondTop = arrowTop + 210;
  roundedBox(ctx, MARGIN, secondTop, boxWidth, boxHeight, 34, "rgba(242,239,248,0.10)");
  ctx.fillStyle = "#E7EEF9";
  ctx.font = `500 52px ${FONT_STACK}`;
  ctx.textAlign = align;
  let secondY = secondTop + boxHeight / 2 + 16;
  for (const line of wrap(ctx, second, boxWidth - 80).slice(0, 3)) {
    ctx.fillText(line, rtl ? WIDTH - MARGIN - 40 : MARGIN + 40, secondY);
    secondY += 66;
  }
  ctx.restore();
}

function toBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("The scene could not be made."))), "image/png");
  });
}

/**
 * The scene as motion, or as one still when the browser cannot record.
 *
 * Returns the bytes and their type, because the server keeps whichever arrived
 * and muxes it the same way.
 */
export async function recordExplainerScene(
  beat: ExplainerBeat,
  index: number,
  total: number,
): Promise<{ blob: Blob; type: string }> {
  const canvas = document.createElement("canvas");
  canvas.width = WIDTH;
  canvas.height = HEIGHT;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("This browser cannot draw the scene.");

  const image = beat.figureUrl ? await loadImage(beat.figureUrl) : null;
  const canRecord = typeof MediaRecorder !== "undefined" && typeof canvas.captureStream === "function";

  if (!canRecord) {
    drawScene(ctx, beat, index, total, image, SCENE_SECONDS, SCENE_SECONDS);
    return { blob: await toBlob(canvas), type: "image/png" };
  }

  const stream = canvas.captureStream(24);
  const mimeType = MediaRecorder.isTypeSupported("video/webm;codecs=vp9") ? "video/webm;codecs=vp9" : "video/webm";
  const recorder = new MediaRecorder(stream, { mimeType, videoBitsPerSecond: 3_000_000 });
  const chunks: BlobPart[] = [];
  recorder.ondataavailable = (event) => {
    if (event.data && event.data.size) chunks.push(event.data);
  };
  const finished = new Promise<Blob>((resolve) => {
    recorder.onstop = () => resolve(new Blob(chunks, { type: "video/webm" }));
  });

  recorder.start();
  const startedAt = performance.now();
  await new Promise<void>((resolve) => {
    const step = () => {
      const t = (performance.now() - startedAt) / 1000;
      drawScene(ctx, beat, index, total, image, Math.min(t, SCENE_SECONDS), SCENE_SECONDS);
      if (t < SCENE_SECONDS) requestAnimationFrame(step);
      else resolve();
    };
    requestAnimationFrame(step);
  });
  recorder.stop();
  const blob = await finished;
  if (!blob.size) {
    drawScene(ctx, beat, index, total, image, SCENE_SECONDS, SCENE_SECONDS);
    return { blob: await toBlob(canvas), type: "image/png" };
  }
  return { blob, type: "video/webm" };
}
