/**
 * Reading a past paper into questions.
 *
 * A faculty paper is a list of numbered questions with lettered answers, and
 * that shape is regular enough to read without a model. Keeping it deterministic
 * means the same paper always reads the same way, costs nothing, and never
 * invents a question the paper does not contain.
 *
 * There is no answer key here on purpose: the faculty gives none, so the paper
 * is sat and then marked by the student who sat it.
 */

export type PaperQuestion = { stem: string; options: string[] };

const QUESTION_START = /^\s*(\d{1,3})\s*[.)\-–]\s+(.*)$/;
const OPTION_START = /^\s*[\(\[]?([A-Ea-e]|[ivxIVX]{1,4})[\)\].\-]\s+(.*)$/;
const PAGE_NOISE = /^\s*(page\s*\d+(\s*(of|\/)\s*\d+)?|\d+\s*\|\s*page|\d{1,3})\s*$/i;

function clean(value: string): string {
  return value.replace(/\s+/g, " ").trim();
}

export function parseQuestions(text: string): PaperQuestion[] {
  const lines = text.replace(/\r\n?/g, "\n").split("\n");
  const questions: PaperQuestion[] = [];
  let stem: string[] = [];
  let options: string[] = [];
  let inOptions = false;

  const flush = () => {
    const joined = clean(stem.join(" "));
    const kept = options.map(clean).filter(Boolean);
    if (joined.length >= 8 && kept.length >= 2) questions.push({ stem: joined, options: kept });
    stem = [];
    options = [];
    inOptions = false;
  };

  for (const raw of lines) {
    const line = raw.trim();
    if (!line || PAGE_NOISE.test(line)) continue;

    const question = QUESTION_START.exec(line);
    if (question) {
      // A numbered line always opens the next question, including straight
      // after the previous question's answers. Sub-points inside an answer are
      // written as letters, so a number is never one of those.
      flush();
      stem = [question[2]];
      continue;
    }

    const option = OPTION_START.exec(line);
    if (option && stem.length > 0) {
      inOptions = true;
      options.push(option[2]);
      continue;
    }

    if (inOptions) {
      // A wrapped answer line continues the last option; anything else is the
      // start of the next question's stem only when the number above matched.
      if (options.length > 0) options[options.length - 1] += " " + line;
      continue;
    }

    if (stem.length > 0) stem.push(line);
  }
  flush();

  return questions;
}
