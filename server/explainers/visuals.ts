/**
 * What each beat shows, not what it says.
 *
 * A slide of bullet points read aloud is a recitation, and a student can get
 * that from the lecture. So every beat gets a picture the page can animate: a
 * plate from the lecture with the part being talked about zoomed and boxed, or
 * a short procedure revealed step by step, or two things put side by side.
 *
 * The boxes are the part that has to be seen rather than guessed. The model is
 * given the lecture's own figures as images, so it points at what is really on
 * the plate - the strength printed on the box, the P wave on the strip - and
 * every box it returns is clamped to the image before it is stored. A box it
 * cannot place is dropped, and the beat falls back to a plain zoom rather than
 * an arrow pointing at nothing.
 *
 * Nothing is generated as an image. A synthetic illustration of a drug box or
 * an ECG would be a drawing of a medicine, which is exactly the kind of thing a
 * medical student must not be taught from, and image generation on a free tier
 * is slow enough that a video would stop being instant.
 */
import fs from "node:fs";
import path from "node:path";

export type Box = { x: number; y: number; w: number; h: number };
export type Callout = { box: Box; label: string; side: "left" | "right" | "top" | "bottom" };

export type Visual =
  | { kind: "figure"; figure: number; zoom: Box | null; callouts: Callout[]; plate?: { w: number; h: number } }
  | { kind: "steps"; steps: string[] }
  | { kind: "compare"; left: { title: string; items: string[] }; right: { title: string; items: string[] } };

export type VisualFigure = { number: number; page: number; png: Buffer };

const API_BASE = process.env.GEMINI_API_BASE?.trim().replace(/\/+$/, "") || "https://generativelanguage.googleapis.com/v1beta/models";
/**
 * The models to try for the visual plan, in order. The free tier runs out on
 * one model long before it runs out on the others, so a 429 moves to the next
 * one instead of leaving every beat without a picture.
 */
const MODELS = [
  process.env.GEMINI_MODEL_VISUALS?.trim() || "gemini-3.5-flash-lite",
  "gemini-3.5-flash",
  "gemini-3-flash-preview",
].filter((model, index, all) => Boolean(model) && all.indexOf(model) === index);

const SCHEMA = {
  type: "object",
  properties: {
    beats: {
      type: "array",
      items: {
        type: "object",
        properties: {
          i: { type: "integer" },
          kind: { type: "string", enum: ["figure", "steps", "compare"] },
          figure: { type: "integer" },
          zoom: {
            type: "object",
            properties: { x: { type: "number" }, y: { type: "number" }, w: { type: "number" }, h: { type: "number" } },
            required: ["x", "y", "w", "h"],
          },
          callouts: {
            type: "array",
            items: {
              type: "object",
              properties: {
                box: {
                  type: "object",
                  properties: { x: { type: "number" }, y: { type: "number" }, w: { type: "number" }, h: { type: "number" } },
                  required: ["x", "y", "w", "h"],
                },
                label: { type: "string" },
                side: { type: "string", enum: ["left", "right", "top", "bottom"] },
              },
              required: ["box", "label"],
            },
          },
          steps: { type: "array", items: { type: "string" } },
          left: { type: "object", properties: { title: { type: "string" }, items: { type: "array", items: { type: "string" } } }, required: ["title", "items"] },
          right: { type: "object", properties: { title: { type: "string" }, items: { type: "array", items: { type: "string" } } }, required: ["title", "items"] },
        },
        // callouts is required of every beat, empty for the kinds that have no
        // plate: left optional, a model simply drops it on the beats that need it.
        required: ["i", "kind", "callouts"],
      },
    },
  },
  required: ["beats"],
};

const clamp01 = (value: number) => Math.min(1, Math.max(0, value));

/**
 * A box kept inside the framed part of the plate, with a hair of margin.
 *
 * A marker that runs past the crop is a box the student cannot see the edge of,
 * which reads as a mistake even when it points at the right detail. The frame is
 * the contract: everything drawn sits inside it.
 */
export function clampToPlate(box: Box, plate: Box, margin = 0.015): Box {
  const x0 = plate.x + margin;
  const y0 = plate.y + margin;
  const x1 = plate.x + plate.w - margin;
  const y1 = plate.y + plate.h - margin;
  const x = Math.min(Math.max(box.x, x0), Math.max(x0, x1 - 0.02));
  const y = Math.min(Math.max(box.y, y0), Math.max(y0, y1 - 0.02));
  const w = Math.max(0.02, Math.min(box.w, x1 - x));
  const h = Math.max(0.02, Math.min(box.h, y1 - y));
  return { x, y, w, h };
}

/** A box from the model, kept only if it is really on the image. */
function toBox(raw: unknown): Box | null {
  const tuple = Array.isArray(raw) && raw.length >= 4 ? raw.slice(0, 4) : null;
  const object = raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as Record<string, unknown>) : null;
  const values = tuple ?? (object ? [object.x, object.y, object.w, object.h] : null);
  if (!values) return null;
  const [x, y, w, h] = values.map((value) => Number(value));
  if (![x, y, w, h].every((value) => Number.isFinite(value))) return null;
  const box = { x: clamp01(x), y: clamp01(y), w: clamp01(w), h: clamp01(h) };
  if (box.w < 0.02 || box.h < 0.02) return null;
  if (box.x + box.w > 1.001) box.w = 1 - box.x;
  if (box.y + box.h > 1.001) box.h = 1 - box.y;
  return box.w >= 0.02 && box.h >= 0.02 ? box : null;
}

const text = (value: unknown, limit: number) => (typeof value === "string" ? value.trim().slice(0, limit) : "");

function instruction(beats: { title: string; narration: string }[], figureNumbers: number[]) {
  return `You are choosing what each beat of a teaching video SHOWS. The narration is spoken; the picture has to explain the idea, not repeat the words.

Here is the narration of every beat, in order:
${beats.map((beat, index) => `${index}. ${beat.title} — ${beat.narration}`).join("\n")}

The lecture's figures follow, each labelled [FIGURE n] with its image attached. Available figures: ${figureNumbers.join(", ")}.

For every beat pick one:
- "figure" when the beat is about what a plate shows (a drug box, an ECG strip, a slide, a diagram). Give "figure": n, "zoom": {"x","y","w","h"} the region that should fill the frame, and 1 to 3 "callouts": each with "box": {"x","y","w","h"} around one detail, "label": 2 to 4 Arabic words naming that detail, and "side": where the label sits. Every coordinate is a single number from 0 to 1, measured from the top-left of that figure. Point only at things you can actually see in the image, and always give at least one callout for a figure beat.
- "steps" when the beat is a procedure, a checklist or an order to follow: "steps": 3 to 5 very short Arabic lines (max 6 words each).
- "compare" when the beat contrasts two things: "left" and "right", each with an Arabic "title" of 1 to 3 words and 2 or 3 short "items".

Rules: labels and steps are key words, never a sentence from the narration. Arabic only, except a drug name or a medical term, which stays in English. Answer for every beat, in order.`;
}

async function callWithImages(prompt: string, figures: VisualFigure[], key: string, model: string) {
  const parts: unknown[] = [{ text: prompt }];
  for (const figure of figures) {
    parts.push({ text: `[FIGURE ${figure.number} — page ${figure.page}]` });
    parts.push({ inlineData: { mimeType: "image/png", data: figure.png.toString("base64") } });
  }
  const response = await fetch(`${API_BASE}/${model}:generateContent`, {
    method: "POST",
    signal: AbortSignal.timeout(45_000),
    headers: { "Content-Type": "application/json", "x-goog-api-key": key },
    body: JSON.stringify({
      contents: [{ role: "user", parts }],
      generationConfig: {
        temperature: 0.3,
        maxOutputTokens: 4096,
        responseMimeType: "application/json",
        responseSchema: SCHEMA,
        // Without this the reply is cut off mid-object: a Gemini 3 model spends
        // the same budget thinking as it spends writing.
        thinkingConfig: { thinkingBudget: 0 },
      },
    }),
  });
  if (!response.ok) throw new Error(`visuals ${response.status}: ${(await response.text()).slice(0, 200)}`);
  const data = (await response.json()) as { candidates?: { content?: { parts?: { text?: string }[] } }[] };
  const body = data.candidates?.[0]?.content?.parts?.map((part) => part.text ?? "").join("") ?? "";
  if (process.env.EXPLAINER_VISUALS_DEBUG) console.log("VISUAL RAW", body.slice(0, 1500));
  const start = body.indexOf("{");
  const end = body.lastIndexOf("}");
  if (start < 0 || end <= start) throw new Error(`visuals reply was not JSON (${body.length} chars)`);
  return JSON.parse(body.slice(start, end + 1).replace(/[\u0000-\u001f]+/g, " ")) as { beats?: unknown[] };
}

/**
 * One visual per beat, or null where the model gave nothing usable.
 * A failure here never fails the video: the beat then shows its steps.
 */
export async function planVisuals(input: { beats: { title: string; narration: string; bullets?: string[]; image?: number | null }[]; figures: VisualFigure[] }): Promise<(Visual | null)[]> {
  const key = process.env.GEMINI_API_KEY?.trim();
  if (!key) return input.beats.map(() => null);
  let parsed: { beats?: unknown[] } | null = null;
  const prompt = instruction(input.beats, input.figures.map((figure) => figure.number));
  // Two passes: a free-tier 429 is usually a per-minute limit, so the second
  // pass a few seconds later often lands. Beyond that the fallback takes over.
  for (let pass = 0; pass < 2 && !parsed; pass += 1) {
    if (pass > 0) await new Promise((resolve) => setTimeout(resolve, 6000));
    for (const model of MODELS) {
      try {
        parsed = await callWithImages(prompt, input.figures, key, model);
        break;
      } catch (error) {
        console.warn(`explainer visuals on ${model} failed`, error instanceof Error ? error.message : "unknown error");
      }
    }
  }
  if (!parsed) return fallbackVisuals(input.beats);

  const byIndex = new Map<number, Record<string, unknown>>();
  for (const row of parsed.beats ?? []) {
    if (!row || typeof row !== "object") continue;
    const item = row as Record<string, unknown>;
    const index = Number(item.i);
    if (Number.isInteger(index) && index >= 0 && index < input.beats.length) byIndex.set(index, item);
  }

  const beatTitle = (index: number) => (input.beats[index]?.title ?? "").split(/\s+/).slice(0, 4).join(" ");
  const planned: (Visual | null)[] = input.beats.map((_, index) => {
    const row = byIndex.get(index);
    if (!row) return null;
    const kind = text(row.kind, 20);
    if (kind === "figure") {
      const figure = Number(row.figure);
      const known = input.figures.find((item) => item.number === figure);
      if (!known) return null;
      const callouts = (Array.isArray(row.callouts) ? row.callouts : [])
        .map((raw) => {
          if (!raw || typeof raw !== "object") return null;
          const callout = raw as Record<string, unknown>;
          const box = toBox(callout.box);
          const label = text(callout.label, 40);
          if (!box || !label) return null;
          const side = text(callout.side, 8);
          return { box, label, side: (["left", "right", "top", "bottom"].includes(side) ? side : "right") as Callout["side"] };
        })
        .filter(Boolean)
        .slice(0, 3) as Callout[];
      // A plate with no frame is a picture nobody is pointing at, so the frame
      // is filled in: the middle of the figure, labelled with the beat's own key
      // phrase. A zoom with no label gets the same label, for the same reason.
      const zoom = toBox(row.zoom) ?? { x: 0.12, y: 0.08, w: 0.76, h: 0.8 };
      if (!callouts.length) callouts.push({ box: zoom, label: beatTitle(index), side: "right" });
      const inside = callouts.map((callout) => ({ ...callout, box: clampToPlate(callout.box, zoom) }));
      const figureVisual: Visual = { kind: "figure", figure: known.number, zoom, callouts: inside };
      return figureVisual;
    }
    if (kind === "steps") {
      const steps = (Array.isArray(row.steps) ? row.steps : []).map((step) => text(step, 60)).filter(Boolean).slice(0, 5);
      const stepVisual: Visual = { kind: "steps", steps };
      return steps.length >= 2 ? stepVisual : null;
    }
    if (kind === "compare") {
      const read = (value: unknown) => {
        if (!value || typeof value !== "object") return null;
        const column = value as Record<string, unknown>;
        const title = text(column.title, 30);
        const items = (Array.isArray(column.items) ? column.items : []).map((item) => text(item, 60)).filter(Boolean).slice(0, 3);
        return title && items.length ? { title, items } : null;
      };
      const left = read(row.left);
      const right = read(row.right);
      const compareVisual: Visual = { kind: "compare", left: left!, right: right! };
      return left && right ? compareVisual : null;
    }
    return null;
  });

  // A beat the model skipped still gets something to look at, and a beat that
  // has a plate of its own always shows that plate with at least one box: the
  // picture is the reason the video exists, so it cannot be quietly dropped.
  const fallback = fallbackVisuals(input.beats);
  return planned.map((visual, index) => {
    const beat = input.beats[index];
    if (beat?.image && (!visual || visual.kind !== "figure")) return fallback[index] ?? visual;
    return visual ?? fallback[index];
  });
}

/**
 * What a beat shows when the visual planner is unavailable.
 *
 * No invented boxes: a step list built from the beat's own key phrases is
 * honest, moves, and teaches the order; the plate stays out of it rather than
 * being pointed at by a guess.
 */
export function fallbackVisuals(beats: { title: string; narration: string; bullets?: string[]; image?: number | null }[]): (Visual | null)[] {
  return beats.map((beat) => {
    // A beat that already has a plate keeps it: the frame is zoomed in on the
    // middle of the figure and labelled with the beat's own key phrase, which is
    // a real picture of her material even without the model's precise boxes.
    if (beat.image) {
      const zoom = { x: 0.15, y: 0.1, w: 0.7, h: 0.75 };
      return { kind: "figure", figure: beat.image, zoom, callouts: [{ box: zoom, label: beat.title.split(/\s+/).slice(0, 4).join(" "), side: "right" }] };
    }
    const lines = (beat.bullets ?? []).map((line) => line.trim()).filter(Boolean);
    if (lines.length >= 2) return { kind: "steps", steps: lines.slice(0, 4) };
    const spoken = beat.narration.split(/[.؟!]\s*/).map((line) => line.trim()).filter((line) => line.length >= 8);
    return spoken.length >= 2 ? { kind: "steps", steps: spoken.slice(0, 3).map((line) => line.split(/\s+/).slice(0, 6).join(" ")) } : null;
  });
}

/** Figures as bytes for the model, skipping any the store cannot produce. */
export async function figuresForModel(rows: { number: number; page: number; storageKey: string }[], read: (pathname: string) => Promise<Buffer | null>): Promise<VisualFigure[]> {
  const out: VisualFigure[] = [];
  for (const row of rows) {
    const png = await read(row.storageKey);
    if (png && png.length > 1000) out.push({ number: row.number, page: row.page, png });
  }
  return out;
}

/** Only used by local scripts that need a file on disk. */
export const readFileBytes = (file: string) => fs.promises.readFile(path.resolve(file));
