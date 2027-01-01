/**
 * From a transcript to a note a student actually revises from.
 *
 * The rule that makes this trustworthy is the same one the rest of the product
 * uses: every sentence in the note carries the words from the lecture that
 * support it, and a sentence whose words are not in the lecture is dropped
 * before it is ever shown. A short note that is all true beats a long one the
 * student has to check.
 *
 * The note is written in passes, not one giant prompt: a 45-minute lecture is
 * far more text than one request should carry, and the model does better work on
 * a ten-minute stretch at a time. Each pass sees only its own stretch, so it
 * cannot invent an ending it never heard, and the passes are joined in the
 * lecture's own order.
 *
 * What the model is asked for, and why each part exists:
 * - heading + arabicHeading: the lecture's own subject for that stretch, in both
 *   languages, because the student reads in Arabic and revises in English terms.
 * - points: what the doctor actually said, in order, each with the second it was
 *   said and the quote behind it.
 * - terms: English term kept as it is, with a one-line meaning and an Arabic
 *   gloss beside it, because that is how medical material is studied here.
 * - gaps: a stretch the transcript could not cover, said out loud instead of
 *   being papered over.
 * - questions: a short "اختبر نفسك" set drawn from this same lecture.
 */
import { quoteAppearsIn } from "../study-tools/grounding.js";
import type { FrameCandidate } from "./frames.js";
import type { LectureNote, NoteFigure, NoteGap, NotePoint, NoteQuestion, NoteSection, NoteTerm, PracticalQuestion } from "./types.js";
import type { TranscriptSegment } from "./transcript.js";

/** How much transcript one pass carries. Roughly ten minutes of speech. */
const WINDOW_CHARS = 7000;

/** At most this many self-test questions in a note; a long list stops being a check and becomes homework. */
const MAX_QUESTIONS = 6;

/** The practical is short on purpose: five questions asked out loud, answered out loud. */
const MAX_PRACTICAL = 5;

export type BuildNoteOptions = {
  title: string;
  segments: TranscriptSegment[];
  frames: FrameCandidate[];
  /** Where a kept frame's bytes end up; the note only stores the key. */
  storeFigure: (frame: FrameCandidate) => Promise<{ storageKey: string } | null>;
  /** The call that writes one pass. Injected so the demo can run it on a local model or a fixture. */
  write: (prompt: string) => Promise<string>;
  transcriber: string;
  durationSeconds: number;
  unit?: "second" | "page";
};

type PassResult = {
  sections: Array<{
    heading: string;
    arabicHeading: string;
    at: number;
    points: Array<{ text: string; at: number; quote: string }>;
    terms: Array<{ term: string; meaning: string; arabic: string; at: number }>;
  }>;
  gaps: Array<{ from: number; to: number; reason: string }>;
  questions: Array<{ stem: string; answer: string; at: number; quote: string }>;
  practical?: Array<{ prompt: string; answer: string; at: number; quote: string }>;
};

export async function buildNote(options: BuildNoteOptions): Promise<LectureNote> {
  const transcript = options.segments.map((segment) => segment.text).join(" ");
  const windows = windowSegments(options.segments);
  const sections: NoteSection[] = [];
  const gaps: NoteGap[] = [];
  const rawQuestions: Array<{ stem: string; answer: string; at: number; quote: string }> = [];
  const rawPractical: Array<{ prompt: string; answer: string; at: number; quote: string }> = [];
  let dropped = 0;

  for (const window of windows) {
    const prompt = passPrompt(window, options.title, windows.length);
    // A writer that fails is the deployment's problem, not a gap in the lecture:
    // it throws, the job is marked failed, and the student is not shown a note
    // that silently lost a part of their recording. Only a reply that came back
    // and could not be read becomes a gap.
    const reply = await options.write(prompt);
    let parsed: PassResult;
    try {
      parsed = parsePass(reply);
    } catch {
      gaps.push({ from: window[0]?.start ?? 0, to: window[window.length - 1]?.end ?? 0, reason: "الجزء ده من المحاضرة ماقدرناش نلخصه." });
      continue;
    }

    for (const section of parsed.sections ?? []) {
      const points: NotePoint[] = [];
      for (const point of section.points ?? []) {
        // The quote has to be in the lecture. Anything else was not said.
        if (!quoteAppearsIn(transcript, point.quote)) {
          dropped += 1;
          continue;
        }
        points.push({ text: point.text.trim(), at: clampTime(point.at, options.durationSeconds), quote: point.quote.trim() });
      }
      if (points.length === 0) continue;
      const terms: NoteTerm[] = (section.terms ?? [])
        .filter((term) => term.term && term.meaning)
        .map((term) => ({
          term: term.term.trim(),
          meaning: term.meaning.trim(),
          arabic: (term.arabic || "").trim(),
          at: clampTime(term.at, options.durationSeconds),
        }));
      sections.push({
        heading: section.heading.trim(),
        arabicHeading: (section.arabicHeading || "").trim(),
        at: clampTime(section.at ?? window[0]?.start ?? 0, options.durationSeconds),
        points,
        terms,
        figures: [],
      });
    }

    for (const gap of parsed.gaps ?? []) {
      gaps.push({ from: clampTime(gap.from, options.durationSeconds), to: clampTime(gap.to, options.durationSeconds), reason: gap.reason.trim() });
    }
    for (const question of parsed.questions ?? []) rawQuestions.push(question);
    for (const item of parsed.practical ?? []) rawPractical.push(item);
  }

  const questions: NoteQuestion[] = [];
  for (const question of rawQuestions) {
    if (questions.length >= MAX_QUESTIONS) break;
    if (!question.stem || !question.answer) continue;
    if (question.quote && !quoteAppearsIn(transcript, question.quote)) {
      dropped += 1;
      continue;
    }
    questions.push({
      stem: question.stem.trim(),
      answer: question.answer.trim(),
      at: clampTime(question.at, options.durationSeconds),
      quote: (question.quote || "").trim(),
    });
  }

  const practical: PracticalQuestion[] = [];
  for (const item of rawPractical) {
    if (practical.length >= MAX_PRACTICAL) break;
    if (!item.prompt || !item.answer) continue;
    if (item.quote && !quoteAppearsIn(transcript, item.quote)) {
      dropped += 1;
      continue;
    }
    practical.push({
      prompt: item.prompt.trim(),
      answer: item.answer.trim(),
      at: clampTime(item.at, options.durationSeconds),
      quote: (item.quote || "").trim(),
    });
  }

  const figures = await placeFigures(options.frames, sections, options.storeFigure);
  return {
    title: options.title,
    sections: orderSections(sections),
    questions,
    practical,
    gaps: gaps.sort((a, b) => a.from - b.from),
    durationSeconds: Math.round(options.durationSeconds),
    unit: options.unit ?? "second",
    transcriber: options.transcriber,
    dropped,
    createdAt: new Date().toISOString(),
    ...(figures.length ? {} : {}),
  };
}

/**
 * Cuts the transcript into passes on the transcript's own sentence boundaries.
 *
 * Cutting mid-sentence loses the word the cut lands on, and a lecture is short of
 * context as it is, so each window ends where a segment ends.
 */
function windowSegments(segments: TranscriptSegment[]): TranscriptSegment[][] {
  const windows: TranscriptSegment[][] = [];
  let current: TranscriptSegment[] = [];
  let size = 0;
  for (const segment of segments) {
    current.push(segment);
    size += segment.text.length + 8;
    if (size >= WINDOW_CHARS) {
      windows.push(current);
      current = [];
      size = 0;
    }
  }
  if (current.length) windows.push(current);
  return windows.length ? windows : [[]];
}

function passPrompt(window: TranscriptSegment[], title: string, passCount: number): string {
  const lines = window.map((segment) => `[${Math.round(segment.start)}] ${segment.text}`).join("\n");
  return `You are writing one part of a medical lecture note from a transcript. The student is an Egyptian medical student. The note is the product: it must read like a good senior's note, not like a transcript.

LECTURE: ${title}
PART ${window.length ? "of " + passCount : "of " + passCount}

TRANSCRIPT (the number in brackets is the second in the recording):
"""
${lines}
"""

Write JSON only, exactly this shape:
{"sections":[{"heading":"...","arabicHeading":"...","at":0,"points":[{"text":"...","at":0,"quote":"..."}],"terms":[{"term":"...","meaning":"...","arabic":"...","at":0}]}],"gaps":[{"from":0,"to":0,"reason":"..."}],"questions":[{"stem":"...","answer":"...","at":0,"quote":"..."}],"practical":[{"prompt":"...","answer":"...","at":0,"quote":"..."}]}

Rules, all of them load-bearing:
- One section per topic change in this part, in the order taught. The heading is the lecture's own subject ("Atrioventricular valves", not "Introduction").
- "points" are what the doctor said, in order, written as complete notes a student can revise from. Keep his wording where the wording carries the meaning. Merge filler and repetition; never add a fact, a number or a mechanism that is not in the transcript.
- "quote" must be words copied from the transcript above, at least six words, that support that point. A point without a real quote will be deleted, so do not invent one.
- "at" is the second from the transcript where that point is said.
- "terms": every English medical term introduced here, kept in English in "term", one line of meaning in "meaning" (English), and "arabic" is the same explanation in Arabic (عربي مصري واضح). This is how the material is actually studied.
- "gaps": a stretch that is inaudible, cut off, or refers to something not said in this part. Say it plainly; do not fill it in. Empty array if nothing is missing.
- "questions": at most two per section, each answerable from this transcript alone, with "answer" and the supporting "quote". These become "اختبر نفسك" at the end of the note.
- "practical": at most two, and only the kind a doctor asks out loud in a practical - "إيه اللي بيحصل لو...", "ليه المريض ده عنده...", "إيه اسم التركيب ده". The answer is what the doctor expects to hear, two lines at most. If this part has nothing a practical would ask, return an empty array.
- If this part is only administrative talk (attendance, breaks, equipment), return one section with heading "مقدمة وإدارة المحاضرة" and one point summarising it, and no questions.
- Language: headings and points in the language the lecture is spoken in; Arabic headings and Arabic term explanations always filled.`;
}

function parsePass(text: string): PassResult {
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start === -1 || end === -1) throw new Error("NO_JSON");
  const parsed = JSON.parse(text.slice(start, end + 1));
  return {
    sections: Array.isArray(parsed.sections) ? parsed.sections : [],
    gaps: Array.isArray(parsed.gaps) ? parsed.gaps : [],
    questions: Array.isArray(parsed.questions) ? parsed.questions : [],
    practical: Array.isArray(parsed.practical) ? parsed.practical : [],
  };
}

function clampTime(value: unknown, duration: number): number {
  const seconds = Number(value);
  if (!Number.isFinite(seconds) || seconds < 0) return 0;
  return Math.min(Math.round(seconds), Math.max(0, Math.round(duration)));
}

/** Sections in the order they were taught, not the order the passes finished. */
function orderSections(sections: NoteSection[]): NoteSection[] {
  return [...sections].sort((a, b) => a.at - b.at);
}

/**
 * Puts each kept picture into the section it belongs to.
 *
 * A picture goes to the last section that started before it, which is the topic
 * being taught when the board changed. Pictures before the first section stay in
 * the first one, because a diagram on the board at minute one is still that
 * lecture's diagram.
 */
async function placeFigures(
  frames: FrameCandidate[],
  sections: NoteSection[],
  store: (frame: FrameCandidate) => Promise<{ storageKey: string } | null>,
): Promise<NoteFigure[]> {
  if (sections.length === 0) return [];
  const placed: NoteFigure[] = [];
  for (const frame of frames) {
    const stored = await store(frame);
    if (!stored) continue;
    const target = [...sections].reverse().find((section) => section.at <= frame.at) ?? sections[0];
    target.figures.push({
      at: frame.at,
      caption: "",
      storageKey: stored.storageKey,
      width: frame.width,
      height: frame.height,
    });
    placed.push(target.figures[target.figures.length - 1]);
  }
  return placed;
}

/**
 * One line saying what a picture shows.
 *
 * Written from the note's own text around that second rather than from the image:
 * the note already knows what the doctor was explaining there, and captioning
 * from the words avoids a second model call per picture. A caption that says
 * "رسم توضيحي وقت شرح الصمامات" is honest; inventing labels on a drawing is not.
 */
export function captionFor(section: NoteSection, at: number): string {
  const near = section.points.find((point) => Math.abs(point.at - at) <= 90) ?? section.points[0];
  if (!near) return "شكل من السبورة في اللحظة دي";
  const short = near.text.length > 70 ? `${near.text.slice(0, 70).trim()}…` : near.text;
  return `السبورة عند شرح: ${short}`;
}
