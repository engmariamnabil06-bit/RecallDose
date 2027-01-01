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

export type MapBranch = { heading: string; body: string; tags?: string[]; drugs?: string[]; nodes?: string[]; excerpt: string; page?: number; lines?: [number, number] };
export type MapSpec = { title: string; center: string; centerEn?: string; branches: MapBranch[] };

export class MapError extends Error {
  code: "UNREADABLE" | "UNSOURCEABLE" | "UNSUPPORTED";
  constructor(code: "UNREADABLE" | "UNSOURCEABLE" | "UNSUPPORTED", message: string) {
    super(message);
    this.code = code;
  }
}

export const MAP_INSTRUCTION = (languageRule: string) => `Turn this lecture into one summary card for the student who will revise from it.

Answer with JSON only, no prose, no code fence:
{"title":"...","center":"...","centerEn":"...","branches":[{"heading":"...","body":"...","tags":["..."],"drugs":["..."],"nodes":["...","..."],"lines":[12,14]}]}

Rules:
- 6 branches. Each branch is ONE idea: a heading of 2 to 5 words that names the idea itself (the term, the process, the drug class), never a question and never a sentence; one body sentence of at most 22 words; and at most 3 tags.
- drugs: the drug names that the cited lines actually name for this branch, in English, at most 3. Empty array when the branch names no drug. Never add a drug the lines do not contain.
- nodes: 3 or 4 short labels that hang off this branch, each 1 to 4 words: the term, the drug class, the mechanism, the effect or the number the branch turns on. Copy the words from the cited lines instead of rewording them, so each label can be found in the passage. Never a sentence, never a label that repeats the heading, never a fact the lines do not contain.
- ${languageRule}
- lines: the exact range of numbered lines from the lecture that this branch is built on, as [first, last]. The lines must be consecutive and together they must support EVERY specific fact the body names, including every drug, mechanism and effect. Choose the range first, then write the body from it: if a fact you want lives outside the range, either extend the range to include it or leave the fact out. A body that names a mechanism the cited lines do not state is rejected.
- The body may only say what that excerpt supports. Never add a fact from outside the lecture, never widen a scoped claim, and never turn a treatment into advice.
- title: what the lecture is about, under 8 words. center: the one concept everything hangs from, 1 to 3 words.`;


/**
 * Is this body the model talking to itself rather than a branch?
 *
 * "The provided material does not support this claim" is a sentence about the
 * work, not a fact from the lecture. It reaches a body by two routes: the first
 * answer, and the repair or shrink step that rewrites a body to match its
 * excerpt. Checked once at the end so no route can put it in front of a student.
 */
const REFUSAL = /(does not|doesn't|did not) (mention|support|cover|state|describe|include)|not (mentioned|supported|covered|stated) (in|by)|the (excerpt|lecture|material|passage|text) (does not|doesn't|says nothing)|provided (student )?material|as an ai|cannot be determined|unable to (find|determine)|no information (about|on)|لا تدعم|غير مدعوم|لا يمكن تحديد|مش مذكور|المحاضرة مش/i;
function isRefusal(body: unknown): boolean {
  return REFUSAL.test(String(body ?? ""));
}

/**
 * Which language the lecture is written in, decided by its own characters.
 *
 * The map used to be asked for in Arabic every time, and the model obeyed on
 * some runs and ignored it on others, so the same English lecture came back
 * Arabic once and English the next. Asking in the lecture's own language is
 * deterministic. When neither script clearly wins the text is treated as English:
 * the medical content is English, and a wrong Arabic map is worse than an
 * English one she can read.
 */
export function lectureLanguage(text: string): "ar" | "en" {
  const arabic = (text.match(/[\u0600-\u06FF]/g) ?? []).length;
  const latin = (text.match(/[A-Za-z]/g) ?? []).length;
  if (arabic === 0 && latin === 0) return "en";
  const share = arabic / (arabic + latin);
  return share > 0.6 ? "ar" : "en";
}

/** What the model is told about language, in one line, chosen by the lecture. */
export function languageRule(text: string): string {
  return lectureLanguage(text) === "ar"
    ? "Write the headings and bodies in Egyptian Arabic as a teacher explaining, not as the lecture speaks. Keep every drug name, mechanism, term and abbreviation exactly as the lecture writes it, in English inside the Arabic."
    : "Write the headings and bodies in English, the language this lecture is written in. Do not translate them into Arabic. Keep every drug name, mechanism, term and abbreviation exactly as the lecture writes it.";
}

/** The lecture with line numbers, which is what the model cites. */
export function numberedLines(material: string): string[] {
  return material.split(/\r?\n/);
}

export function numberedMaterial(material: string): string {
  return numberedLines(material)
    .map((line, index) => `L${index + 1}: ${line}`)
    .join("\n");
}

/**
 * Turns the model's line range into the passage itself.
 *
 * The quote is not written by the model any more: it is read out of the lecture
 * at the lines the model named, so it is exact by construction. What is left to
 * check is that the range is real and consecutive, and whether the claim is
 * supported by what those lines say.
 */
export function resolveExcerpts(spec: MapSpec, material: string): { ok: boolean; problems: string[]; dropped: number[] } {
  const lines = numberedLines(material);
  const problems: string[] = [];
  const dropped: number[] = [];
  const MAX_LINES = 24;
  spec.branches.forEach((branch, index) => {
    const range = (branch as unknown as { lines?: [number, number] }).lines;
    if (!Array.isArray(range) || range.length !== 2) { problems.push(`${branch.heading}: no line range`); dropped.push(index); return; }
    let [first, last] = range.map(Number);
    if (!Number.isInteger(first) || !Number.isInteger(last) || first < 1 || last < first || first > lines.length) {
      problems.push(`${branch.heading}: line range ${first}-${last} is not usable`);
      dropped.push(index);
      return;
    }
    // A range that runs past the lecture or past the cap is clamped, not rejected:
    // the passage is still the lecture's own words at the lines the model named.
    last = Math.min(last, lines.length, first + MAX_LINES - 1);
    const passage = lines.slice(first - 1, last).filter((line) => line.trim()).join(" ").replace(/\s+/g, " ").trim();
    if (passage.split(" ").length < 6) { problems.push(`${branch.heading}: the cited lines are nearly empty`); dropped.push(index); return; }
    branch.excerpt = passage.slice(0, 1500);
  });
  return { ok: dropped.length === 0, problems, dropped };
}

/** Text as it is compared: whitespace collapsed, Arabic diacritics removed, case folded. */
function normalize(text: string): string {
  return text
    .replace(/[\u064B-\u0652]/g, "")
    .replace(/[\u200c\u200d\u200e\u200f]/g, "")
    // A hyphen or a slash is punctuation the model may drop or keep: "β-blockers"
    // and "beta blockers" are the same word to a reader and to this check.
    .replace(/[-/–—]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

export type Page = { page: number; text: string };

/** The lecture split into the pages the excerpt check cites. */
export function splitPages(material: string): Page[] {
  const parts = material.split(/---\s*page\s+(\d+)\s*---/i);
  if (parts.length < 3) return [{ page: 1, text: material }];
  const pages: Page[] = [];
  for (let index = 1; index < parts.length; index += 2) {
    pages.push({ page: Number(parts[index]), text: parts[index + 1] ?? "" });
  }
  return pages;
}

/**
 * Is every branch built on a passage the lecture actually contains?
 *
 * This replaces any similarity score. The model has to hand back the passage it
 * used, character for character, and that passage has to be found in the
 * lecture. The comparison runs on words rather than raw text, because the same
 * sentence comes back with different line breaks and with the page's own header
 * and number sitting inside it, and neither of those is a change of wording. A
 * paraphrase cannot pass, and neither can a passage assembled from two places,
 * because the words are not there in that order. It is a check a person can
 * repeat by hand.
 */
export function excerptProblems(spec: MapSpec, pages: Page[]): { ok: boolean; problems: string[] } {
  const problems: string[] = [];
  const tokens = (text: string) => normalize(text)
    .split(" ")
    .filter((word) => word.length > 1 && !/^\d+$/.test(word));
  const pageTokens = pages.map((page) => ({ page: page.page, words: tokens(page.text) }));
  const pageCheck = pages.length > 1;
  const contains = (haystack: string[], needle: string[]) => {
    if (!needle.length) return false;
    for (let start = 0; start + needle.length <= haystack.length; start += 1) {
      let hit = true;
      for (let index = 0; index < needle.length; index += 1) {
        if (haystack[start + index] !== needle[index]) { hit = false; break; }
      }
      if (hit) return true;
    }
    return false;
  };
  for (const branch of spec.branches) {
    const needle = tokens(branch.excerpt ?? "");
    if (needle.length < 8) { problems.push(`${branch.heading}: excerpt missing or too short`); continue; }
    const found = pageTokens.filter((page) => contains(page.words, needle));
    if (!found.length) { problems.push(`${branch.heading}: excerpt is not in the lecture`); continue; }
    if (pageCheck && branch.page && !found.some((page) => page.page === branch.page)) {
      problems.push(`${branch.heading}: excerpt is on page ${found.map((page) => page.page).join("/")}, not ${branch.page}`);
    }
  }
  return { ok: problems.length === 0, problems };
}

/**
 * Is the paraphrase actually supported by the sentence it quotes?
 *
 * Exact quotes stop invention, but not a false reading of a true sentence: a
 * branch can quote the lecture's digoxin line and then claim it cuts mortality,
 * which shares almost every word with the source and is still wrong. So the
 * body is put back to the model against its own excerpt alone, and a verdict of
 * "not supported" refuses the map.
 */
/**
 * The short ideas that hang off a branch, kept only where the lecture has them.
 *
 * A mind map needs child nodes, but a child node is also the easiest place for a
 * model to slip in a heading it invented. Each label has to be made mostly of
 * words that the branch's own passage contains, so the drawing cannot grow a
 * branch the lecture never had. A label that fails is dropped; the branch keeps
 * whatever labels survive, and the tags stand in when none do.
 */
const SMALL_WORDS = new Set([
  "the","and","for","with","that","this","from","are","was","were","its","his","her","their","which","into","not","but","they","them","has","have","had","will","can","may","also","more","than","then","when","what","how","why","all","any","one","two","both","each","such","very","via","per","use","used","using","about","over","under","between","after","before","during","within","onto","out","off","you","your","our","who","whom","whose","been","being","does","did","doing","there","here","these","those","some","most","other","another","same","only","just","like","make","makes","made",
  "في","من","على","عن","مع","دي","ده","اللي","إن","ان","هو","هي","ما","مش","بس","كل","عشان","لأن","لان","او","أو","ثم","قد","كان","كانت","بعد","قبل","بين","هذا","هذه","ذلك","التي","الذي","اللي","عند","لدى","حتى","لو","إذا","اذا","كما","هنا","هناك","بها","به","لها","له","منه","منها","اللى",
]);

function contentWords(text: string): string[] {
  return normalize(text)
    .split(" ")
    .map((word) => word.replace(/[.,;:()"'«»]/g, ""))
    .filter((word) => word.length > 2 && !SMALL_WORDS.has(word));
}

export function groundedLabel(label: string, excerpt: string): boolean {
  const words = contentWords(label);
  if (!words.length) return false;
  const source = new Set(contentWords(excerpt));
  const hits = words.filter((word) => source.has(word)).length;
  return hits / words.length >= 0.5;
}

export function cleanNodes(branch: MapBranch): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  const heading = normalize(branch.heading);
  const candidates = [
    ...(Array.isArray(branch.nodes) ? branch.nodes : []),
    ...(Array.isArray(branch.tags) ? branch.tags : []),
  ];
  for (const raw of candidates) {
    const label = String(raw ?? "").replace(/\s+/g, " ").trim();
    if (!label || label.length > 60) continue;
    const key = normalize(label);
    if (!key || key === heading || seen.has(key)) continue;
    if (!groundedLabel(label, branch.excerpt ?? "")) continue;
    seen.add(key);
    out.push(label);
    if (out.length === 4) break;
  }
  return out;
}

export async function supportProblems(spec: MapSpec): Promise<{ ok: boolean; problems: string[] }> {
  const verdicts = await callGemini({
    surface: "lecture-summary",
    instruction: `You are checking a summary against the exact sentence it quotes from a lecture.

For each numbered item, decide whether the CLAIM is fully supported by the EXCERPT alone. The claim fails if it adds a fact the excerpt does not state, widens a scoped claim, reverses a direction, or turns a mechanism into a recommendation. Sharing vocabulary is not support.

Answer with JSON only: {"verdicts":[{"n":1,"supported":true|false,"reason":"one short sentence"}]}`,
    material: spec.branches
      .map((branch, index) => `ITEM ${index + 1}\nCLAIM: ${branch.body}\nEXCERPT: ${branch.excerpt}`)
      .join("\n\n"),
  });
  const raw = String(verdicts.text ?? "").trim().replace(/^```(?:json)?/i, "").replace(/```$/, "").trim();
  let parsed: { verdicts?: { n: number; supported: boolean; reason?: string }[] };
  try { parsed = JSON.parse(raw); } catch { return { ok: false, problems: ["the support check could not be read"] }; }
  const problems: string[] = [];
  for (const verdict of parsed.verdicts ?? []) {
    if (verdict.supported) continue;
    const branch = spec.branches[Number(verdict.n) - 1];
    problems.push(`${branch?.heading ?? `branch ${verdict.n}`}: ${verdict.reason ?? "not supported by its excerpt"}`);
  }
  if ((parsed.verdicts ?? []).length !== spec.branches.length) problems.push("the support check skipped a branch");
  return { ok: problems.length === 0, problems };
}

export async function writeMindMap(input: { material: string; lectureName: string }): Promise<{ spec: MapSpec; model: string; pages: number[]; language: "ar" | "en" }> {
  const pages = splitPages(input.material);
  const language = lectureLanguage(input.material);
  const languageRuleText = languageRule(input.material);
  const result = await callGemini({
    surface: "lecture-summary",
    instruction: `${MAP_INSTRUCTION(languageRuleText)}\n\nThe lecture is: ${input.lectureName}`,
    material: numberedMaterial(input.material),
  });
  const raw = String(result.text ?? "").trim().replace(/^```(?:json)?/i, "").replace(/```$/, "").trim();
  let parsed: MapSpec;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new MapError("UNSOURCEABLE", "The map could not be read back as a structure. Nothing was saved; try again.");
  }
  const listed = Array.isArray(parsed?.branches) ? parsed.branches.filter((branch) => branch && branch.heading && branch.body) : [];
  // A body that says the lecture does not support the claim is the model talking
  // to itself, not a branch. Two of six came back that way on a real lecture, so
  // they are dropped here rather than shown to a student as content.
  const branches = listed.filter((branch) => !isRefusal(branch.body));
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
      drugs: Array.isArray(branch.drugs) ? branch.drugs.slice(0, 3).map((drug: unknown) => String(drug).slice(0, 40)) : [],
      nodes: Array.isArray(branch.nodes) ? branch.nodes.slice(0, 4).map((node: unknown) => String(node).slice(0, 60)) : [],
      excerpt: String(branch.excerpt ?? "").slice(0, 400),
      page: Number.isFinite(branch.page) ? Number(branch.page) : undefined,
      lines: Array.isArray(branch.lines) && branch.lines.length === 2 ? [Number(branch.lines[0]), Number(branch.lines[1])] : undefined,
    })),
  };

  // The excerpt is read out of the lecture at the lines the model cited, so it is
  // exact by construction; what remains to check is that the claim is supported
  // by what those lines actually say.
  const resolved = resolveExcerpts(spec, input.material);
  if (!resolved.ok) {
    // One branch that points at nothing usable costs that branch, not the map.
    // The map still has to hold at least three grounded branches.
    const kept = spec.branches.filter((_, index) => !resolved.dropped.includes(index));
    if (kept.length < 3) {
      throw new MapError("UNSOURCEABLE", `The map did not point at the lecture's own lines, so nothing was saved. ${resolved.problems.slice(0, 3).join("; ")}`);
    }
    spec.branches = kept;
  }
  let support = await supportProblems(spec);
  for (let attempt = 0; attempt < 2 && !support.ok; attempt += 1) {
    // The claim has to come down to what its lines say, or the range has to widen
    // to cover it. The model is told which branches failed and why, and its next
    // answer is checked the same way as the first.
    const repair = await callGemini({
      surface: "lecture-summary",
      instruction: `${MAP_INSTRUCTION(languageRuleText)}\n\nThe lecture is: ${input.lectureName}\n\nOnly these branches failed the check. For each, either widen the cited range until it contains every fact the body names, or cut the body to what its current range says. Keep every other branch as it was. Keep the same JSON shape. Failures: ${support.problems.slice(0, 6).join("; ")}`,
      material: numberedMaterial(input.material),
    });
    const rawAgain = String(repair.text ?? "").trim().replace(/^```(?:json)?/i, "").replace(/```$/, "").trim();
    let again: MapSpec | null = null;
    try { again = JSON.parse(rawAgain) as MapSpec; } catch { again = null; }
    const rows = Array.isArray(again?.branches) ? again!.branches.filter((branch) => branch && branch.heading && branch.body) : [];
    if (!rows.length || !again?.center) break;
    const previous = new Map(spec.branches.map((branch) => [branch.heading, branch]));
    spec.branches = rows.slice(0, 6).map((branch) => ({
      ...(previous.get(String(branch.heading)) ?? {}),
      heading: String(branch.heading).slice(0, 90),
      body: String(branch.body).slice(0, 240),
      tags: Array.isArray(branch.tags) ? branch.tags.slice(0, 3).map((tag: unknown) => String(tag).slice(0, 40)) : [],
      drugs: Array.isArray((branch as { drugs?: unknown[] }).drugs) ? (branch as { drugs: unknown[] }).drugs.slice(0, 3).map((drug) => String(drug).slice(0, 40)) : [],
      nodes: Array.isArray((branch as { nodes?: unknown[] }).nodes) ? (branch as { nodes: unknown[] }).nodes.slice(0, 4).map((node) => String(node).slice(0, 60)) : [],
      excerpt: "",
      lines: Array.isArray(branch.lines) && branch.lines.length === 2 ? [Number(branch.lines[0]), Number(branch.lines[1])] : undefined,
    }));
    if (again.title) spec.title = String(again.title).slice(0, 120);
    if (again.center) spec.center = String(again.center).slice(0, 60);
    const reResolved = resolveExcerpts(spec, input.material);
    if (!reResolved.ok) spec.branches = spec.branches.filter((_, index) => !reResolved.dropped.includes(index));
    if (spec.branches.length < 3) break;
    support = await supportProblems(spec);
  }
  if (!support.ok) {
    // Last resort before dropping anything: hand the model its own excerpt back and
    // ask for a body that says only what those words say. The excerpt cannot change
    // here, so the claim has to come down to it.
    const failing = new Set(support.problems.map((problem) => problem.split(":")[0]));
    const targets = spec.branches.filter((branch) => failing.has(branch.heading));
    if (targets.length) {
      const shrink = await callGemini({
        surface: "lecture-summary",
        instruction: `For each item, rewrite the CLAIM so it says only what its EXCERPT says. Keep the same heading. Do not add a fact, a drug or a mechanism that is not in the excerpt. At most 18 words. Answer with JSON only: {"bodies":[{"heading":"...","body":"..."}]}`,
        material: targets.map((branch, index) => `ITEM ${index + 1}\nHEADING: ${branch.heading}\nCLAIM: ${branch.body}\nEXCERPT: ${branch.excerpt}`).join("\n\n"),
      });
      const rawShrink = String(shrink.text ?? "").trim().replace(/^```(?:json)?/i, "").replace(/```$/, "").trim();
      try {
        const parsedShrink = JSON.parse(rawShrink) as { bodies?: { heading: string; body: string }[] };
        for (const row of parsedShrink.bodies ?? []) {
          const branch = spec.branches.find((candidate) => candidate.heading === row.heading);
          if (branch && row.body) branch.body = String(row.body).slice(0, 240);
        }
        support = await supportProblems(spec);
      } catch { /* fall through to the drop */ }
    }
  }
  if (!support.ok) {
    // A branch that still says more than its own lines support is dropped, not
    // published. The map survives only if three grounded branches remain.
    const failed = new Set(support.problems.map((problem) => problem.split(":")[0]));
    const kept = spec.branches.filter((branch) => !failed.has(branch.heading));
    if (kept.length < 3) {
      throw new MapError("UNSUPPORTED", `The map says more than its own lines support, so nothing was saved. ${support.problems.slice(0, 3).join("; ")}`);
    }
    spec.branches = kept;
  }
  // One last pass, after every route that can rewrite a body: a branch whose body
  // is the model's own refusal is not content, and a map is not worth showing if
  // it drops below the three branches that make it a map.
  const publishable = spec.branches.filter((branch) => !isRefusal(branch.body));
  if (publishable.length < 3) {
    throw new MapError("UNSUPPORTED", "The map could not be tied to this lecture closely enough, so nothing was saved.");
  }
  spec.branches = publishable.map((branch) => ({ ...branch, nodes: cleanNodes(branch) }));
  return { spec, model: result.model ?? "gemini", pages: [...new Set(spec.branches.map((branch) => branch.page ?? 1))], language };
}
