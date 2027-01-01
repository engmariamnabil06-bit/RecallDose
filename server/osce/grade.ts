/**
 * Marking one station.
 *
 * Two engines, the same split the oral exam uses:
 *
 *  - "model": the study model marks the answer against the station's own answer
 *    key, checklist and the passage from the student's lecture. It is told to
 *    give credit only for what the passage supports, and to name what the answer
 *    claimed that the material does not cover.
 *  - "rubric": a deterministic grader that needs no key, so a station is still
 *    marked when no model is configured or the chain is out of allowance. It
 *    scores how many of the station's required terms and checklist steps the
 *    answer actually covers, in either language.
 *
 * Neither engine is allowed to invent a fact. The answer key and the checklist
 * come from the sealed station, which came from the lecture.
 */
import { callGemini, studyAiEnabled } from "../ai/study-ai.js";
import { coverage, sameStem, words } from "./text.js";
import type { SealedStation } from "./token.js";

export type ChecklistMark = { step: string; hit: boolean; note: string };

export type StationMark = {
  score: number;
  verdict: "correct" | "partial" | "incorrect";
  headline: string;
  feedback: string;
  checklist: ChecklistMark[];
  answerKey: string;
  quote: string;
  notCovered: string[];
  engine: "model" | "rubric";
};

type Language = "ar" | "en";

function verdictFor(score: number): StationMark["verdict"] {
  return score >= 7 ? "correct" : score >= 4 ? "partial" : "incorrect";
}

function verdictLine(verdict: StationMark["verdict"], language: Language): string {
  const ar = language === "ar";
  if (verdict === "correct") return ar ? "محطة عدّت." : "Station passed.";
  if (verdict === "partial") return ar ? "محطة ناقصة." : "Halfway through the station.";
  return ar ? "المحطة دي محتاجة مراجعة." : "This station needs another pass.";
}

/**
 * The deterministic marker: required terms, then the checklist, then whether the
 * answer is an answer rather than a word.
 */
export function rubricMark(station: SealedStation, answer: string, language: Language): StationMark {
  const ar = language === "ar";
  const spoken = words(answer);
  if (spoken.length === 0) {
    return {
      score: 0,
      verdict: "incorrect",
      headline: verdictLine("incorrect", language),
      feedback: ar ? "مفيش إجابة." : "No answer was given.",
      checklist: station.checklist.map((item) => ({ step: item.step, hit: false, note: "" })),
      answerKey: station.answer,
      quote: station.quote,
      notCovered: [],
      engine: "rubric",
    };
  }

  const keyTerms = station.mustInclude.flatMap((term) => words(term));
  const keyHit = keyTerms.length ? coverage(keyTerms, spoken).hit / keyTerms.length : 0;

  const checklist: ChecklistMark[] = station.checklist.map((item) => {
    const stepWords = Array.from(new Set(words(item.step)));
    if (stepWords.length === 0) return { step: item.step, hit: false, note: "" };
    const hitCount = coverage(stepWords, spoken).hit;
    const hit = hitCount / stepWords.length >= 0.5;
    return { step: item.step, hit, note: "" };
  });
  const stepHit = checklist.length ? checklist.filter((item) => item.hit).length / checklist.length : 0;

  const structure = spoken.length >= 6 ? 1 : spoken.length >= 3 ? 0.5 : 0;
  let score = 6 * keyHit + 3 * stepHit + 1 * structure;
  if (keyHit === 0 && stepHit < 0.2) score = Math.min(score, 2);
  score = Math.max(0, Math.min(10, Math.round(score)));
  const verdict = verdictFor(score);

  const missing = checklist.filter((item) => !item.hit).map((item) => item.step);
  const feedback = ar
    ? `${keyHit >= 0.5 ? "جبت المصطلحات الأساسية." : "الإجابة ناقصة المصطلح الأساسي."}${missing.length ? ` فاضل من التشيك ليست: ${missing.slice(0, 2).join("، ")}.` : " كل خطوات التشيك ليست موجودة."}`
    : `${keyHit >= 0.5 ? "You named the key terms." : "The key term is missing from your answer."}${missing.length ? ` Still missing from the checklist: ${missing.slice(0, 2).join("; ")}.` : " Every checklist step was covered."}`;

  return {
    score,
    verdict,
    headline: verdictLine(verdict, language),
    feedback,
    checklist,
    answerKey: station.answer,
    quote: station.quote,
    notCovered: [],
    engine: "rubric",
  };
}

type ModelReply = {
  score?: unknown;
  verdict?: unknown;
  feedback?: unknown;
  checklist?: unknown;
  outsideMaterial?: unknown;
};

async function modelMark(station: SealedStation, answer: string, language: Language): Promise<StationMark | null> {
  if (!studyAiEnabled()) return null;
  const languageRule = language === "ar"
    ? "Write the feedback in Egyptian Arabic as a clinical teacher speaking to a student. Keep medical terms in English where students say them that way."
    : "Write the feedback in clear English.";
  const checklistList = station.checklist.map((item, index) => `${index + 1}. ${item.step}`).join("\n");
  try {
    const result = await callGemini({
      surface: "osce-station",
      json: true,
      maxOutputTokens: 900,
      instruction: `You are marking one OSCE station for a ${station.faculty} student. You are given the station, the marker's checklist, the model answer, the passage from the student's own lecture that the station rests on, and the student's answer.
${languageRule}
Mark only against the passage. If the student's answer states something the passage does not support, list it in "outsideMaterial" and give it no credit. Never add a fact of your own.
A blank, off-topic or single-word answer scores 0-2. The right idea with a step or a term missing scores 4-6. The right terms and the checklist in the right order scores 8-10.
Return JSON only: {"score":0-10,"verdict":"correct|partial|incorrect","feedback":"2-3 sentences","checklist":[{"index":1,"hit":true,"note":"short reason"}],"outsideMaterial":[""]}
"checklist" must have one entry per numbered step below, with the same index.
PASSAGE FROM THE STUDENT'S MATERIAL:
"""
${station.passage}
"""
STATION: ${station.prompt}
MODEL ANSWER: ${station.answer}
CHECKLIST:
${checklistList}`,
      material: `STUDENT ANSWER: ${answer}`,
    });
    const start = result.text.indexOf("{");
    const end = result.text.lastIndexOf("}");
    if (start < 0 || end <= start) return null;
    const parsed = JSON.parse(result.text.slice(start, end + 1)) as ModelReply;
    const rawScore = typeof parsed.score === "number" ? parsed.score : Number(parsed.score);
    if (!Number.isFinite(rawScore)) return null;
    const score = Math.max(0, Math.min(10, Math.round(rawScore)));
    const verdict = parsed.verdict === "correct" || parsed.verdict === "partial" || parsed.verdict === "incorrect"
      ? parsed.verdict
      : verdictFor(score);

    const rows = Array.isArray(parsed.checklist) ? parsed.checklist : [];
    const byIndex = new Map<number, { hit: boolean; note: string }>();
    for (const row of rows) {
      if (!row || typeof row !== "object") continue;
      const record = row as Record<string, unknown>;
      const index = Number(record.index);
      if (!Number.isFinite(index)) continue;
      byIndex.set(index, {
        hit: record.hit === true,
        note: typeof record.note === "string" ? record.note.slice(0, 200) : "",
      });
    }
    // A model that forgets a step must not be read as "the student missed it":
    // an unmentioned step falls back to the deterministic check for that step.
    const fallback = rubricMark(station, answer, language);
    const checklist: ChecklistMark[] = station.checklist.map((item, index) => {
      const marked = byIndex.get(index + 1);
      if (marked) return { step: item.step, hit: marked.hit, note: marked.note };
      const guessed = fallback.checklist[index];
      return { step: item.step, hit: guessed ? guessed.hit : false, note: "" };
    });

    const notCovered = (Array.isArray(parsed.outsideMaterial) ? parsed.outsideMaterial : [])
      .filter((item): item is string => typeof item === "string" && item.trim().length > 0)
      .slice(0, 3);

    return {
      score,
      verdict,
      headline: verdictLine(verdict, language),
      feedback: typeof parsed.feedback === "string" ? parsed.feedback.slice(0, 900) : "",
      checklist,
      answerKey: station.answer,
      quote: station.quote,
      notCovered,
      engine: "model",
    };
  } catch (error) {
    console.warn("OSCE model marking failed, falling back to the checklist grader.", error instanceof Error ? error.message : "unknown error");
    return null;
  }
}

export async function markStation(station: SealedStation, answer: string, language: Language): Promise<StationMark> {
  const model = await modelMark(station, answer, language);
  if (model) return model;
  return rubricMark(station, answer, language);
}

/** Whether an answer says anything at all about the station's key terms. */
export function answerTouchesStation(station: SealedStation, answer: string): boolean {
  const spoken = words(answer);
  const keys = station.mustInclude.flatMap((term) => words(term));
  return keys.some((key) => spoken.some((word) => sameStem(word, key)));
}
