/**
 * Runs the lecture pipeline twice on the same lecture, once per model, and
 * writes both outputs side by side.
 *
 * This exists because a model change is a quality question, not a config
 * question: the free-tier allowance is what makes the switch necessary, and the
 * only honest way to accept it is to read the same lecture summarised and
 * questioned by both models and compare the Arabic and the quote grounding.
 *
 * It needs a key: GEMINI_API_KEY. Nothing here invents output - if the key is
 * missing or a model refuses, that is what the file records.
 *
 * Usage:
 *   GEMINI_API_KEY=... npx tsx scripts/compare-models.ts <lecture.txt> [out.json]
 *
 * Each model runs the same three calls the app makes for one lecture:
 * summary, practice questions, flashcards.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { callGemini } from "../server/ai/study-ai.js";

const [, , lecturePath, outPath = "model-comparison.json"] = process.argv;
if (!lecturePath) {
  console.error("usage: compare-models.ts <lecture.txt> [out.json]");
  process.exit(1);
}

const material = readFileSync(lecturePath, "utf8").slice(0, 100_000);
const models = [
  process.env.COMPARE_MODEL_A?.trim() || "gemini-3-flash-preview",
  process.env.COMPARE_MODEL_B?.trim() || "gemini-3.5-flash-lite",
];

const tasks = [
  {
    surface: "lecture-summary" as const,
    instruction:
      "لخّص المحاضرة في نقاط قصيرة، وبعد كل نقطة اقتبس الجملة من المحاضرة اللي بتقولها. اكتب بالعربي المصري البسيط.",
    maxOutputTokens: 1600,
  },
  {
    surface: "question-generation" as const,
    instruction:
      "اكتب 8 أسئلة اختيار من متعدد من المحاضرة، لكل سؤال 4 اختيارات وإجابة صحيحة واقتباس من المحاضرة بيثبت الإجابة.",
    maxOutputTokens: 2400,
  },
  {
    surface: "flashcards" as const,
    instruction: "اكتب 10 كروت مراجعة من المحاضرة، كل كارت فيه سؤال قصير وإجابة قصيرة واقتباس من المحاضرة.",
    maxOutputTokens: 2400,
  },
];

type Result = { model: string; surface: string; ok: boolean; ms: number; output?: string; answered?: string; error?: string };

const results: Result[] = [];

for (const model of models) {
  // callGemini resolves its model from these, so setting them per run is the
  // whole switch: no second code path to drift from the real one.
  process.env.GEMINI_MODEL_DEEP = model;
  process.env.GEMINI_MODEL_FAST = model;
  for (const task of tasks) {
    const started = Date.now();
    try {
      const result = await callGemini({ surface: task.surface, material, instruction: task.instruction, maxOutputTokens: task.maxOutputTokens });
      // Which model actually answered matters: the chain falls back silently, and
      // a comparison that cannot see the fallback would credit the wrong model.
      const answered = result.model;
      results.push({ model, surface: task.surface, ok: true, ms: Date.now() - started, output: result.text, answered });
      console.log(`${model.padEnd(26)} ${task.surface.padEnd(22)} ok ${Date.now() - started}ms ${result.text.length} chars (answered: ${answered})`);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      results.push({ model, surface: task.surface, ok: false, ms: Date.now() - started, error: message });
      console.log(`${model.padEnd(26)} ${task.surface.padEnd(22)} FAILED ${message.slice(0, 120)}`);
    }
  }
}

writeFileSync(outPath, JSON.stringify({ lecturePath, chars: material.length, models, results }, null, 2));
console.log(`\nwrote ${outPath}`);
