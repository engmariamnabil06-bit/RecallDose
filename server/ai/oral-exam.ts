/**
 * Oral exam.
 *
 * The examiner asks one question at a time, the student answers out loud, and
 * each answer is marked before the next question. Grading has two engines:
 *
 *  - "model": the study Gemini path (study-ai.ts), grounded only in the
 *    question, its options, the bank's own correct answer and explanation.
 *    It is the same class of study surface as the wrong-answer explainer, and
 *    it never receives the student's name, email, phone or account id.
 *  - "rubric": a deterministic grader that needs no key at all, so the oral
 *    exam still works when no model is configured. It scores how much of the
 *    bank's own correct answer and explanation the spoken answer covers, and
 *    it penalises answers that lean on a distractor.
 *
 * Clinical answering (the tutor, Dr Subject) stays on the medical-only
 * providers in providers.ts. This file never calls a general model for
 * clinical advice; it only marks a student's answer against the app's own
 * answer key.
 */
import { Router, type Request } from "express";
import { Temporal } from "@js-temporal/polyfill";
import { consumeAiUse, refuse } from "../plans/entitlements.js";
import { db } from "../db.js";
import { getSessionUser } from "../auth/sessionUser.js";
import { callGemini, studyAiEnabled, STUDY_DISCLAIMER } from "./study-ai.js";
import { generateQuestions, readGeneratedQuestion } from "./oral-questions.js";

const router = Router();
const WINDOW_MS = 60_000;
const windows = new Map<string, number[]>();

type Language = "ar" | "en";

const STOPWORDS = new Set([
  // English
  "the", "and", "for", "with", "that", "this", "from", "are", "was", "were", "has", "have", "had", "its", "it's",
  "which", "what", "when", "where", "who", "why", "how", "not", "but", "you", "your", "can", "could", "would",
  "should", "does", "did", "than", "then", "them", "they", "there", "their", "into", "also", "such", "most",
  "more", "less", "used", "use", "using", "one", "two", "three", "may", "must", "will", "would", "about",
  "because", "other", "some", "any", "all", "both", "each", "same", "only", "very", "just", "answer", "option",
  "question", "correct", "false", "true", "following", "best", "most", "commonly",
  // Arabic
  "من", "في", "على", "عن", "الى", "إلى", "التي", "الذي", "هو", "هي", "هذا", "هذه", "ذلك", "تلك", "كان", "كانت",
  "مع", "او", "أو", "ثم", "لكن", "حتى", "كل", "بعض", "اي", "أي", "ما", "لا", "لم", "لن", "قد", "بعد", "قبل",
  "بين", "عند", "لان", "لأن", "كما", "هنا", "هناك", "نعم", "ان", "أن", "إن", "و", "ف", "ب", "ل",
]);

function tokenFrom(req: Request): string | null {
  const cookie = req.headers.cookie?.split(";").find((part) => part.trim().startsWith("session="));
  if (!cookie) return null;
  try { return decodeURIComponent(cookie.trim().slice("session=".length)); } catch { return null; }
}

function rateAllowed(userId: string, limit = Number(process.env.AI_USER_RATE_LIMIT || 12)): boolean {
  const now = Date.now();
  const active = (windows.get(userId) ?? []).filter((stamp) => now - stamp < WINDOW_MS);
  if (active.length >= limit) { windows.set(userId, active); return false; }
  active.push(now);
  windows.set(userId, active);
  if (windows.size > 5000) {
    for (const [id, stamps] of windows) if (!stamps.some((s) => now - s < WINDOW_MS)) windows.delete(id);
  }
  return true;
}

function languageOf(value: unknown): Language {
  return value === "ar" ? "ar" : "en";
}

function clean(value: unknown, max: number): string {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}

/** Arabic-aware normalisation: strip diacritics, unify alef/ya/ta-marbuta, drop punctuation. */
function normalise(text: string): string {
  return text
    .toLowerCase()
    .replace(/[\u064B-\u0652\u0670\u0640]/g, "")
    .replace(/[أإآٱ]/g, "ا")
    .replace(/ى/g, "ي")
    .replace(/ة/g, "ه")
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

const FILLERS = new Set([
  "امم", "اممم", "ايه", "يعني", "طيب", "مم", "اها", "كده", "بص", "بصي", "خلاص",
  "uh", "um", "erm", "hmm", "kinda", "sorta", "well", "okay", "yeah",
]);

function tokens(text: string): string[] {
  return normalise(text)
    .split(" ")
    .map((word) => (word.length > 4 && word.startsWith("ال") ? word.slice(2) : word))
    .filter((word) => word.length >= 3 && !STOPWORDS.has(word) && !FILLERS.has(word));
}

const ARABIC_TO_LATIN: Record<string, string> = {
  "ا": "a", "أ": "a", "إ": "a", "آ": "a", "ب": "b", "ت": "t", "ث": "t", "ج": "j", "ح": "h",
  "خ": "k", "د": "d", "ذ": "d", "ر": "r", "ز": "z", "س": "s", "ش": "x", "ص": "s", "ض": "d",
  "ط": "t", "ظ": "d", "ع": "a", "غ": "g", "ف": "f", "ق": "k", "ك": "k", "ل": "l", "م": "m",
  "ن": "n", "ه": "h", "و": "w", "ي": "y", "ى": "y", "ة": "h", "ء": "",
};

/**
 * Consonant skeleton of a word, with Arabic letters mapped to their usual
 * Latin equivalents. Medical students say drug names in Arabic transliteration
 * ("بروبرانولول"), while the question bank spells them in English, so compare
 * skeletons rather than raw letters: prprnll vs brbrnll both reduce to the same
 * consonant run once b/p and vowels are levelled.
 */
function skeleton(word: string): string {
  let latin = "";
  for (const char of word) latin += ARABIC_TO_LATIN[char] ?? char;
  return latin
    .replace(/[pb]/g, "b")
    .replace(/[dt]/g, "t")
    .replace(/[kgq]/g, "k")
    .replace(/[sz]/g, "s")
    .replace(/[^a-z]/g, "")
    .replace(/[aeiouwy]/g, "");
}

/** Arabic and English both inflect, so compare word beginnings rather than whole words. */
function sameStem(a: string, b: string): boolean {
  if (a === b) return true;
  const shortest = Math.min(a.length, b.length);
  if (shortest < 4) return false;
  const stem = shortest >= 6 ? 5 : 4;
  if (a.slice(0, stem) === b.slice(0, stem)) return true;
  const sa = skeleton(a);
  const sb = skeleton(b);
  if (sa.length < 4 || sb.length < 4) return false;
  return sa === sb || (sa.length >= 5 && sb.length >= 5 && (sa.startsWith(sb.slice(0, 5)) || sb.startsWith(sa.slice(0, 5))));
}

/**
 * A term written with its translation in brackets is one concept, not two, so
 * only the tokens of the answer's own script are required. This also keeps the
 * English answer key usable when the student answers in Arabic.
 */
function sameScriptOnly(list: string[]): string[] {
  const hasArabic = list.some((token) => /[\u0600-\u06FF]/.test(token));
  const filtered = list.filter((token) => (hasArabic ? !/^[a-z]+$/i.test(token) : !/[\u0600-\u06FF]/.test(token)));
  return filtered.length ? filtered : list;
}

function coverage(keys: string[], spoken: string[]): { hit: number; matched: string[] } {
  const matched: string[] = [];
  let hit = 0;
  for (const key of keys) {
    if (spoken.some((word) => sameStem(word, key))) { hit += 1; matched.push(key); }
  }
  return { hit, matched };
}

type QuestionRecord = {
  id: string; text: string; subject?: string | null; topic?: string | null;
  difficulty?: string | null; explanation?: string | null;
};
type OptionRecord = { id: string; text: string; isCorrect: boolean; optionOrder: number };

async function loadQuestion(questionId: string, userId: string) {
  // A generated question arrives back as a signed token, so any instance can
  // mark it without shared memory. An expired or tampered token reads as
  // undefined and falls through to the bank lookup below.
  const generated = readGeneratedQuestion(questionId, userId);
  if (generated) {
    return {
      question: {
        id: generated.id, text: generated.text, subject: generated.subject,
        topic: generated.topic, difficulty: generated.difficulty, explanation: generated.explanation,
      } as QuestionRecord,
      options: generated.options as OptionRecord[],
      correct: generated.options.find((option) => option.isCorrect) as OptionRecord,
    };
  }
  const question = await db.orm.public.Question.where({ id: questionId }).first() as QuestionRecord | null;
  if (!question) return null;
  const options = (await db.orm.public.QuestionOption.where({ questionId }).all()) as OptionRecord[];
  options.sort((a, b) => a.optionOrder - b.optionOrder);
  const correct = options.find((option) => option.isCorrect);
  if (!correct) return null;
  return { question, options, correct };
}

type Rubric = {
  score: number;
  verdict: "correct" | "partial" | "incorrect";
  strengths: string[];
  gaps: string[];
  matched: string[];
  signals: { answerKey: number; reason: number; structure: number; distractor: number };
};

/**
 * Deterministic grader. It is not a placeholder for the model: it marks the
 * spoken answer on three separate signals and needs no key at all.
 *
 *  answerKey  - did the answer name the right option, using the words that
 *               actually distinguish it from the wrong options? Terms shared
 *               with a distractor are not diagnostic and are ignored.
 *  reason     - did the answer give the mechanism from the bank's own
 *               explanation, again using terms the wrong options do not use?
 *  structure  - is it an answer rather than a word: enough words plus a
 *               connective that signals reasoning ("because", "لأن").
 *
 * A wrong option only hurts when its distinctive terms outweigh the right
 * one's, so a student who says the right thing briefly is not punished for
 * mentioning a class of drug that also appears in a distractor.
 */
export function rubricGrade(input: {
  transcript: string;
  correct: string;
  explanation: string;
  distractors: string[];
  language: Language;
}): Rubric {
  const ar = input.language === "ar";
  const spoken = tokens(input.transcript);
  if (spoken.length === 0) {
    return {
      score: 0, verdict: "incorrect", matched: [],
      signals: { answerKey: 0, reason: 0, structure: 0, distractor: 0 },
      strengths: [], gaps: [ar ? "مفيش إجابة اتسمعت." : "No answer was heard."],
    };
  }

  const distractorTokens = new Set(input.distractors.flatMap((option) => tokens(option)));
  const correctTokens = Array.from(new Set(tokens(input.correct)));
  const explanationTokens = Array.from(new Set(tokens(input.explanation)));

  const diagnostic = correctTokens.filter((token) => !distractorTokens.has(token));
  const answerKeyTokens = sameScriptOnly(diagnostic.length ? diagnostic : correctTokens);
  const reasonTokens = sameScriptOnly(
    explanationTokens.filter((token) => !distractorTokens.has(token) && !answerKeyTokens.includes(token)),
  ).slice(0, 20);

  const answerKeyMatch = coverage(answerKeyTokens, spoken);
  const answerKey = answerKeyTokens.length ? answerKeyMatch.hit / answerKeyTokens.length : 0;
  const explanationOverlap = reasonTokens.length ? coverage(reasonTokens, spoken).hit / reasonTokens.length : 0;

  /**
   * The question bank and its explanations are English. A student answering in
   * Arabic cannot overlap English explanation words, but they can still give a
   * mechanism. So the reason signal is the better of two measures: how much of
   * the written explanation the answer overlaps, and whether the answer states
   * a mechanism (a blocking/reducing/raising verb) plus at least two content
   * words beyond the answer key itself. Naming the answer alone does not count.
   */
  const mechanismCue = /(بيمنع|بتمنع|بيثبط|بتثبط|بيقلل|بتقلل|بيزود|بتزود|بيفتح|بيقفل|بيعطل|بيحفز|بينشط|بيمتص|بيفرز|بينقل|بيوقف|بسبب|بيؤدي|blocks|inhibits|reduces|increases|decreases|prevents|activates|stimulates|binds|because|leads to|results in)/i;
  const beyondKey = spoken.filter((word) => !answerKeyTokens.some((key) => sameStem(word, key)));
  // A mechanism only counts toward the right answer: describing how a wrong
  // drug works is not a reason for the right one.
  const mechanism = answerKey > 0 && mechanismCue.test(input.transcript) && beyondKey.length >= 2 ? 0.6 : 0;
  const reason = Math.max(explanationOverlap, mechanism);

  const distractorHits = input.distractors.map((option) => {
    const distinctive = Array.from(new Set(tokens(option))).filter((token) => !correctTokens.includes(token));
    if (!distinctive.length) return 0;
    return coverage(distinctive, spoken).hit / distinctive.length;
  });
  const distractor = Math.max(0, ...distractorHits);

  const connectives = /(because|since|therefore|so that|due to|which means|as a result|لأن|لان|علشان|بسبب|وبالتالي|عن طريق|(?:^|\s)ف[\u0600-\u06FF]{2,})/i;
  const structure =
    (spoken.length >= 6 ? 0.6 : spoken.length >= 3 ? 0.3 : 0) +
    (connectives.test(input.transcript) ? 0.4 : 0);

  let score = 4.5 * answerKey + 3.5 * reason + 2 * structure;
  if (distractor > answerKey + 0.2 && distractor >= 0.5) score -= 4 * distractor;
  if (answerKey === 0 && reason < 0.2) score = Math.min(score, 2);
  score = Math.max(0, Math.min(10, Math.round(score)));

  const verdict: Rubric["verdict"] = score >= 7 ? "correct" : score >= 4 ? "partial" : "incorrect";

  const strengths: string[] = [];
  const gaps: string[] = [];

  if (answerKey >= 0.6) {
    strengths.push(ar ? `سمّيتي الإجابة الصح: ${input.correct}` : `You named the right answer: ${input.correct}`);
  }
  if (reason >= 0.25) {
    strengths.push(ar ? "شرحك جاب السبب من المادة نفسها." : "Your answer gave the reason from the material itself.");
  }
  if (answerKey < 0.6) {
    gaps.push(ar ? `الإجابة الصح: ${input.correct}` : `The right answer is: ${input.correct}`);
  }
  if (reason < 0.25 && input.explanation) {
    gaps.push(ar ? `الشرح من المادة: ${input.explanation}` : `Why: ${input.explanation}`);
  }
  if (distractor > answerKey + 0.2 && distractor >= 0.5) {
    gaps.push(ar
      ? "إجابتك قريبة من إجابة غلط. راجعي الفرق بينهم."
      : "Your answer leaned toward a wrong option. Revise the difference between them.");
  }
  if (spoken.length < 6) {
    gaps.push(ar ? "جاوبي بجملة كاملة فيها السبب، مش الكلمة بس." : "Answer in a full sentence with the reason, not one word.");
  }

  return {
    score, verdict, strengths, gaps,
    matched: answerKeyMatch.matched,
    signals: {
      answerKey: Math.round(answerKey * 100) / 100,
      reason: Math.round(reason * 100) / 100,
      structure: Math.round(structure * 100) / 100,
      distractor: Math.round(distractor * 100) / 100,
    },
  };
}

function verdictLine(verdict: Rubric["verdict"], _score: number, language: Language): string {
  // The number is shown in its own block beside this line, so it is not
  // repeated here: a digit/slash run inside an Arabic sentence reorders.
  const ar = language === "ar";
  if (verdict === "correct") return ar ? "إجابة قوية." : "Strong answer.";
  if (verdict === "partial") return ar ? "إجابة ناقصة." : "Partly there.";
  return ar ? "الإجابة مش مظبوطة." : "That answer misses the point.";
}

type ModelVerdict = {
  score: number;
  verdict: "correct" | "partial" | "incorrect";
  feedback: string;
  strengths: string[];
  gaps: string[];
  followUp: string;
};

async function modelGrade(input: {
  question: string; options: string[]; correct: string; explanation: string;
  transcript: string; language: Language; subject?: string | null; topic?: string | null;
}): Promise<ModelVerdict | null> {
  if (!studyAiEnabled()) return null;
  const languageRule = input.language === "ar"
    ? "Write every field in Egyptian Arabic as a teacher speaking to a student. Keep medical terms in English where that is how students say them."
    : "Write every field in clear English.";
  try {
    const result = await callGemini({
      surface: "oral-exam",
      json: true,
      maxOutputTokens: 700,
      instruction: `You are examining a medical student orally. You are given the question, the answer key from the student's own question bank, and a transcript of what the student said out loud. Mark the spoken answer against the answer key only.
${languageRule}
Score out of 10. Be strict but fair: a vague answer that never names the key idea cannot score above 5.
Do not invent facts that are not in the answer key. Do not comment on the student's accent, grammar or transcription quality. Never ask for or use the student's name.
Return JSON only: {"score":0-10,"verdict":"correct|partial|incorrect","feedback":"2-3 sentences","strengths":[""],"gaps":[""],"followUp":"one short probing question about the same topic"}`,
      material: `SUBJECT: ${input.subject ?? ""}\nTOPIC: ${input.topic ?? ""}\nQUESTION: ${input.question}\nOPTIONS: ${input.options.join(" | ")}\nANSWER KEY: ${input.correct}\nEXPLANATION: ${input.explanation}\n\nWHAT THE STUDENT SAID (speech transcript): ${input.transcript}`,
    });
    const parsed = JSON.parse(result.text.replace(/^```json\s*|```$/g, "").trim()) as Partial<ModelVerdict>;
    // A malformed or empty model answer must fall back to the rubric grader
    // rather than be read as a zero: an unreachable model should never mark a
    // correct answer wrong.
    const rawScore = typeof parsed.score === "number" ? parsed.score : Number(parsed.score);
    if (!Number.isFinite(rawScore)) return null;
    const score = Math.max(0, Math.min(10, Math.round(rawScore)));
    return {
      score,
      verdict: parsed.verdict === "correct" || parsed.verdict === "partial" || parsed.verdict === "incorrect"
        ? parsed.verdict
        : score >= 7 ? "correct" : score >= 4 ? "partial" : "incorrect",
      feedback: typeof parsed.feedback === "string" ? parsed.feedback.slice(0, 900) : "",
      strengths: Array.isArray(parsed.strengths) ? parsed.strengths.filter((s) => typeof s === "string").slice(0, 4) : [],
      gaps: Array.isArray(parsed.gaps) ? parsed.gaps.filter((s) => typeof s === "string").slice(0, 4) : [],
      followUp: typeof parsed.followUp === "string" ? parsed.followUp.slice(0, 300) : "",
    };
  } catch (error) {
    console.warn("Oral exam model grading failed, falling back to the rubric grader.", error instanceof Error ? error.message : "unknown error");
    return null;
  }
}

/** Subjects available for an oral exam, so the setup screen can offer them. */
router.get("/oral-exam/subjects", async (req, res) => {
  const token = tokenFrom(req);
  const user = token ? await getSessionUser(token) : null;
  if (!user) return res.status(401).json({ message: "Please sign in to sit an oral exam." });
  if (refuse(res, await consumeAiUse(user.id))) return;
  const all = (await db.orm.public.Question.where({ isActive: true }).all()) as QuestionRecord[];
  const counts = new Map<string, number>();
  for (const question of all) {
    const key = question.subject || "Other";
    counts.set(key, (counts.get(key) || 0) + 1);
  }
  return res.json({
    engine: studyAiEnabled() ? "model" : "rubric",
    subjects: Array.from(counts.entries())
      .sort((a, b) => a[0].localeCompare(b[0]))
      .map(([subject, count]) => ({ subject, count })),
  });
});

/** The student's own material, so the examiner writes questions from it. */
router.get("/oral-exam/materials", async (req, res) => {
  const token = tokenFrom(req);
  const user = token ? await getSessionUser(token) : null;
  if (!user) return res.status(401).json({ message: "Please sign in to sit an oral exam." });
  if (refuse(res, await consumeAiUse(user.id))) return;

  const notes = (await db.orm.public.StudyNote.where({ userId: user.id }).all()) as {
    id: string; title: string; subject: string; content: string; updatedAt?: unknown;
  }[];
  const materials = notes
    .map((note) => ({
      id: `note:${note.id}`,
      title: note.title || "Untitled note",
      subject: note.subject || "",
      characters: (note.content || "").length,
    }))
    .sort((a, b) => b.characters - a.characters)
    .slice(0, 30);

  // Her decision: a student with no material of their own gets questions from
  // the bank, and the screen invites them to add a note. This is the default,
  // not a flag.
  return res.json({ materials, bankFallback: true });
});

/** Start: write questions from the student's own material, or draw from the bank. */
router.post("/oral-exam/start", async (req, res) => {
  const token = tokenFrom(req);
  const user = token ? await getSessionUser(token) : null;
  if (!user) return res.status(401).json({ message: "Please sign in to sit an oral exam." });
  if (refuse(res, await consumeAiUse(user.id))) return;
  if (!rateAllowed(user.id, 40)) return res.status(429).json({ message: "Too many oral exam requests. Wait a minute and try again." });

  const language = languageOf(req.body?.language);
  const subject = clean(req.body?.subject, 120);
  const topic = clean(req.body?.topic, 120);
  const count = Math.max(1, Math.min(5, Number(req.body?.count) || 3));

  // Material comes from the student's own account, or from text they pasted.
  // Nothing is borrowed from another teacher's material.
  const materialId = clean(req.body?.materialId, 120);
  const pasted = clean(req.body?.materialText, 12000);
  let material = pasted;
  let materialTitle = pasted ? (language === "ar" ? "النص اللي لصقتيه" : "The section you pasted") : "";
  let materialSubject = subject;

  if (!material && materialId.startsWith("note:")) {
    const note = await db.orm.public.StudyNote.where({ id: materialId.slice(5), userId: user.id }).first() as
      { title?: string; content?: string } | null;
    if (note?.content) {
      material = note.content;
      materialTitle = note.title || "Your note";
      const noteSubject = (note as { subject?: string }).subject;
      if (!materialSubject && noteSubject) materialSubject = noteSubject;
    }
  }

  const MIN_MATERIAL = 400;
  // Her decision (13 Dec): a student with no material still sits an exam. The
  // questions come from the bank, the source is labelled, and the screen
  // invites them to add a note so the next exam is written from their own
  // material. Never a dead end, never a silent swap.
  const materialLength = material.trim().length;
  // The source label already says where the questions came from, so this only
  // adds the reason.
  const materialNote = materialLength === 0
    ? (language === "ar" ? "مفيش مادة مرفوعة عندك لسه." : "You have not added any material yet.")
    : materialLength < MIN_MATERIAL
      ? (language === "ar"
        ? `المادة اللي اخترتها قصيرة (${materialLength} حرف) ومش كفاية لأسئلة بمستوى الامتحان.`
        : `The section you picked was too short to write exam-standard questions from (${materialLength} characters).`)
      : "";
  const invite = {
    text: language === "ar"
      ? "ارفعي ملزمة أو الصقي سكشن من المحاضرة، والامتحان اللي بعده يتكتب من مادتك انتي."
      : "Add a note or paste a lecture section, and the next exam is written from your own material.",
    href: "/study-tools",
    action: language === "ar" ? "أضيفي مادة" : "Add material",
  };

  const all = (await db.orm.public.Question.where({ isActive: true }).all()) as QuestionRecord[];
  const subjects = Array.from(new Set(all.map((q) => q.subject).filter(Boolean))) as string[];

  // The examiner writes its own questions when a model is configured. The bank
  // is the fallback, and the response always says which one produced them so a
  // student is never misled about where the questions came from.
  if (studyAiEnabled() && material.trim().length >= MIN_MATERIAL) {
    const generated = await generateQuestions({ subject: materialSubject, topic, count, language, material, userId: user.id });
    if (generated.ok) {
      return res.json({
        language,
        total: generated.questions.length,
        engine: "model",
        source: "model",
        sourceNote: language === "ar" ? `من: ${materialTitle}` : `From: ${materialTitle}`,
        questions: generated.questions.map((question) => ({
          id: question.id,
          text: question.text,
          subject: question.subject,
          topic: question.topic,
          difficulty: question.difficulty,
          options: question.options.map((option) => ({ id: option.id, text: option.text })),
        })),
        subjects: subjects.sort(),
      });
    }
    if (generated.refused) {
      return res.status(422).json({ message: generated.reason, refused: true });
    }
    // Generation failed (not refused): fall through to the bank below.
  }

  const pool = all.filter((question) =>
    (!subject || question.subject === subject) && (!topic || question.topic === topic));

  if (pool.length === 0) {
    return res.status(404).json({
      message: language === "ar"
        ? "مفيش أسئلة في بنك الأسئلة للمادة دي، ومفيش مادة عندك أكتب منها. ارفعي ملزمة أو الصقي سكشن من المحاضرة وأنا أكتب الأسئلة منها."
        : "There are no questions in the bank for that subject, and no material of your own to write from. Add a note or paste a lecture section and the examiner will write the questions from it.",
    });
  }

  const shuffled = [...pool].sort(() => Math.random() - 0.5).slice(0, Math.min(count, pool.length));
  const questions = [] as {
    id: string; text: string; subject?: string | null; topic?: string | null;
    difficulty?: string | null; options: { id: string; text: string }[];
  }[];

  for (const question of shuffled) {
    const options = (await db.orm.public.QuestionOption.where({ questionId: question.id }).all()) as OptionRecord[];
    questions.push({
      id: question.id,
      text: question.text,
      subject: question.subject,
      topic: question.topic,
      difficulty: question.difficulty,
      options: options.sort((a, b) => a.optionOrder - b.optionOrder).map((o) => ({ id: o.id, text: o.text })),
    });
  }

  return res.json({
    language,
    total: questions.length,
    engine: studyAiEnabled() ? "model" : "rubric",
    source: "bank",
    sourceNote: language === "ar" ? "من بنك الأسئلة، مش من مذكراتك" : "From the question bank, not from your notes",
    materialNote,
    invite,
    questions,
    subjects: subjects.sort(),
  });
});

/** Answer: mark one spoken answer and offer one follow-up. */
router.post("/oral-exam/answer", async (req, res) => {
  const token = tokenFrom(req);
  const user = token ? await getSessionUser(token) : null;
  if (!user) return res.status(401).json({ message: "Please sign in to sit an oral exam." });
  if (refuse(res, await consumeAiUse(user.id))) return;
  if (!rateAllowed(user.id)) return res.status(429).json({ message: "Too many oral exam requests. Wait a minute and try again." });

  const language = languageOf(req.body?.language);
  const questionId = clean(req.body?.questionId, 16000);
  const transcript = clean(req.body?.transcript, 4000);
  if (!questionId) return res.status(400).json({ message: "A question id is required." });
  if (transcript.length < 1) return res.status(400).json({ message: language === "ar" ? "مفيش إجابة اتسمعت." : "No answer was captured." });
  const loaded = await loadQuestion(questionId, user.id);
  if (!loaded) {
    return res.status(404).json({
      message: questionId.startsWith("oq1.")
        ? (language === "ar"
          ? "السؤال ده مش صالح تاني. ابدأي جلسة جديدة."
          : "That question is no longer valid. Start a new session.")
        : "That question is not in the bank any more.",
    });
  }

  const { question, options, correct } = loaded;
  // A sealed token is a question the examiner wrote from the student's own
  // material; anything else came from the bank. The marking screen says which,
  // so a bank question is never marked as if it were written from their notes.
  const questionSource = questionId.startsWith("oq2.") ? "model" : "bank";
  const explanation = question.explanation ?? "";
  const distractors = options.filter((option) => !option.isCorrect).map((option) => option.text);

  const model = await modelGrade({
    question: question.text,
    options: options.map((option) => option.text),
    correct: correct.text,
    explanation,
    transcript,
    language,
    subject: question.subject,
    topic: question.topic,
  });

  if (model) {
    return res.json({
      engine: "model",
      score: model.score,
      verdict: model.verdict,
      headline: verdictLine(model.verdict, model.score, language),
      feedback: model.feedback,
      strengths: model.strengths,
      gaps: model.gaps,
      followUp: model.followUp,
      correctAnswer: correct.text,
      explanation,
      source: questionSource,
      disclaimer: STUDY_DISCLAIMER,
    });
  }

  const rubric = rubricGrade({ transcript, correct: correct.text, explanation, distractors, language });
  const followUp = language === "ar"
    ? `طيب، تقدر تشرح ليه ${correct.text} بالتحديد؟`
    : `Now explain why ${correct.text} is the answer, not just that it is.`;

  return res.json({
    engine: "rubric",
    score: rubric.score,
    verdict: rubric.verdict,
    headline: verdictLine(rubric.verdict, rubric.score, language),
    feedback: rubric.verdict === "correct"
      ? (language === "ar" ? "إجابتك غطت الفكرة الأساسية." : "Your answer covered the key idea.")
      : (language === "ar" ? "إجابتك محتاجة الفكرة الأساسية أو السبب." : "Your answer is missing the key idea or the reason."),
    strengths: rubric.strengths,
    gaps: rubric.gaps,
    followUp,
    correctAnswer: correct.text,
    explanation,
    source: questionSource,
    signals: rubric.signals,
    disclaimer: STUDY_DISCLAIMER,
  });
});

/** Finish: turn the marked answers into a mark, strengths and a short plan. */
router.post("/oral-exam/finish", async (req, res) => {
  const token = tokenFrom(req);
  const user = token ? await getSessionUser(token) : null;
  if (!user) return res.status(401).json({ message: "Please sign in to sit an oral exam." });
  if (refuse(res, await consumeAiUse(user.id))) return;

  const language = languageOf(req.body?.language);
  const raw = Array.isArray(req.body?.results) ? req.body.results.slice(0, 10) : [];
  const results = raw.flatMap((item: any) => {
    if (!item || typeof item.questionId !== "string") return [];
    const score = Math.max(0, Math.min(10, Math.round(Number(item.score) || 0)));
    return [{
      questionId: item.questionId,
      score,
      topic: typeof item.topic === "string" ? item.topic.slice(0, 120) : "",
      verdict: typeof item.verdict === "string" ? item.verdict.slice(0, 400) : "",
      questionText: typeof item.question === "string" ? item.question.slice(0, 2000) : "",
      answerText: typeof item.answer === "string" ? item.answer.slice(0, 6000) : "",
    }];
  });
  if (results.length === 0) return res.status(400).json({ message: "No marked answers to summarise." });

  const ar = language === "ar";
  const total = results.reduce((sum: number, item: any) => sum + item.score, 0);
  const outOf = results.length * 10;
  const percent = Math.round((total / outOf) * 100);
  const band = percent >= 85 ? "excellent" : percent >= 70 ? "good" : percent >= 50 ? "borderline" : "needs-work";

  const weakTopics: string[] = Array.from(new Set(results.filter((item: any) => item.score < 7).map((item: any) => item.topic as string).filter(Boolean)));
  const strongTopics: string[] = Array.from(new Set(results.filter((item: any) => item.score >= 7).map((item: any) => item.topic as string).filter(Boolean)));

  const bandLine = {
    excellent: ar ? "مستوى ممتاز. إجاباتك دقيقة ومكتملة." : "Excellent. Your answers were accurate and complete.",
    good: ar ? "مستوى كويس. الفكرة موجودة، محتاجة تفاصيل أكتر." : "Good. The ideas are there; add more detail.",
    borderline: ar ? "على الحد. عارفة الكلمات، بس الشرح ناقص." : "Borderline. You know the words; the reasoning is thin.",
    "needs-work": ar ? "محتاج مذاكرة. ارجعي للشرح تحت." : "Needs work. Go back to the explanations below.",
  }[band];

  const strengths = strongTopics.length
    ? strongTopics.map((topic: string) => ar ? `${topic}: إجاباتك فيه قوية.` : `${topic}: your answers held up.`)
    : [ar ? "كمّلت الامتحان الشفوي بالكامل، وده بداية كويسة." : "You sat the whole viva, which is the right start."];

  const gaps = weakTopics.length
    ? weakTopics.map((topic: string) => ar ? `${topic}: راجعيه قبل الامتحان الجاي.` : `${topic}: revise before your next exam.`)
    : [ar ? "مفيش نقطة ضعف واضحة في الجلسة دي." : "No clear weak topic in this session."];

  const plan = results
    .filter((item: any) => item.score < 7)
    .map((item: any) => ar
      ? `اشرحي ${item.topic || "الموضوع ده"} بصوت عالي في دقيقة، من غير ما تبصي للملزمة.`
      : `Explain ${item.topic || "this topic"} out loud in one minute without looking at your notes.`);

  // The report is written down before it is returned, so a student can come back
  // to it from her profile instead of losing it when the page closes.
  let reportId: string | null = null;
  try {
    const subject = typeof req.body?.subject === "string" ? req.body.subject.slice(0, 160) : null;
    const materialTitle = typeof req.body?.materialTitle === "string" ? req.body.materialTitle.slice(0, 200) : null;
    const report = await db.orm.public.OralExamReport.create({
      userId: user.id,
      subject,
      materialTitle,
      score: total,
      total: outOf,
      percent,
      band,
      bandLine,
      strengths: strengths.slice(0, 20),
      gaps: gaps.slice(0, 20),
      plan: plan.slice(0, 20),
      questionCount: results.length,
      takenAt: Temporal.Now.instant(),
    });
    reportId = report.id;
    for (const [index, item] of results.entries()) {
      await db.orm.public.OralExamReportQuestion.create({
        reportId: report.id,
        position: index + 1,
        questionText: item.questionText || "Question text was not recorded.",
        topic: item.topic || null,
        answerText: item.answerText || null,
        score: item.score,
        maxScore: 10,
        verdict: item.verdict || null,
      });
    }
  } catch (error) {
    // A failed save must not lose the report the student just earned.
    console.error("oral exam report save failed", error instanceof Error ? error.message : "unknown error");
  }

  return res.json({
    total, outOf, percent, band,
    headline: ar ? `${total} من ${outOf}` : `${total} out of ${outOf}`,
    bandLine,
    strengths,
    gaps,
    plan: plan.length ? plan : [ar ? "كمّلي على نفس المستوى، وامتحني نفسك بكرة تاني." : "Keep the level up and test yourself again tomorrow."],
    answered: results.length,
    reportId,
    saved: Boolean(reportId),
  });
});

/** The saved vivas for this student, newest first. */
router.get("/oral-exam/reports", async (req, res) => {
  const token = tokenFrom(req);
  const user = token ? await getSessionUser(token) : null;
  if (!user) return res.status(401).json({ message: "Please sign in to see your oral exam reports." });
  try {
    const rows = await db.orm.public.OralExamReport.where({ userId: user.id }).all();
    const reports = rows
      .map((row: any) => ({
        id: row.id,
        subject: row.subject,
        materialTitle: row.materialTitle,
        score: row.score,
        total: row.total,
        percent: row.percent,
        band: row.band,
        bandLine: row.bandLine,
        questionCount: row.questionCount,
        takenAt: row.takenAt,
      }))
      .sort((a: any, b: any) => new Date(String(b.takenAt)).getTime() - new Date(String(a.takenAt)).getTime())
      .slice(0, 30);
    return res.json({ reports });
  } catch (error) {
    console.error("oral exam reports list failed", error instanceof Error ? error.message : "unknown error");
    return res.status(500).json({ message: "Could not load your oral exam reports." });
  }
});

/** One saved viva, with the per-question breakdown. */
router.get("/oral-exam/reports/:reportId", async (req, res) => {
  const token = tokenFrom(req);
  const user = token ? await getSessionUser(token) : null;
  if (!user) return res.status(401).json({ message: "Please sign in to see this report." });
  try {
    const report = await db.orm.public.OralExamReport.where({ id: req.params.reportId, userId: user.id }).first();
    if (!report) return res.status(404).json({ message: "That report is not in your account." });
    const questions = await db.orm.public.OralExamReportQuestion.where({ reportId: report.id }).all();
    return res.json({
      report: {
        id: report.id, subject: report.subject, materialTitle: report.materialTitle,
        score: report.score, total: report.total, percent: report.percent, band: report.band,
        bandLine: report.bandLine, strengths: report.strengths, gaps: report.gaps,
        plan: report.plan, questionCount: report.questionCount, takenAt: report.takenAt,
      },
      questions: questions
        .map((row: any) => ({
          position: row.position, questionText: row.questionText, topic: row.topic,
          answerText: row.answerText, score: row.score, maxScore: row.maxScore, verdict: row.verdict,
        }))
        .sort((a: any, b: any) => a.position - b.position),
    });
  } catch (error) {
    console.error("oral exam report read failed", error instanceof Error ? error.message : "unknown error");
    return res.status(500).json({ message: "Could not load that report." });
  }
});

export default router;
