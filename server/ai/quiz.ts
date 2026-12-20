import crypto from "node:crypto";
import { generateQuestionsFromNotes, parseGeneratedSet, questionSetProblem } from "./study-ai.js";

/**
 * Tutor quiz, one question at a time.
 *
 * The answer is never sent to the browser before the student picks: each item
 * carries an HMAC-sealed token instead, and the answer is only released by
 * /quiz/answer after a choice is made. Sealing rather than trusting the prompt
 * is what stops the answer key reappearing when a model is in a helpful mood.
 */

const SECRET = process.env.SESSION_SECRET?.trim() || "recall-dose-quiz";

type AnswerPayload = {
  i: number;
  correct: number;
  explanation: string;
  source?: string;
};

function sign(payload: string): string {
  return crypto.createHmac("sha256", SECRET).update(payload).digest("base64url");
}

export function sealAnswer(payload: AnswerPayload): string {
  const body = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  return `${body}.${sign(body)}`;
}

export function openAnswer(token: string): AnswerPayload | null {
  const [body, mac] = String(token ?? "").split(".");
  if (!body || !mac) return null;
  const expected = sign(body);
  if (mac.length !== expected.length) return null;
  try {
    if (!crypto.timingSafeEqual(Buffer.from(mac), Buffer.from(expected))) return null;
    return JSON.parse(Buffer.from(body, "base64url").toString("utf8")) as AnswerPayload;
  } catch {
    return null;
  }
}

export type QuizItem = {
  index: number;
  stem: string;
  options: string[];
  answerToken: string;
};

export async function startQuiz(material: string, count: number): Promise<{ items: QuizItem[] }> {
  const result = await generateQuestionsFromNotes(material, count);
  const set = parseGeneratedSet(result.text);
  if (!set || questionSetProblem(set)) {
    throw new Error("The questions came back unusable. Try again, or add a little more of the lecture.");
  }
  const questions = (set.questions ?? []).slice(0, count);
  return {
    items: questions.map((question, index) => ({
      index,
      stem: String(question.stem ?? ""),
      options: (question.options ?? []).map((option) => String(option)),
      answerToken: sealAnswer({
        i: index,
        correct: Number(question.correctIndex ?? 0),
        explanation: String(question.explanation ?? ""),
        source: question.source ? String(question.source) : undefined,
      }),
    })),
  };
}
