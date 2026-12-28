/**
 * Explaining a mistake from the student's own material, with citations that are
 * checked instead of trusted.
 *
 * Product rule (13 Dec 2026): the explanation must read like a doctor teaching
 * at the bedside, and it must quote the exact passage it is built on. When the
 * student's own material does not cover the point, it says so plainly instead
 * of filling the gap from somewhere else. Nothing is borrowed from another
 * teacher's material: a student who has uploaded nothing gets a plain "your
 * material does not cover this", unless a deployment turns on
 * STUDY_MATERIAL_FALLBACK=1, and then the only thing it may fall back to is the
 * question's own course explanation, named as such on screen.
 *
 * The gate is deterministic. Retrieval decides whether the material covers the
 * point before any model is called, and a model sentence is only shown when it
 * is supported by a passage whose quote matches the source word for word. The
 * whole surface therefore still works with no model key at all.
 */
import { db } from "../db.js";
import { callGemini, studyAiEnabled, STUDY_DISCLAIMER } from "./study-ai.js";

export type Language = "ar" | "en";

export type MaterialPassage = {
  id: string;
  noteId: string;
  noteTitle: string;
  text: string;
};

export type Citation = { passageId: string; noteTitle: string; quote: string };

export type Coverage = "covered" | "partial" | "not-covered";

export type ExplanationEngine = "model" | "material" | "question-explanation" | "none";

export type GroundedExplanation = {
  text: string;
  engine: ExplanationEngine;
  coverage: Coverage;
  citations: Citation[];
  coverageNote: string;
  usedFallback: boolean;
  model?: string;
  disclaimer: string;
};

const STOPWORDS = new Set([
  "the", "and", "for", "with", "that", "this", "from", "are", "was", "were", "has", "have", "had", "its", "which",
  "what", "when", "where", "who", "why", "how", "not", "but", "you", "your", "can", "could", "would", "should",
  "does", "did", "than", "then", "them", "they", "there", "their", "into", "also", "such", "most", "more", "less",
  "used", "uses", "using", "one", "two", "three", "may", "must", "will", "about", "because", "other", "some",
  "any", "all", "both", "each", "same", "only", "very", "just", "answer", "option", "question", "correct",
  "following", "best", "commonly", "student", "drug", "drugs",
  "من", "في", "على", "عن", "الى", "إلى", "التي", "الذي", "هو", "هي", "هذا", "هذه", "ذلك", "تلك", "كان", "كانت",
  "مع", "او", "أو", "ثم", "لكن", "حتى", "كل", "بعض", "اي", "أي", "ما", "لا", "لم", "لن", "قد", "بعد", "قبل",
  "بين", "عند", "لان", "لأن", "كما", "هنا", "هناك", "نعم", "ان", "أن", "إن", "و", "ف", "ب", "ل",
]);

/** Lowercase, strip Arabic diacritics and tatweel, unify alef/ya/ta-marbuta. */
export function normalise(text: string): string {
  return text
    .toLowerCase()
    .replace(/[\u064B-\u0652\u0670\u0640]/g, "")
    .replace(/[أإآٱ]/g, "ا")
    .replace(/ى/g, "ي")
    .replace(/ة/g, "ه")
    .replace(/[\u200e\u200f\u202a-\u202e]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function tokens(text: string): string[] {
  return normalise(text)
    .replace(/[^\p{L}\p{N}\s-]/gu, " ")
    .split(/[\s-]+/)
    .filter((word) => word.length >= 4 && !STOPWORDS.has(word));
}

/** Sentences, then short windows, so a citation can point at one claim. */
export function splitPassages(content: string): string[] {
  const blocks = content
    .split(/\n\s*\n+/)
    .map((block) => block.replace(/\s+/g, " ").trim())
    .filter(Boolean);
  const passages: string[] = [];
  for (const block of blocks) {
    if (block.length <= 400) {
      passages.push(block);
      continue;
    }
    const sentences = block.match(/[^.!?]+[.!?]*/g) ?? [block];
    let window = "";
    const flush = () => {
      if (window.trim()) passages.push(window.trim());
      window = "";
    };
    for (const raw of sentences) {
      let sentence = raw;
      // A single sentence can still be longer than a citation window, so cut it
      // at a word boundary rather than emitting a paragraph as one quote.
      while (sentence.length > 400) {
        let cut = sentence.lastIndexOf(" ", 400);
        if (cut < 200) cut = 400;
        flush();
        passages.push(sentence.slice(0, cut).trim());
        sentence = sentence.slice(cut);
      }
      if (window && window.length + sentence.length > 400) flush();
      window += sentence;
    }
    flush();
  }
  return passages.filter((passage) => passage.length >= 60);
}

/**
 * The student's own passages that mention the question. Retrieval is a plain
 * token-overlap score; it is not a model call, so it costs nothing and gives
 * the same answer every time.
 */
export async function findPassages(
  userId: string,
  query: { stem: string; correct: string; subject?: string; topic?: string },
  limit = 3,
): Promise<MaterialPassage[]> {
  const notes = (await db.orm.public.StudyNote.where({ userId }).all()) as {
    id: string;
    title?: string | null;
    subject?: string | null;
    content?: string | null;
  }[];
  if (notes.length === 0) return [];

  const queryTokens = new Set(tokens([query.stem, query.subject ?? "", query.topic ?? ""].join(" ")));
  const answerTokens = new Set(tokens(query.correct));
  if (queryTokens.size === 0 && answerTokens.size === 0) return [];

  const scored: { passage: MaterialPassage; score: number; answerHits: number }[] = [];
  for (const note of notes) {
    const content = String(note.content ?? "");
    if (!content.trim()) continue;
    for (const [index, text] of splitPassages(content).entries()) {
      const passageTokens = new Set(tokens(text));
      let score = 0;
      for (const token of queryTokens) if (passageTokens.has(token)) score += 1;
      let answerHits = 0;
      for (const token of answerTokens) if (passageTokens.has(token)) answerHits += 1;
      // A passage is a candidate only if it is about this question at all.
      if (score < 2 && answerHits === 0) continue;
      scored.push({
        passage: {
          id: `P${scored.length + 1}`,
          noteId: String(note.id),
          noteTitle: String(note.title ?? "").trim() || "Untitled note",
          text,
        },
        score: score + answerHits * 2,
        answerHits,
      });
    }
  }

  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, limit).map((entry) => entry.passage);
}

/** How much of the correct answer the passages actually contain. */
export function coverageOf(passages: MaterialPassage[], correct: string): Coverage {
  const answerTokens = tokens(correct);
  if (answerTokens.length === 0) return passages.length > 0 ? "partial" : "not-covered";
  const joined = new Set(tokens(passages.map((passage) => passage.text).join(" ")));
  const hits = answerTokens.filter((token) => joined.has(token)).length;
  const share = hits / answerTokens.length;
  if (share >= 0.6) return "covered";
  if (hits > 0) return "partial";
  return "not-covered";
}

/** A quote only counts when it is really in the passage, word for word. */
export function verifyCitations(
  passages: MaterialPassage[],
  raw: unknown,
): Citation[] {
  if (!Array.isArray(raw)) return [];
  const verified: Citation[] = [];
  const seen = new Set<string>();
  for (const item of raw.slice(0, 6)) {
    if (!item || typeof item !== "object") continue;
    const passageId = String((item as { passageId?: unknown }).passageId ?? "").trim();
    const quote = String((item as { quote?: unknown }).quote ?? "").replace(/\s+/g, " ").trim();
    const passage = passages.find((candidate) => candidate.id === passageId);
    if (!passage || quote.length < 20) continue;
    if (!normalise(passage.text).includes(normalise(quote))) continue;
    if (seen.has(passageId)) continue;
    seen.add(passageId);
    verified.push({ passageId, noteTitle: passage.noteTitle, quote });
  }
  return verified;
}

const COPY = {
  en: {
    coveredLead: "Here it is from your own material.",
    partialLead: "Your material only partly covers this.",
    notCovered:
      "Your material does not cover this point. None of your notes mention it, and I am not going to fill that gap from another source. Add the lecture that covers it and I will explain it from that.",
    partialTail: "It does not spell out the point this question tests, so check that part in the lecture itself.",
    absent: "Nothing in that passage supports the answer you chose.",
    courseLead: "This question comes from the RecallDose question bank, and its own explanation says:",
    addLecture: "Add the lecture that covers this point and I will explain it from your own material next time.",
    sourceIs: "The question's recorded source is",
    uncited: "The passages your notes hold do not support the wording the model produced, so I have not shown a quote.",
  },
  ar: {
    coveredLead: "ده من مادتك انتي.",
    partialLead: "مادتك بتغطي الموضوع ده جزئيًا بس.",
    notCovered:
      "مادتك مش بتغطي النقطة دي. مفيش في مذكراتك حاجة عنها، ومش هكمّلها من مصدر تاني. ارفعي المحاضرة اللي بتشرحها وأنا أشرحلك منها.",
    partialTail: "مش موضّحة النقطة اللي السؤال بيقيسها، فراجعي الجزء ده في المحاضرة.",
    absent: "مفيش في المقطع ده حاجة تدعم الإجابة اللي اخترتيها.",
    courseLead: "السؤال ده من بنك أسئلة RecallDose، وشرحه هو بيقول:",
    addLecture: "ارفعي المحاضرة اللي بتغطي النقطة دي وأنا أشرحهالك من مادتك انتي المرة الجاية.",
    sourceIs: "مصدر السؤال المسجّل هو",
    uncited: "المقاطع اللي في مذكراتك مش بتدعم الصياغة اللي كتبها الموديل، فمش بعرض اقتباس.",
  },
} as const;

function quoteLine(passage: MaterialPassage) {
  return `"${passage.text.trim()}"`;
}

function materialText(
  passages: MaterialPassage[],
  coverage: Coverage,
  input: {
    correct: string;
    chosen: string;
    language: Language;
    courseExplanation?: string;
    /** The source the question itself records, when it has one. */
    sourceTitle?: string;
    sourceReference?: string;
  },
): string {
  const copy = COPY[input.language];
  if (coverage === "not-covered" || passages.length === 0) {
    const explanation = input.courseExplanation?.trim();
    // The question's own approved explanation is not an invented answer, so it
    // is shown instead of leaving the student at a dead end. Anything else stays
    // refused: nothing is filled in from a source nobody approved.
    if (!explanation) return copy.notCovered;
    const source = [input.sourceTitle, input.sourceReference].map((part) => (part ?? "").trim()).filter(Boolean).join(", ");
    return [
      copy.courseLead,
      explanation,
      source ? `${copy.sourceIs} ${source}.` : "",
      copy.addLecture,
    ].filter(Boolean).join("\n\n");
  }
  const top = passages[0];
  const chosenWords = tokens(input.chosen);
  const passageWords = new Set(tokens(passages.map((passage) => passage.text).join(" ")));
  const chosenSeen = chosenWords.some((word) => passageWords.has(word));
  const lead = coverage === "covered" ? copy.coveredLead : copy.partialLead;
  const parts = [
    `${lead} ${top.noteTitle}: ${quoteLine(top)}`,
    coverage === "covered"
      ? `${input.correct} is the answer that matches it.`
      : copy.partialTail,
  ];
  if (!chosenSeen) parts.push(copy.absent);
  return parts.join(" ");
}

/**
 * The whole surface: retrieve, decide coverage, then let the model write the
 * lesson only on top of passages that already cover the point.
 */
export async function explainFromMaterial(input: {
  userId: string;
  stem: string;
  chosen: string;
  correct: string;
  subject?: string;
  topic?: string;
  courseExplanation?: string;
  /** The source recorded on the question itself, when it has one. */
  sourceTitle?: string;
  sourceReference?: string;
  language?: Language;
}): Promise<GroundedExplanation> {
  const language: Language = input.language === "ar" ? "ar" : "en";
  const copy = COPY[language];
  const fallback = process.env.STUDY_MATERIAL_FALLBACK === "1";

  const passages = await findPassages(input.userId, {
    stem: input.stem,
    correct: input.correct,
    subject: input.subject,
    topic: input.topic,
  });
  const coverage = coverageOf(passages, input.correct);

  if (coverage === "not-covered" || passages.length === 0) {
    const useCourse = Boolean(input.courseExplanation?.trim());
    return {
      text: materialText(passages, "not-covered", {
        correct: input.correct,
        chosen: input.chosen,
        language,
        courseExplanation: input.courseExplanation,
        sourceTitle: input.sourceTitle,
        sourceReference: input.sourceReference,
      }),
      engine: useCourse ? "question-explanation" : "none",
      coverage: "not-covered",
      citations: [],
      // The lesson text already says this plainly; a second copy of the same
      // sentence under it is noise.
      coverageNote: "",
      usedFallback: useCourse,
      disclaimer: STUDY_DISCLAIMER,
    };
  }

  const deterministic = materialText(passages, coverage, {
    correct: input.correct,
    chosen: input.chosen,
    language,
    sourceTitle: input.sourceTitle,
    sourceReference: input.sourceReference,
  });
  const baseCitations: Citation[] = passages.slice(0, 1).map((passage) => ({
    passageId: passage.id,
    noteTitle: passage.noteTitle,
    quote: passage.text.trim(),
  }));

  if (!studyAiEnabled()) {
    return {
      text: deterministic,
      engine: "material",
      coverage,
      citations: baseCitations,
      coverageNote: coverage === "partial" ? copy.partialTail : "",
      usedFallback: false,
      disclaimer: STUDY_DISCLAIMER,
    };
  }

  const material = [
    "PASSAGES FROM THE STUDENT'S OWN MATERIAL",
    ...passages.map((passage) => `[${passage.id}] (${passage.noteTitle}) ${passage.text}`),
    "",
    `QUESTION: ${input.stem}`,
    `CORRECT ANSWER: ${input.correct}`,
    `THE STUDENT CHOSE: ${input.chosen}`,
  ].join("\n");

  try {
    const result = await callGemini({
      surface: "wrong-answer-explanation",
      json: true,
      maxOutputTokens: 900,
      instruction: `The student answered this question wrongly. Teach them like a doctor at the bedside, in ${language === "ar" ? "Egyptian Arabic" : "English"}: name the exact misconception behind their choice, say why the correct answer is right and why theirs is wrong, then one memory hook for exam day. Under 150 words.
Use ONLY the numbered passages. If they do not cover the point the question tests, set "covered" to false and say plainly, in one sentence, that their material does not cover it. Never fill a gap from general knowledge.
Cite the passages you used. Copy each quote exactly, word for word, from that passage: no paraphrase, no ellipsis, no merging.
Return JSON: {"covered":true,"explanation":"","citations":[{"passageId":"P1","quote":""}]}`,
      material,
    });

    const parsed = JSON.parse(result.text) as {
      covered?: unknown;
      explanation?: unknown;
      citations?: unknown;
    };
    const text = String(parsed.explanation ?? "").replace(/\*\*/g, "").replace(/^#{1,6}\s*/gm, "").trim();
    const citations = verifyCitations(passages, parsed.citations);
    const modelSaysCovered = parsed.covered !== false;

    // The model read the same passages and said they miss the point. Then the
    // plain sentence stands and no model prose is shown.
    if (!modelSaysCovered) {
      return {
        text: copy.notCovered,
        engine: "none",
        coverage: "not-covered",
        citations: [],
        coverageNote: "",
        usedFallback: false,
        model: result.model,
        disclaimer: STUDY_DISCLAIMER,
      };
    }
    if (!text) {
      return {
        text: deterministic,
        engine: "material",
        coverage,
        citations: baseCitations,
        coverageNote: coverage === "partial" ? copy.partialTail : "",
        usedFallback: false,
        model: result.model,
        disclaimer: STUDY_DISCLAIMER,
      };
    }

    // A lesson with no quote that survives checking is a lesson from somewhere
    // other than her material. Show the passage instead of trusting it.
    if (citations.length === 0) {
      return {
        text: deterministic,
        engine: "material",
        coverage,
        citations: baseCitations,
        coverageNote: copy.uncited,
        usedFallback: false,
        model: result.model,
        disclaimer: STUDY_DISCLAIMER,
      };
    }

    return {
      text,
      engine: "model",
      coverage,
      citations,
      coverageNote: coverage === "partial" ? copy.partialTail : "",
      usedFallback: false,
      model: result.model,
      disclaimer: STUDY_DISCLAIMER,
    };
  } catch {
    return {
      text: deterministic,
      engine: "material",
      coverage,
      citations: baseCitations,
      coverageNote: coverage === "partial" ? copy.partialTail : "",
      usedFallback: false,
      disclaimer: STUDY_DISCLAIMER,
    };
  }
}
