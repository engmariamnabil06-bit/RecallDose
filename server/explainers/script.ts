/**
 * The script of one explanation video, written from one lecture.
 *
 * The shape is the video: four to six scenes, each a short title, two or three
 * lines for the screen, and the sentence a voice reads out. Nothing is rendered
 * here, so the same script is what the page animates today and what an exported
 * MP4 would draw later.
 *
 * Two rules come from the rest of the study tools, because a video is the most
 * convincing thing the product can show and so the easiest thing to fake:
 *
 * 1. Every scene carries the phrase from the lecture it is built on, and a scene
 *    whose phrase is not found in the lecture is dropped. A video made from a
 *    three-page handout is short, and that is the honest outcome.
 * 2. Nothing is added that the lecture does not say: no dose, no number, no
 *    recommendation that is not in the text.
 */
import { callGemini } from "../ai/study-ai.js";
import { quoteIsGrounded } from "../study-tools/lecture.js";
import { cleanDiagram, DIAGRAM_PARTS, type Diagram } from "./diagrams.js";

export type ScriptBeat = {
  title: string;
  bullets: string[];
  narration: string;
  /** The phrase in the lecture this scene is built on. */
  quote: string;
  /** The drawing this scene shows, or null when nothing in the library fits. */
  diagram: Diagram | null;
};

export type ExplainerScript = {
  title: string;
  beats: ScriptBeat[];
  model: string;
  dropped: number;
};

export class ScriptError extends Error {
  code: "NO_SCRIPT" | "TOO_SHORT" | "AI_FAILED";
  constructor(code: "NO_SCRIPT" | "TOO_SHORT" | "AI_FAILED", message: string) {
    super(message);
    this.code = code;
  }
}

const asText = (value: unknown, limit: number): string =>
  typeof value === "string" ? value.trim().slice(0, limit) : "";

const INSTRUCTION = `حوّل هذه المحاضرة إلى سكريبت فيديو شرح قصير لطالب طب بيراجع من مذكرته هو.

رجّع JSON بس، من غير أي كلام قبله أو بعده، بالشكل ده بالظبط:
{"title":"","beats":[{"title":"","bullets":["",""],"narration":"","quote":""}]}

القواعد:
- من ٤ لـ٦ مشاهد. كل مشهد: عنوان قصير (٤ كلمات كتحديد)، ونقطتين أو تلاتة قصار للشاشة، وجملتين للتعليق الصوتي.
- العربي مصري بسيط. المصطلح الطبي سِيبه بالإنجليزي زي ما هو في المحاضرة (مثال: afterload، troponin).
- quote: الجملة الحرفية من المحاضرة اللي المشهد مبني عليها، من غير أي تغيير. لازم تكون موجودة في النص زي ما هي.
- ممنوع أي رقم أو جرعة أو توصية مش موجودة في المحاضرة. لو حاجة ناقصة متقولها.
- آخر مشهد يبقى الخلاصة في سطر واحد، ومن غير رسمة (type: "none") لأنه ملخص مش شرح.
- title: عنوان الفيديو كله، أقل من ٨ كلمات.

الرسمة (diagram): كل مشهد لازم يكون له رسمة توضّح الفكرة، والكلام يبقى تعليق عليها.
اختار نوع الرسمة من الأنواع دي بس، والجزء من قايمة أجزاء النوع نفسه (ممنوع تخترع أسماء):
${Object.entries(DIAGRAM_PARTS).map(([type, parts]) => `- ${type}: ${parts.join(", ")}`).join("\n")}

shape الرسمة جوه كل مشهد:
"diagram": {
  "type": "nephron",
  "focus": ["glomerulus","bowman"],        // الأجزاء اللي التعليق بيتكلم عنها، بالترتيب، من ٢ لـ٤
  "labels": {"glomerulus":"الكبيبة", "bowman":"كبسولة بومان"},   // مفتاح = اسم الجزء بالإنجليزي زي ما هو فوق بالظبط، والقيمة = الاسم العربي اللي المحاضرة بتقوله (٤ كلمات كتحديد)
  "flow": [{"from":"afferent","to":"glomerulus","kind":"blood"}],  // المسار واللي بيتحرك
  "caption": "125 mL/min"
}
قواعد الرسمة:
- labels لازم تغطي كل جزء في focus، ومفاتيحها من أجزاء النوع اللي اخترته حرفياً (إنجليزي زي ما هو مكتوب فوق، مش عربي).
- focus و flow لازم يكونوا من أجزاء النوع اللي اخترته. لو المحاضرة مش عن حاجة ليها رسمة، حط type: "none".
- kind واحد من: blood (دم)، filtrate (راشح)، reabsorb (امتصاص للدم)، secrete (إفراز من الدم).
- caption رقم واحد بس من المحاضرة لو موجود، وإلا سيبه فاضي.
- ممنوع تحط جزء مش موجود في المحاضرة؛ الرسمة توضّح اللي المحاضرة قالته بس.`;

/** The reply as an object, salvaging a reply that was cut off mid-scene. */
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

/**
 * Writes the script. A scene whose quote is not in the lecture is dropped rather
 * than shown, and a script that loses most of its scenes is refused.
 */
export async function writeScript(input: {
  material: string;
  topic: string;
  lectureName: string;
}): Promise<ExplainerScript> {
  let result: { text: string; model: string };
  try {
    result = await callGemini({
      surface: "lecture-summary",
      material: input.material,
      json: true,
      maxOutputTokens: 1800,
      instruction: `${INSTRUCTION}

موضوع الفيديو المطلوب: "${input.topic || input.lectureName}"
اسم المحاضرة: "${input.lectureName}"`,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "unknown error";
    throw new ScriptError("AI_FAILED", message);
  }

  const parsed = parseJson(result.text);
  const rawBeats = Array.isArray(parsed?.beats) ? (parsed?.beats as unknown[]) : [];
  const beats: ScriptBeat[] = [];
  let dropped = 0;
  for (const raw of rawBeats.slice(0, 8)) {
    const item = raw as Record<string, unknown>;
    const title = asText(item.title, 90);
    const narration = asText(item.narration, 600);
    const quote = asText(item.quote, 400);
    const bullets = Array.isArray(item.bullets)
      ? item.bullets.map((bullet) => asText(bullet, 140)).filter(Boolean).slice(0, 3)
      : [];
    if (!title || !narration || bullets.length === 0) {
      dropped += 1;
      continue;
    }
    // A scene that cannot point at the sentence it came from is the model's
    // invention, not the lecture's content.
    if (!quote || !quoteIsGrounded(quote, input.material)) {
      dropped += 1;
      continue;
    }
    beats.push({ title, bullets, narration, quote, diagram: cleanDiagram(item.diagram) });
  }

  if (beats.length < 3) {
    throw new ScriptError(
      "TOO_SHORT",
      "المحاضرة دي مش فيها نص كفاية الفيديو يتبني عليه. جرّب محاضرة نصها أطول.",
    );
  }

  // The last scene is the summary, and it is text by decision: a summary is a
  // sentence about the lecture, not a structure in it, and putting a drawing
  // under it would suggest the picture explains something the words already do.
  // So whatever the model answered for that scene is dropped here, on purpose.
  const final = beats.slice(0, 7);
  if (final.length > 0) final[final.length - 1] = { ...final[final.length - 1], diagram: null };

  return {
    title: asText(parsed?.title, 120) || input.topic || input.lectureName,
    beats: final,
    model: result.model,
    dropped,
  };
}
