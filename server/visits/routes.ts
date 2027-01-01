/**
 * Who opened the site without signing in.
 *
 * A page view is recorded here only for a visitor who is not signed in: a
 * student's own traffic is not visitor traffic, so their hits are dropped. What
 * is kept is deliberately thin - a random id this site put in its own cookie,
 * the page they opened, and when. No address, no browser string, no device
 * fingerprint, nothing typed into a form. The id exists only so two hits can be
 * told apart as "the same visitor" or "someone else"; it is not linked to any
 * account, and it disappears when the cookie does.
 *
 * Only the owner's screens read this table, and rows older than 90 days are
 * removed.
 */
import { Router, type Request } from "express";
import crypto from "crypto";
import { db } from "../db.js";
import { getSessionUser } from "../auth/sessionUser.js";

const router = Router();

const VISITOR_COOKIE = "rd_vid";
const VISITOR_COOKIE_MAX_AGE = 365 * 24 * 60 * 60;
/** Rows older than this are pruned; the owner's screens read 30 days. */
const KEEP_DAYS = 90;
/** The same visitor opening the same page again inside this window is one visit. */
const SAME_PAGE_WINDOW_MS = 30 * 60 * 1000;
/** How many old rows one write may remove, so a request never becomes a sweep. */
const PRUNE_BATCH = 200;

/** Crawlers and link previews are not people; they are not counted. */
const BOT_AGENT = /bot\b|crawler|spider|crawling|slurp|bingpreview|facebookexternalhit|headless|curl\/|wget\/|python-requests|go-http-client|axios\//i;

const recentHits = new Map<string, number>();

function cookieValue(req: Request, name: string): string | null {
  const header = req.headers.cookie;
  if (!header) return null;
  const found = header.split(";").find((part) => part.trim().startsWith(`${name}=`));
  if (!found) return null;
  try {
    return decodeURIComponent(found.trim().slice(name.length + 1));
  } catch {
    return null;
  }
}

function sessionToken(req: Request): string | null {
  const value = cookieValue(req, "session");
  return value && value.length > 0 ? value : null;
}

/**
 * The page as the owner reads it: no query string, no fragment, and a long id
 * folded into `:id` so one student's lecture does not become its own row.
 */
function normalizePath(value: unknown): string | null {
  if (typeof value !== "string") return null;
  let path = value.trim();
  if (!path.startsWith("/")) return null;
  path = path.split("#")[0].split("?")[0];
  path = path.replace(/\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi, "/:id");
  path = path.replace(/\/\d{4,}(?=\/|$)/g, "/:id");
  if (path.length > 180) path = path.slice(0, 180);
  if (path.startsWith("/api")) return null;
  return path || "/";
}

function setVisitorCookie(res: import("express").Response, visitorKey: string) {
  const sameSite = process.env.COOKIE_SAME_SITE?.toLowerCase() === "none" ? "None" : "Lax";
  const secure = process.env.NODE_ENV === "production" || sameSite === "None" ? "; Secure" : "";
  res.setHeader(
    "Set-Cookie",
    `${VISITOR_COOKIE}=${encodeURIComponent(visitorKey)}; Path=/; Max-Age=${VISITOR_COOKIE_MAX_AGE}; SameSite=${sameSite}; HttpOnly${secure}`,
  );
}

async function pruneOldRows(now: number) {
  const cutoff = now - KEEP_DAYS * 24 * 60 * 60 * 1000;
  const rows = (await db.orm.public.PageVisit.all()) as Array<{ id: string; createdAt: unknown }>;
  const old = rows
    .filter((row) => {
      const stamp = new Date(String(row.createdAt)).getTime();
      return Number.isFinite(stamp) && stamp < cutoff;
    })
    .slice(0, PRUNE_BATCH);
  for (const row of old) {
    await db.orm.public.PageVisit.where({ id: row.id }).delete();
  }
}

/**
 * One page view from a signed-out visitor. The browser calls this on every
 * route change; the answer is always small and never says why a hit was not
 * kept.
 */
router.post("/visit", async (req, res) => {
  try {
    const path = normalizePath((req.body as { path?: unknown } | undefined)?.path);
    if (!path) return res.status(204).end();

    const agent = String(req.headers["user-agent"] ?? "");
    if (!agent || BOT_AGENT.test(agent)) return res.status(204).end();

    const token = sessionToken(req);
    const user = token ? await getSessionUser(token) : null;
    // A signed-in student is not a visitor: their page views are their own.
    if (user) return res.json({ recorded: false });

    let visitorKey = cookieValue(req, VISITOR_COOKIE);
    let issued = false;
    if (!visitorKey || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(visitorKey)) {
      visitorKey = crypto.randomUUID();
      issued = true;
    }
    if (issued) setVisitorCookie(res, visitorKey);

    const now = Date.now();
    const key = `${visitorKey} ${path}`;
    const last = recentHits.get(key) ?? 0;
    if (now - last < SAME_PAGE_WINDOW_MS) return res.json({ recorded: false });

    recentHits.set(key, now);
    if (recentHits.size > 5000) {
      for (const [entry, stamp] of recentHits) {
        if (now - stamp > SAME_PAGE_WINDOW_MS) recentHits.delete(entry);
      }
    }

    await db.orm.public.PageVisit.create({ visitorKey, path });

    // Old rows leave on their own, a few at a time, so nothing has to remember
    // to clean this table up later.
    if (Math.random() < 0.05) {
      pruneOldRows(now).catch((error) => {
        console.warn("page visit prune", error instanceof Error ? error.message.slice(0, 120) : "unknown");
      });
    }

    return res.json({ recorded: true });
  } catch (error) {
    console.error("POST /api/visit", error instanceof Error ? error.message.slice(0, 200) : "unknown");
    return res.status(204).end();
  }
});

export default router;
