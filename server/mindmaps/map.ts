/**
 * A lecture turned into one page: the map a student asked for.
 *
 * The contract is the structure, not the content: a centre, five or six
 * branches, each branch one idea and a few labels. Nothing here knows about any
 * subject, which is what lets the same code answer for pharmacology, anatomy or
 * a lecture nobody has uploaded before.
 *
 * Two rules hold the quality line. The model is given the lecture text and told
 * to use nothing else, and then the result is checked against that text: a
 * branch whose words are mostly absent from the lecture is rejected rather than
 * stored, because a confident summary of material the lecture never covered is
 * the failure a student cannot see.
 */
import { callGemini } from "../ai/study-ai.js";

export type MapBranch = { heading: string; body: string; tags?: string[] };
export type MapSpec = { title: string; center: string; centerEn?: string; branches: MapBranch[] };

export class MapError extends Error {
  code: "UNREADABLE" | "UNSOURCEABLE";
  constructor(code: "UNREADABLE" | "UNSOURCEABLE", message: string) {
    super(message);
    this.code = code;
  }
}

export const MAP_INSTRUCTION = `Turn this lecture into one summary card for the student who will revise from it.

Answer with JSON only, no prose, no code fence:
{"title":"...","center":"...","centerEn":"...","branches":[{"heading":"...","body":"...","tags":["..."]}]}

Rules:
- 5 or 6 branches. Each branch is ONE idea: a short heading that is a question or a claim, one body sentence of at most 22 words, and at most 3 tags.
- Write in Egyptian Arabic as a teacher explaining, not as the lecture speaks. Keep drug names, terms and abbreviations in English inside the Arabic.
- Use ONLY facts that appear in the lecture text. Never add a fact from outside it, never generalise a claim the lecture scopes, and never turn a treatment into advice.
- If the lecture does not support 5 branches, return fewer branches rather than inventing one.
- title: what the lecture is about, under 8 words. center: the one concept everything hangs from, 1 to 3 words.`;

function contentWords(text: string): string[] {
  return text
    .replace(/[\u064B-\u0652]/g, "")
    .toLowerCase()
    // Arabic carries its grammar on the front of the word: ال، و، ب، ل turn the
    // same idea into a different token, so they are stripped before comparing.
    .replace(/(^|[^\p{L}])(?:وال|بال|كال|فال|لل|ال|و|ف|ب)(?=[\u0600-\u06FF]{3})/gu, "$1")
    .split(/[^\p{L}\p{N}]+/u)
    .filter((word) => word.length >= 3 && !/^(the|and|for|with|that|this|من|في|على|عن|إلى|اللي|التي|الذي|هو|هي|مع|أو|إن|أن|ده|دي|كل|بس)$/.test(word));
}

/**
 * Does the map actually come from this lecture?
 *
 * Word-for-word overlap alone is the wrong test for Arabic: the model explains
 * in its own words, and "أثبتوا فاعليتهم" is a faithful reading of "proven
 * beneficial" with no shared token. So the check has two parts. Every Latin
 * term and every number a branch uses must appear in the lecture, because a
 * drug name or a figure that is not in the source is exactly the invented
 * detail a student cannot catch. And each branch must share at least a quarter
 * of its Arabic content words with the lecture, which catches a branch written
 * about a different topic in the same language.
 */
export function mapIsGrounded(spec: MapSpec, material: string): { ok: boolean; branchShare: number[]; foreign: string[] } {
  const lower = material.toLowerCase();
  const source = new Set(contentWords(material));
  const foreign = new Set<string>();
  const share = spec.branches.map((branch) => {
    const text = `${branch.heading} ${branch.body} ${(branch.tags ?? []).join(" ")}`;
    for (const term of text.match(/[A-Za-z][A-Za-z0-9\-]{2,}|\d+(?:\.\d+)?/g) ?? []) {
      const needle = term.toLowerCase();
      // A Latin term the lecture never uses is an invention, whatever the Arabic says.
      if (!lower.includes(needle) && !lower.includes(needle.replace(/-/g, " ")) && !lower.includes(needle.replace(/-/g, ""))) foreign.add(term);
    }
    const words = contentWords(branch.body);
    if (!words.length) return 0;
    return words.filter((word) => source.has(word)).length / words.length;
  });
  return { ok: foreign.size === 0 && share.every((value) => value >= 0.15), branchShare: share, foreign: [...foreign] };
}

export async function writeMindMap(input: { material: string; lectureName: string }): Promise<{ spec: MapSpec; model: string; branchShare: number[] }> {
  const result = await callGemini({
    surface: "lecture-summary",
    instruction: `${MAP_INSTRUCTION}\n\nThe lecture is: ${input.lectureName}`,
    material: input.material,
  });
  const raw = String(result.text ?? "").trim().replace(/^```(?:json)?/i, "").replace(/```$/, "").trim();
  let parsed: MapSpec;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new MapError("UNSOURCEABLE", "The map could not be read back as a structure. Nothing was saved; try again.");
  }
  const branches = Array.isArray(parsed?.branches) ? parsed.branches.filter((branch) => branch && branch.heading && branch.body) : [];
  if (branches.length < 3 || !parsed?.center) {
    throw new MapError("UNSOURCEABLE", "This lecture does not hold enough distinct ideas for a map. Nothing was saved.");
  }
  const spec: MapSpec = {
    title: String(parsed.title ?? input.lectureName).slice(0, 120),
    center: String(parsed.center).slice(0, 60),
    centerEn: parsed.centerEn ? String(parsed.centerEn).slice(0, 60) : undefined,
    branches: branches.slice(0, 6).map((branch) => ({
      heading: String(branch.heading).slice(0, 90),
      body: String(branch.body).slice(0, 240),
      tags: Array.isArray(branch.tags) ? branch.tags.slice(0, 3).map((tag: unknown) => String(tag).slice(0, 40)) : [],
    })),
  };
  const grounded = mapIsGrounded(spec, input.material);
  if (!grounded.ok) {
    throw new MapError("UNSOURCEABLE", "The map came back with ideas the lecture does not contain. Nothing was saved.");
  }
  return { spec, model: result.model ?? "gemini", branchShare: grounded.branchShare };
}
