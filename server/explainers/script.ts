/**
 * The script of one explanation video, written from one lecture.
 *
 * The shape is the video: five to seven beats, each a slide title, two or three
 * lines for the screen, and the sentence a voice reads out. Nothing is rendered
 * here, so the same script is what the page animates today and what an MP4
 * export would draw later.
 *
 * Two rules come straight from the rest of the study tools, because a video is
 * the most convincing thing the product can show and so the easiest to fake:
 *
 * 1. Every beat carries the phrase from the lecture it is built on, and a beat
 *    whose phrase is not found in the lecture is dropped. A video made from a
 *    three-page handout is short, and that is the honest outcome.
 * 2. A figure can only be one of the figures pulled out of that same lecture.
 *    The model picks a number from the list it is given; an answer outside the
 *    list is ignored rather than turned into an image from somewhere else.
 */
import { callGemini } from "../ai/study-ai.js";
import { groundedSpan, quoteIsGrounded } from "../study-tools/lecture.js";

export type ScriptFigure = { number: number; page: number; width: number; height: number };

export type ScriptBeat = {
  /** "teaching" is the model's; "provenance" is the closing line added here. */
  kind: "teaching" | "provenance";
  title: string;
  bullets: string[];
  narration: string;
  /** The phrase in the lecture this beat is built on. Empty on the closing line. */
  quote: string;
  /** 1-based number in the figure list given to the model, or null. */
  image: number | null;
  /** What the eye should look at in that figure, in Arabic. */
  focus: string;
  page: number | null;
};

export type ExplainerScript = {
  title: string;
  beats: ScriptBeat[];
  model: string;
  droppedBeats: number;
  figureCount: number;
};

export class ScriptError extends Error {
  constructor(public code: "NO_SCRIPT" | "TOO_SHORT" | "NOT_ARABIC" | "AI_FAILED", message: string) {
    super(message);
  }
}

const asText = (value: unknown): string => (typeof value === "string" ? value.trim() : "");
const asList = (value: unknown): string[] =>
  Array.isArray(value) ? value.map((item) => asText(item)).filter(Boolean).slice(0, 3) : [];

/**
 * The reply as an object.
 *
 * A control character inside a JSON string - a raw newline in the middle of an
 * Arabic narration, which a model emits now and then - makes the whole reply
 * unparseable. Replacing control characters with spaces is safe: between tokens
 * a space is legal whitespace, and inside a string it repairs the only thing
 * that was broken.
 */
function parseJson(text: string): Record<string, unknown> | null {
  const start = text.indexOf("{");
  if (start < 0) return null;
  const body = text.slice(start).replace(/[\u0000-\u001f]+/g, " ");
  const end = body.lastIndexOf("}");
  if (end > start) {
    try {
      return JSON.parse(body.slice(0, end + 1)) as Record<string, unknown>;
    } catch {
      // fall through to the salvage pass
    }
  }
  // A reply cut off mid-beat is not a broken video: everything up to the last
  // complete beat is good, so close the array and keep what arrived.
  for (let cut = end; cut > 0; cut = body.lastIndexOf("}", cut - 1)) {
    for (const suffix of ["]}", "}", "}]}"]) {
      try {
        return JSON.parse(body.slice(0, cut + 1) + suffix) as Record<string, unknown>;
      } catch {
        // try the next closing shape
      }
    }
  }
  return null;
}

/** The shape a beat has to have, so the reply can be parsed rather than repaired. */
const SCRIPT_SCHEMA = {
  type: "object",
  properties: {
    title: { type: "string" },
    beats: {
      type: "array",
      items: {
        type: "object",
        properties: {
          title: { type: "string" },
          bullets: { type: "array", items: { type: "string" } },
          narration: { type: "string" },
          quote: { type: "string" },
          image: { type: "integer" },
          focus: { type: "string" },
        },
        required: ["title", "bullets", "narration", "quote"],
      },
    },
  },
  required: ["title", "beats"],
};

/** Whether a line reads as Arabic rather than English wearing Arabic punctuation. */
export function isMostlyArabic(text: string): boolean {
  const arabic = (text.match(/[\u0600-\u06ff]/g) ?? []).length;
  const letters = (text.match(/[A-Za-z\u0600-\u06ff]/g) ?? []).length;
  return letters > 0 && arabic / letters > 0.4;
}

function instruction(input: { topic: string; subject?: string | null; figures: ScriptFigure[]; lectureName: string }) {
  const figureNote = input.figures.length
    ? `The lecture has ${input.figures.length} figure(s), listed at the end of the material as [FIGURE n — page p]. These plates are the point of a practical video: at least two beats must carry one, and two beats that carry one should use different figures when the lecture has more than one. Whenever you add "image": n (that exact number) you must also add "focus": one short Egyptian Arabic sentence telling the eye what to look at, for example "بص على اسم الدواء والتركيز المكتوب على العلبة". A beat with an image and no focus is rejected. Choose the figure whose page the beat is talking about, use only those numbers, and never attach a figure to a beat that is not about it.`
    : `This lecture has no figures, so every beat leaves "image" out.`;
  return `Write a short explanation video for a medical student, from their own lecture.
Topic: "${input.topic}"${input.subject ? ` (subject: ${input.subject})` : ""}. The lecture is "${input.lectureName}".

Return JSON only:
{"title":"","beats":[{"title":"","bullets":["",""],"narration":"","quote":"","image":1,"focus":""}]}

Rules:
- 4 to 6 beats, about 40 to 90 seconds spoken in total.
- "narration": Egyptian colloquial Arabic, a teacher talking to one student, one or two short sentences per beat. It explains, it does not read the bullets aloud.
- Keep the medical term itself in English, written in Latin letters, the way a student says it out loud: "الأقراص الـ film-coated لازم تتاخد كاملة", "اقرأ الـ generic name الأول". At most two English terms in one beat, and never a whole sentence in English.
- "title": 2 to 5 Arabic words. "bullets": 2 or 3 lines, each at most 7 words, Arabic; a drug name or a medical term may stay in English inside the Arabic line.
- "quote": the exact phrase from the material this beat is built on, copied word for word, in the material's own language. A beat without a real quote is thrown away, so never invent one.
- Say only what the material says. Never add a dose, a number, a guideline or a drug interaction the material does not contain.
- The first beat says what this is about and why it matters in practice; the last teaching beat says what to remember.
- ${figureNote}`;
}

/** One call, one script. Throws ScriptError with a code the route can explain. */
export async function writeScript(input: {
  material: string;
  topic: string;
  subject?: string | null;
  lectureName: string;
  figures: ScriptFigure[];
}): Promise<ExplainerScript> {
  const figureList = input.figures
    .map((figure) => `[FIGURE ${figure.number} — page ${figure.page} — ${figure.width}×${figure.height}]`)
    .join("\n");
  const material = figureList ? `${input.material}\n\n${figureList}` : input.material;
  const ask = instruction(input);

  const attempt = async (extra: string) => {
    try {
      return await callGemini({
        surface: "explainer-script",
        json: true,
        schema: SCRIPT_SCHEMA,
        thinking: false,
        maxOutputTokens: 8192,
        instruction: extra ? `${ask}\n${extra}` : ask,
        material,
      });
    } catch (error) {
      console.error("explainer script model failed", error instanceof Error ? error.message : "unknown error");
      throw new ScriptError("AI_FAILED", "The script writer is unavailable right now.");
    }
  };

  // A model that answers in English, is cut off, or writes too little gets
  // another chance with the rule spelled out. Three failures are reported, not
  // papered over: a video that is not grounded is worse than no video.
  let result = await attempt("");
  let parsed = parseJson(result.text);
  let beats = buildBeats(parsed, input);
  for (let retry = 1; retry < 3; retry += 1) {
    if (parsed && beats.kept.length >= 3 && beats.kept.some((beat) => isMostlyArabic(beat.narration))) break;
    console.warn(`explainer script: attempt ${retry} produced ${beats.kept.length} grounded beat(s) and ${beats.dropped} dropped; reply ${result.text.length} chars: ${result.text.slice(0, 160).replace(/\s+/g, " ")}`);
    result = await attempt(
      "IMPORTANT: answer with short beats, in Egyptian Arabic. At least four beats must survive with a quote copied word for word from the material, and every beat that carries an image must also carry a focus line.",
    );
    parsed = parseJson(result.text);
    beats = buildBeats(parsed, input);
  }

  if (!parsed || beats.kept.length < 3) {
    throw new ScriptError("TOO_SHORT", "The lecture did not give enough grounded material for a video. A longer or clearer lecture works better.");
  }
  if (!beats.kept.some((beat) => isMostlyArabic(beat.narration))) {
    throw new ScriptError("NOT_ARABIC", "The script came back in the wrong language. Try again.");
  }

  const title = asText(parsed.title) || `شرح ${input.topic}`;
  const closing: ScriptBeat = {
    kind: "provenance",
    title: "قبل ما تمشي",
    bullets: ["الشرح ده من محاضرتك", "راجعه مع المحاضرة الأصلية"],
    narration: `الشرح ده اتولد بالذكاء الاصطناعي من محاضرة ${input.lectureName}. راجعه مع المحاضرة الأصلية قبل ما تعتمد عليه.`,
    quote: "",
    image: null,
    focus: "",
    page: null,
  };

  return {
    title,
    beats: [...beats.kept, closing],
    model: result.model,
    droppedBeats: beats.dropped,
    figureCount: input.figures.length,
  };
}

/** Keeps only the beats whose quote is really in the lecture. */
function buildBeats(parsed: Record<string, unknown> | null, input: { material: string; figures: ScriptFigure[] }) {
  const rows = Array.isArray(parsed?.beats) ? parsed?.beats : [];
  const kept: ScriptBeat[] = [];
  let dropped = 0;
  for (const row of rows as unknown[]) {
    if (!row || typeof row !== "object") continue;
    const beat = row as Record<string, unknown>;
    const title = asText(beat.title);
    const narration = asText(beat.narration);
    const quote = asText(beat.quote);
    if (!title || !narration) {
      dropped += 1;
      continue;
    }
    // The strict test first, then the same tolerance the lecture summary uses:
    // a model often stitches a quote from two neighbouring sentences, and the
    // longest run of it that really is in the lecture is still the lecture.
    if (!quote || !(quoteIsGrounded(quote, input.material) || groundedSpan(quote, input.material))) {
      dropped += 1;
      console.warn("explainer script: dropped a beat whose quote is not in the lecture:", quote.slice(0, 90));
      continue;
    }
    const rawImage = Number(beat.image);
    const figure = Number.isFinite(rawImage) ? input.figures.find((item) => item.number === rawImage) : undefined;
    kept.push({
      kind: "teaching",
      title,
      bullets: asList(beat.bullets),
      narration,
      quote,
      image: figure ? figure.number : null,
      // A figure without a line telling the eye what to look at is still worth
      // showing, so it gets a plain line rather than none.
      focus: figure ? asText(beat.focus) || "بص على الشكل ده من محاضرتك." : "",
      page: figure ? figure.page : null,
    });
  }
  return { kept, dropped };
}
