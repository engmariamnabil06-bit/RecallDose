/**
 * One question, opened by someone who has no account.
 *
 * The link carries a random token and nothing else. What comes back is the
 * stem and the options - never the correct option, never the explanation,
 * never the question's source excerpt, and never anything about the student
 * who shared it. The answer is only computed when the visitor has picked one,
 * so it is not sitting in the page before they answer.
 *
 * Uploaded past papers and the exams made from them are not reachable from
 * here at all: a link can only point at a question in the bank.
 */
import { Router, type Request } from "express";
import M from "../messages.js";
import { randomBytes } from "node:crypto";
import { db } from "../db.js";
import { getSessionUser } from "../auth/sessionUser.js";
import { QUESTION_COLUMNS } from "../db-columns.js";

function sessionToken(req: Request): string | null {
  const value = req.headers.cookie?.split(";").find((part) => part.trim().startsWith("session="));
  if (!value) return null;
  try { return decodeURIComponent(value.trim().slice("session=".length)); } catch { return null; }
}

async function currentUser(req: Request) {
  const token = sessionToken(req);
  return token ? await getSessionUser(token) : null;
}

/** Only a live, approved, answerable bank question can be shared. */
async function shareableQuestion(questionId: string) {
  const question = await db.orm.public.Question.select(...QUESTION_COLUMNS).where({ id: questionId }).first();
  if (!question || !question.isActive || question.reviewStatus !== "APPROVED") return null;
  const options = await db.orm.public.QuestionOption.where({ questionId }).all();
  if (options.length < 2 || !options.some((option) => option.isCorrect)) return null;
  return { question, options };
}

export const shareRouter = Router();

shareRouter.post("/questions/:questionId", async (req, res) => {
  const user = await currentUser(req);
  if (!user) return res.status(401).json({ ...M.share_please_sign_in_to_share });

  const found = await shareableQuestion(req.params.questionId);
  if (!found) return res.status(404).json({ ...M.share_that_question_cannot_be_shared });

  const existing = await db.orm.public.ShareLink.where({ questionId: found.question.id, userId: user.id }).all();
  const live = existing.find((row) => !row.revokedAt);
  if (live) return res.json({ token: live.token, path: `/q/${live.token}` });

  const token = randomBytes(18).toString("base64url");
  const row = await db.orm.public.ShareLink.create({ token, questionId: found.question.id, userId: user.id });
  return res.json({ token: row.token, path: `/q/${row.token}` });
});

export const publicShareRouter = Router();

/** The token, resolved to one live question. Anything else is a 404. */
async function openLink(token: string) {
  if (!token || token.length < 16 || token.length > 64) return null;
  const link = await db.orm.public.ShareLink.where({ token }).first();
  if (!link || link.revokedAt) return null;
  const found = await shareableQuestion(link.questionId);
  return found;
}

publicShareRouter.get("/questions/:token", async (req, res) => {
  const found = await openLink(req.params.token);
  if (!found) return res.status(404).json({ ...M.share_this_link_does_not_work });

  // Field by field, not the row: a spread of the question would carry the
  // explanation and the source excerpt to a stranger.
  const options = [...found.options]
    .sort((a, b) => a.optionOrder - b.optionOrder)
    .map((option) => ({ id: option.id, text: option.text }));

  return res.json({
    question: {
      stem: found.question.text,
      subject: found.question.subject ?? null,
      options,
    },
  });
});

publicShareRouter.post("/questions/:token/answer", async (req, res) => {
  const found = await openLink(req.params.token);
  if (!found) return res.status(404).json({ ...M.share_this_link_does_not_work });

  const optionId = typeof req.body?.optionId === "string" ? req.body.optionId : "";
  const picked = found.options.find((option) => option.id === optionId);
  if (!picked) return res.status(400).json({ ...M.share_pick_one_of_the_answers });

  const correct = found.options.find((option) => option.isCorrect) ?? null;
  return res.json({
    correct: Boolean(picked.isCorrect),
    correctOptionId: correct?.id ?? null,
    explanation: found.question.explanation ?? null,
  });
});
