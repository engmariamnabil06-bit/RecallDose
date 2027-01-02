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
 *
 * The same token also answers as a page. A link sent into a year group is read
 * first by WhatsApp, which does not run the app: it takes the title, the
 * description and the picture out of the HTML itself. So /q/<token> is served
 * with that one question in its <head>, and everything else - the options, the
 * answer, the explanation - still comes from the JSON endpoint once a person is
 * really there. Nothing about the student goes in either.
 */
import { Router, type NextFunction, type Request, type Response } from "express";
import M from "../messages.js";
import { randomBytes } from "node:crypto";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { db } from "../db.js";
import { getSessionUser } from "../auth/sessionUser.js";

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
  const question = await db.orm.public.Question.where({ id: questionId }).first();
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

/* ------------------------------------------------------------------ *
 * The link as a page, and as a card in the group chat.
 * ------------------------------------------------------------------ */

const ARABIC = /[\u0600-\u06FF]/;

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function clip(value: string, max: number): string {
  const clean = value.replace(/\s+/g, " ").trim();
  if (clean.length <= max) return clean;
  return `${clean.slice(0, max - 1).trimEnd()}…`;
}

/**
 * The app's own HTML, read once.
 *
 * The page served here is the site itself with a different <head>: the browser
 * gets the same bundle it would get from any other address, and the router
 * shows the shared question. `npm run build:api` copies the built shell next to
 * the compiled server so the function carries it.
 */
let shellPromise: Promise<string | null> | null = null;
function appShell(): Promise<string | null> {
  if (!shellPromise) {
    const fromCompiled = fileURLToPath(new URL("../../share-shell.html", import.meta.url));
    const candidates = [
      process.env.SHARE_SHELL_PATH,
      fromCompiled,
      `${process.cwd()}/dist/index.html`,
      `${process.cwd()}/index.html`,
    ].filter((value): value is string => Boolean(value));
    shellPromise = (async () => {
      for (const candidate of candidates) {
        try {
          const html = await readFile(candidate, "utf8");
          if (html.includes("</head>")) return html;
        } catch {
          // The next candidate may be the one this deployment carries.
        }
      }
      return null;
    })();
  }
  return shellPromise;
}

/** The address the link was opened on, so a preview points at its own build. */
function originOf(req: Request): string {
  const first = (value: string | string[] | undefined, fallback: string) =>
    (Array.isArray(value) ? value[0] : value)?.split(",")[0].trim() || fallback;
  const proto = first(req.headers["x-forwarded-proto"], "https");
  const host = first(req.headers["x-forwarded-host"], first(req.headers.host, "recall-dose.vercel.app"));
  return `${proto}://${host}`;
}

function shareHead(origin: string, token: string, question: { stem: string; subject: string | null }): string {
  const title = clip(question.stem, 130);
  const subject = question.subject ? `${clip(question.subject, 40)} · ` : "";
  const description = `${subject}Answer it and see the explanation · جاوب وشوف الشرح`;
  const url = `${origin}/q/${token}`;
  const image = `${origin}/og/og-share-question-1200x630.png`;
  const imageAlt = "RecallDose: a question from the bank, and a place to answer it.";
  const locale = ARABIC.test(question.stem) ? "ar_EG" : "en_US";
  return [
    `<title>${escapeHtml(title)} · RecallDose</title>`,
    `<meta name="description" content="${escapeHtml(description)}" />`,
    `<meta name="robots" content="noindex" />`,
    `<meta property="og:type" content="article" />`,
    `<meta property="og:site_name" content="RecallDose" />`,
    `<meta property="og:title" content="${escapeHtml(title)}" />`,
    `<meta property="og:description" content="${escapeHtml(description)}" />`,
    `<meta property="og:url" content="${escapeHtml(url)}" />`,
    `<meta property="og:image" content="${escapeHtml(image)}" />`,
    `<meta property="og:image:type" content="image/png" />`,
    `<meta property="og:image:width" content="1200" />`,
    `<meta property="og:image:height" content="630" />`,
    `<meta property="og:image:alt" content="${escapeHtml(imageAlt)}" />`,
    `<meta property="og:locale" content="${locale}" />`,
    `<meta name="twitter:card" content="summary_large_image" />`,
    `<meta name="twitter:title" content="${escapeHtml(title)}" />`,
    `<meta name="twitter:description" content="${escapeHtml(description)}" />`,
    `<meta name="twitter:image" content="${escapeHtml(image)}" />`,
  ].join("\n    ");
}

/** The site's own head, with the site's own title and card taken out first. */
function withHead(shell: string, head: string): string {
  const stripped = shell
    .replace(/<title>[\s\S]*?<\/title>/i, "")
    .replace(/<meta[^>]*\sname="description"[^>]*>/gi, "")
    .replace(/<meta[^>]*\s(?:property|name)="(?:og|twitter):[^"]*"[^>]*>/gi, "")
    .replace(/<link[^>]*\srel="canonical"[^>]*>/gi, "");
  return stripped.replace(/<\/head>/i, `    ${head}\n  </head>`);
}

/**
 * If the deployment somehow carries no shell, the question still opens: a page
 * with no app behind it, the stem, the options as text, and the way in.
 */
function standalone(origin: string, token: string, question: { stem: string; options: Array<{ text: string }> }): string {
  const options = question.options
    .map((option) => `<li>${escapeHtml(option.text)}</li>`)
    .join("");
  return `<!doctype html><html lang="en"><head><meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
${shareHead(origin, token, { stem: question.stem, subject: null })}
<style>body{margin:0;background:#050610;color:#f7f6ff;font-family:system-ui,sans-serif;padding:24px}
main{max-width:620px;margin:0 auto}h1{font-size:20px;line-height:1.5}li{margin:8px 0;padding:12px;border:1px solid #ffffff1a;border-radius:12px;list-style:none;background:#121425}
a{display:inline-block;margin-top:20px;padding:12px 18px;border-radius:12px;background:linear-gradient(100deg,#8b5cf6,#4f7cf7);color:#fff;font-weight:700;text-decoration:none}</style>
</head><body><main><p>A question from RecallDose</p><h1 dir="auto">${escapeHtml(question.stem)}</h1>
<ul>${options}</ul><a href="${escapeHtml(origin)}/register">Answer it on RecallDose</a></main></body></html>`;
}

/**
 * GET /q/<token>, and the same thing the rewrite hands the function as
 * GET /api?token=<token>. Anything that is not a live link answers 404 and
 * still lands on the app, which says in its own words that the link is gone.
 */
export async function sharePage(req: Request, res: Response, next: NextFunction) {
  const raw = req.params?.token ?? (req.query as Record<string, unknown> | undefined)?.token;
  const token = typeof raw === "string" ? raw : "";
  if (!token) return next();

  const origin = originOf(req);
  const found = await openLink(token);
  const shell = await appShell();

  res.setHeader("Content-Type", "text/html; charset=utf-8");
  res.setHeader("Cache-Control", "public, max-age=60, s-maxage=300");

  if (!found) {
    res.status(404);
    if (shell) {
      res.send(withHead(shell, `<title>This link does not work · RecallDose</title>\n    <meta name="robots" content="noindex" />`));
      return;
    }
    res.send(`<!doctype html><html lang="en"><head><meta charset="utf-8" /><meta name="robots" content="noindex" /><title>This link does not work · RecallDose</title></head><body style="font-family:system-ui,sans-serif;padding:32px"><p>This link does not work, or the question was removed.</p><p><a href="${escapeHtml(origin)}/">RecallDose</a></p></body></html>`);
    return;
  }

  const question = { stem: found.question.text, subject: found.question.subject ?? null };
  if (!shell) {
    res.send(standalone(origin, token, { stem: question.stem, options: found.options }));
    return;
  }
  res.send(withHead(shell, shareHead(origin, token, question)));
}
