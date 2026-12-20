/**
 * The blackboard: what is written, and when.
 *
 * A board line is the smallest thing a teacher writes. Each one carries three
 * things that must agree: the few words that appear on the board, the sentence
 * that is spoken while they appear, and the phrase from the lecture that proves
 * the line is hers and not the model's. A line whose phrase is not in the
 * lecture is dropped, so a board can end up shorter than planned and never
 * longer than the material supports.
 *
 * The voice leads. Every line is synthesised on its own and the engine returns
 * a time for each word, so the board writes a word exactly when it is spoken
 * rather than on a guessed timer.
 */
import { callGemini } from "../ai/study-ai.js";
import { groundedSpan, quoteIsGrounded } from "../study-tools/lecture.js";
import { explainerVoice, explainerVoiceEnglish, splitForVoices } from "./audio.js";
import { isMostlyArabic } from "./script.js";
import { ARABIC_VOICE, synthesiseWithWords } from "../study-tools/voice.js";

export type Sketch = { kind: "timeline" | "arrow" | "box" | "none"; labels: string[] };
export type BoardLine = {
  write: string;
  say: string;
  quote: string;
  sketch: Sketch;
  audio: string;
  words: { text: string; offsetMs: number; durationMs: number }[];
  durationMs: number;
};
export type Board = { lines: BoardLine[] };
export type BoardVideo = { format: "board"; title: string; kind: "theory" | "clinical"; boards: Board[]; dropped: number; model: string };

const SCHEMA = {
  type: "object",
  properties: {
    title: { type: "string" },
    boards: {
      type: "array",
      items: {
        type: "object",
        properties: {
          lines: {
            type: "array",
            items: {
              type: "object",
              properties: {
                write: { type: "string" },
                say: { type: "string" },
                quote: { type: "string" },
                sketch: {
                  type: "object",
                  properties: {
                    kind: { type: "string", enum: ["timeline", "arrow", "box", "none"] },
                    labels: { type: "array", items: { type: "string" } },
                  },
                  required: ["kind"],
                },
              },
              required: ["write", "say", "quote"],
            },
          },
        },
        required: ["lines"],
      },
    },
  },
  required: ["title", "boards"],
};

const asText = (value: unknown, limit: number) => (typeof value === "string" ? value.trim().slice(0, limit) : "");

/** Arabic words of a line, without the article or the vowel marks. */
function arabicWords(text: string): string[] {
  return (text.match(/[\u0600-\u06ff]+/g) ?? [])
    .map((word) => word.replace(/[\u064b-\u0652\u0640]/g, "").replace(/^ال/, ""))
    .filter((word) => word.length >= 3);
}

/**
 * A drawing only counts when the voice says what it draws.
 *
 * The sketch is there to carry a relationship the sentence explains: cause and
 * result, or before and after. If the narration never mentions one of the
 * labels, the student is looking at a diagram nobody talks about, so the line
 * keeps its words and loses the drawing.
 */
function sketchIsExplained(labels: string[], say: string): boolean {
  const spoken = new Set(arabicWords(say));
  return labels.length > 0 && labels.every((label) => arabicWords(label).some((word) => spoken.has(word)));
}

/**
 * Is this chalked line Arabic?
 *
 * A written line is short and often half drug names: "أعراض تسمم الـ Digoxin"
 * is Arabic even though a third of it is Latin. The narration keeps the stricter
 * test, because a sentence written in Latin letters is not Arabic at all; a
 * written line only has to be Arabic-led.
 */
function isArabicLine(text: string): boolean {
  const arabic = (text.match(/[\u0600-\u06ff]/g) ?? []).length;
  const latin = (text.match(/[A-Za-z]/g) ?? []).length;
  if (arabic < 3) return false;
  return arabic / Math.max(1, arabic + latin) >= 0.25;
}

function instruction(kind: "theory" | "clinical", topic: string) {
  const shape = kind === "theory"
    ? `This is the THEORY board: what the material says, and why it follows. Open with what it is, then the mechanism or the rule, then the one thing that trips students up.`
    : `This is the CLINICAL board: how to read a case from this material. The order is the order a doctor works in: what the patient has, what the test shows, what it means, what follows from it.

Draw exactly one sketch on this board, on the line where the material states a relationship rather than a list: an "arrow" when it says one thing causes or leads to another (the cause on one end, the result on the other), or a "timeline" when it says what happens before and after (first this, then that). The sketch must come from a relationship the material actually states, and the line's "say" must name those same two things in that same order, so the voice is explaining the drawing and not something else. Its labels are Arabic, two or three words each.`;
  return `Write a blackboard explanation for a medical student, from their own lecture material on "${topic}".
${shape}

Return JSON only:
{"title":"","boards":[{"lines":[{"write":"","say":"","quote":"","sketch":{"kind":"timeline|arrow|box|none","labels":[""]}}]}]}

Rules:
- 2 boards, each with 3 or 4 lines (never fewer than 3, and both boards must survive). A line is one thing a teacher writes and one sentence they say. The first board carries the cause and the numbers; the second carries what the doctor does about it.
- "quote" must be a short phrase copied exactly from the material, four to twelve words, so it can be found again. A line whose quote cannot be found in the material is thrown away, which is how a board ends up with two lines instead of four.
- "write": what appears on the board, at most 6 Arabic words, the way it would be chalked. Not a sentence.
- "say": one spoken sentence in Egyptian colloquial Arabic that explains the written line. Short enough to say in about 6 seconds. Write it in ARABIC SCRIPT, never in Latin letters: "الـ ACE inhibitors بيقللوا الـ mortality" and not "el-ACE inhibitors bey2allilo el-mortality". English medical terms stay in Latin letters inside the Arabic sentence.
- Write the medical meaning in clear Arabic, not a literal hybrid: "أدوية بتقلل الوفاة في الـ heart failure" and not "أدوية تحسن الـ mortality". Use the English word only for a drug name, an abbreviation or a term she would really say in English (ACEIs, ARBs, Digoxin, CHF, heart failure). A sentence that is half English is wrong.
- "write": Arabic script, the way she would chalk it, and the Arabic comes first: "الـ ACEIs بتعمل كحة ناشفة" and not "ACEIs side effect: dry cough"; "تشخيص الـ heart failure" and not "Heart Failure Diagnosis". Only the drug name or the medical term stays in Latin letters. A line written mostly in Latin letters is thrown away, so write every line in Arabic.
- "quote": the exact phrase from the material this line is built on, copied word for word. A line whose quote is not in the material is thrown away.
- "sketch": optionally a small drawing beside the line: "timeline" (2 or 3 short labels along a line), "arrow" (2 labels, from then to), "box" (1 or 2 labels in a box), or "none". Every sketch label is Arabic script, at most 3 words, like the written line. Use a sketch only where a drawing helps the idea.
- Terminology: "AF" is atrial fibrillation, which is رجفان أذيني in Arabic; atrial flutter is رفرفة أذينية. They are two different rhythms. The material names both, so name both: "فشل القلب مع رجفان أو رفرفة أذينية". Never write رفرفة for AF.
- A claim that a drug is the first choice, or that "we use" it, belongs to the material's own sentence and its own situation, and is said as the material says it: "المحاضرة بتقول إن الـ Digoxin أول اختيار في فشل القلب اللي معاه رجفان أو رفرفة أذينية" — not "الـ Digoxin هو الاختيار الأول". If the material says the drug does not improve survival, the line says that too. Add no condition the material does not state: no "مع مدرات البول" unless the material puts it there.
- Inotropes are never a general rule for acute heart failure. The material says they are more beneficial in acute CHF and that they are a short-term, intravenous treatment; say both, and say it as the material's statement: "المحاضرة بتقول إن الـ Inotropes أنفع في الـ acute HF، وبتتاخد على المدى القصير بس". Do not write a line that sounds like every acute case gets them.
- A line about treatment keeps the material's own condition: who it is for, when it is used, and what it is used for. "الـ Digoxin في الـ AF مع قصور القلب" and "الـ ACEIs في مرضى الـ heart failure اللي عندهم ضعف في الضخ", never a blanket "الـ Digoxin ممنوع" or "الـ ACEIs بتعالج". If the material limits a drug to symptoms, to a stage, or to a group of patients, the line says so; a rule stated for one situation is not a rule for every patient.
- Never invent a fact, a number, a dose or a guideline that the material does not contain.`;
}

function parseJson(text: string): Record<string, unknown> | null {
  const start = text.indexOf("{");
  if (start < 0) return null;
  const body = text.slice(start).replace(/[\u0000-\u001f]+/g, " ");
  const end = body.lastIndexOf("}");
  if (end <= start) return null;
  try {
    return JSON.parse(body.slice(0, end + 1)) as Record<string, unknown>;
  } catch {
    return null;
  }
}

/** The line's own audio, and the time each word starts in it. */
export async function speakLine(text: string, voice?: string): Promise<{ buffer: Buffer; words: BoardLine["words"]; durationMs: number }> {
  const segments = splitForVoices(text);
  const words: BoardLine["words"] = [];
  const parts: Buffer[] = [];
  let elapsed = 0;
  for (const segment of segments) {
    const chosen = segment.lang === "en" ? explainerVoiceEnglish() : voice ?? explainerVoice();
    const result = await synthesiseWithWords(segment.text, chosen);
    parts.push(result.audio);
    for (const word of result.words) words.push({ text: word.text, offsetMs: word.offsetMs + elapsed, durationMs: word.durationMs });
    elapsed += result.durationMs;
  }
  return { buffer: Buffer.concat(parts), words, durationMs: elapsed };
}

/**
 * One board video from one lecture.
 *
 * `store` writes the per-line MP3s and answers with the URL the player uses; the
 * caller owns where they live. A line that fails to speak keeps its place with
 * no audio and a duration estimated from its length, so a voice outage shortens
 * the video instead of breaking it.
 */
export async function writeBoardVideo(input: {
  material: string;
  topic: string;
  kind: "theory" | "clinical";
  lectureName: string;
  store: (index: number, audio: Buffer) => Promise<string | null>;
}): Promise<BoardVideo> {
  let parsed: Record<string, unknown> | null = null;
  let result = await callGemini({
    surface: "explainer-script",
    json: true,
    schema: SCHEMA,
    thinking: false,
    maxOutputTokens: 4096,
    instruction: instruction(input.kind, input.topic),
    material: input.material,
  });
  parsed = parseJson(result.text);

  // A board written in Latin letters is not Arabic and the voice cannot read it:
  // one more try with the rule spelled out, then the caller is told.
  const arabicLines = (value: Record<string, unknown> | null) => {
    const boards = Array.isArray(value?.boards) ? (value?.boards as unknown[]) : [];
    let count = 0;
    for (const board of boards) for (const line of ((board as { lines?: unknown[] })?.lines ?? [])) {
      const row = line as Record<string, unknown>;
      if (isMostlyArabic(String(row?.say ?? "")) && isArabicLine(String(row?.write ?? ""))) count += 1;
    }
    return count;
  };
  if (!parsed || arabicLines(parsed) < 2) {
    console.warn("board: the reply was not Arabic script; asking again.");
    result = await callGemini({
      surface: "explainer-script",
      json: true,
      schema: SCHEMA,
      thinking: false,
      maxOutputTokens: 4096,
      instruction: `${instruction(input.kind, input.topic)}\n\nIMPORTANT: the previous answer was thrown away because its board lines were written in Latin letters. Write every "write" in Arabic script, with only the drug name or the medical term in Latin letters: "الـ Digoxin مش بيحسن الـ mortality" — not "Digoxin: no mortality benefit".`,
      material: input.material,
    });
    parsed = parseJson(result.text);
  }
  if (!parsed) throw new Error("BOARD_NOT_JSON");

  let dropped = 0;
  const boards: Board[] = [];
  // One counter for the whole video, not one per board. Board two's narration
  // used to be stored over board one's (both started at line 0), so the player
  // spoke board two's words over board one's writing and board two had no voice
  // of its own. The index is the line's place in the video.
  let spokenIndex = 0;
  for (const rawBoard of Array.isArray(parsed.boards) ? parsed.boards : []) {
    const lines: BoardLine[] = [];
    for (const rawLine of (rawBoard as { lines?: unknown[] })?.lines ?? []) {
      const line = rawLine as Record<string, unknown>;
      const write = asText(line.write, 90);
      let say = asText(line.say, 220);
      const quote = asText(line.quote, 400);
      if (!write || !say) { dropped += 1; continue; }
      if (!isArabicLine(write)) {
        dropped += 1;
        console.warn("board: dropped a line written in Latin script:", write.slice(0, 60));
        continue;
      }
      if (!isMostlyArabic(say)) {
        dropped += 1;
        console.warn("board: dropped a line that is not in Arabic script:", say.slice(0, 60));
        continue;
      }
      // A lecture that calls a drug "the first choice" is making a claim about
      // its own era, not giving an instruction. Said plainly it reads as
      // treatment guidance, so the sentence carries who says it.
      const claimsPriority = /الاختيار الأول|أول اختيار|أول حل|drug of choice/i.test(say);
      const attributed = /المحاضرة|حسب المحاضرة|في المحاضرة/.test(say);
      if (claimsPriority && !attributed) say = `المحاضرة بتقول إن ${say}`;

      if (!quote || !(quoteIsGrounded(quote, input.material) || groundedSpan(quote, input.material))) {
        dropped += 1;
        console.warn("board: dropped a line whose quote is not in the lecture:", write);
        continue;
      }
      const sketchRaw = (line.sketch ?? {}) as Record<string, unknown>;
      const kind = asText(sketchRaw.kind, 12);
      const labels = (Array.isArray(sketchRaw.labels) ? sketchRaw.labels : [])
        .map((label) => asText(label, 40))
        .filter((label) => label && isMostlyArabic(label))
        .slice(0, 3);
      // An arrow needs a thing on each end, a timeline needs two points, a box
      // needs its label. A drawing short of its own labels is not a drawing.
      const neededLabels = kind === "arrow" ? 2 : kind === "timeline" ? 2 : kind === "box" ? 1 : 99;
      const drawn = ["timeline", "arrow", "box"].includes(kind) && labels.length >= neededLabels && sketchIsExplained(labels, say);
      if (["timeline", "arrow", "box"].includes(kind) && !drawn) {
        console.warn("board: dropped a drawing the narration does not mention:", labels.join(" / "));
      }
      const sketch: Sketch = drawn ? { kind: kind as Sketch["kind"], labels } : { kind: "none", labels: [] };

      let audio = "";
      let words: BoardLine["words"] = [];
      let durationMs = Math.max(3500, Math.round(say.length * 62));
      // No line goes out silent. The engine is tried again, then with the other
      // Egyptian voice, and a line that still cannot be spoken is dropped: a
      // board with one fewer line is honest, a line that says nothing is not.
      for (const voice of [undefined, FALLBACK_VOICE] as (string | undefined)[]) {
        if (audio) break;
        try {
          const spoken = await speakLine(say, voice);
          const stored = await input.store(spokenIndex, spoken.buffer);
          if (stored) {
            audio = stored;
            spokenIndex += 1;
            words = spoken.words;
            durationMs = spoken.durationMs;
          }
        } catch (error) {
          console.warn("board: line audio failed on", voice ?? "the default voice", error instanceof Error ? error.message : "unknown error");
          await new Promise((resolve) => setTimeout(resolve, 400));
        }
      }
      if (!audio) {
        dropped += 1;
        console.warn("board: dropped a line the voice could not speak:", write);
        continue;
      }
      lines.push({ write, say, quote, sketch, audio, words, durationMs });
    }
    if (lines.length >= 3) boards.push({ lines });
  }

  if (!boards.length) throw new Error("BOARD_TOO_SHORT");
  return {
    format: "board",
    title: asText(parsed.title, 120) || input.topic,
    kind: input.kind,
    boards,
    dropped,
    model: result.model,
  };
}

export const boardVoice = () => ARABIC_VOICE;

/** The second Egyptian voice, tried when the first will not speak a line. */
const FALLBACK_VOICE = process.env.EXPLAINER_VOICE_FALLBACK?.trim() || "ar-EG-ShakirNeural";
