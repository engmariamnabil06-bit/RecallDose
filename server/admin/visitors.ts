/**
 * Signed-out visitors, as the owner reads them.
 *
 * The rows come from PageVisit, which holds no account and no personal detail:
 * a random cookie id, the page, and the time. This turns them into the four
 * things the owner asked for - how many people came, which page they landed on,
 * when, and how many of them came back - and it never shows the id itself.
 *
 * A "visit" is one arrival: the first page a visitor opens, and any page they
 * open after a gap of more than thirty minutes. That is why the landing-page
 * list is counted from arrivals rather than from every page view.
 */
import { db } from "../db.js";
import { getActivityDateKey } from "../activity/service.js";

export type AdminVisitors = {
  generatedAt: string;
  trackingSince: string | null;
  summary: {
    today: { visitors: number; visits: number };
    last7Days: { visitors: number; visits: number };
    last30Days: { visitors: number; visits: number };
    allTime: { visitors: number; visits: number };
    returning: number;
  };
  landingPages: Array<{ path: string; visits: number }>;
  topPages: Array<{ path: string; pages: number }>;
  daily: Array<{ date: string; visitors: number; visits: number }>;
  recent: Array<{ at: string; path: string }>;
  notes: string[];
};

const DAY = 24 * 60 * 60 * 1000;
const VISIT_GAP_MS = 30 * 60 * 1000;
const DAYS_SHOWN = 14;

function stamp(value: unknown): number | null {
  if (!value) return null;
  if (value instanceof Date) return value.getTime();
  if (typeof value === "object" && "epochMilliseconds" in (value as Record<string, unknown>)) {
    const ms = Number((value as { epochMilliseconds: number }).epochMilliseconds);
    return Number.isFinite(ms) ? ms : null;
  }
  const parsed = new Date(String(value));
  return Number.isNaN(parsed.getTime()) ? null : parsed.getTime();
}

type Hit = { visitorKey: string; path: string; at: number };

export async function adminVisitors(now = new Date()): Promise<AdminVisitors> {
  const rows = (await db.orm.public.PageVisit.all()) as Array<{ visitorKey: unknown; path: unknown; createdAt: unknown }>;

  const hits: Hit[] = [];
  for (const row of rows) {
    const at = stamp(row.createdAt);
    if (at === null) continue;
    hits.push({ visitorKey: String(row.visitorKey ?? ""), path: String(row.path ?? "/"), at });
  }
  hits.sort((a, b) => a.at - b.at);

  const nowMs = now.getTime();
  const todayKey = getActivityDateKey(now);
  const dayOf = (ms: number) => getActivityDateKey(new Date(ms));

  const within = (days: number) => hits.filter((hit) => hit.at >= nowMs - days * DAY);

  const uniqueVisitors = (list: Hit[]) => new Set(list.map((hit) => hit.visitorKey)).size;

  // An arrival is the first hit of a visitor, or one that follows a long gap.
  const seen = new Map<string, number>();
  const arrivals: Hit[] = [];
  for (const hit of hits) {
    const previous = seen.get(hit.visitorKey);
    if (previous === undefined || hit.at - previous > VISIT_GAP_MS) arrivals.push(hit);
    seen.set(hit.visitorKey, hit.at);
  }

  const last30 = within(30);
  const arrivals30 = arrivals.filter((hit) => hit.at >= nowMs - 30 * DAY);

  const countBy = (list: Hit[], key: (hit: Hit) => string) => {
    const counts = new Map<string, number>();
    for (const item of list) counts.set(key(item), (counts.get(key(item)) ?? 0) + 1);
    return [...counts.entries()]
      .map(([label, value]) => ({ label, value }))
      .sort((a, b) => b.value - a.value || a.label.localeCompare(b.label));
  };

  const landingPages = countBy(arrivals30, (hit) => hit.path)
    .slice(0, 10)
    .map((entry) => ({ path: entry.label, visits: entry.value }));

  const topPages = countBy(last30, (hit) => hit.path)
    .slice(0, 10)
    .map((entry) => ({ path: entry.label, pages: entry.value }));

  const daily: AdminVisitors["daily"] = [];
  for (let offset = DAYS_SHOWN - 1; offset >= 0; offset -= 1) {
    const dayMs = nowMs - offset * DAY;
    const date = dayOf(dayMs);
    const dayHits = hits.filter((hit) => dayOf(hit.at) === date);
    daily.push({
      date,
      visitors: uniqueVisitors(dayHits),
      visits: dayHits.filter((hit) => arrivals.includes(hit)).length,
    });
  }

  // Someone who arrived on two different days came back; that is the number
  // that tells the owner whether the site is being remembered.
  const daysPerVisitor = new Map<string, Set<string>>();
  for (const hit of arrivals) {
    const days = daysPerVisitor.get(hit.visitorKey) ?? new Set<string>();
    days.add(dayOf(hit.at));
    daysPerVisitor.set(hit.visitorKey, days);
  }
  const returning = [...daysPerVisitor.values()].filter((days) => days.size > 1).length;

  const today = hits.filter((hit) => dayOf(hit.at) === todayKey);

  return {
    generatedAt: now.toISOString(),
    trackingSince: hits.length ? new Date(hits[0].at).toISOString() : null,
    summary: {
      today: { visitors: uniqueVisitors(today), visits: today.filter((hit) => arrivals.includes(hit)).length },
      last7Days: { visitors: uniqueVisitors(within(7)), visits: arrivals.filter((hit) => hit.at >= nowMs - 7 * DAY).length },
      last30Days: { visitors: uniqueVisitors(last30), visits: arrivals30.length },
      allTime: { visitors: uniqueVisitors(hits), visits: arrivals.length },
      returning,
    },
    landingPages,
    topPages,
    daily,
    recent: hits
      .slice(-30)
      .reverse()
      .map((hit) => ({ at: new Date(hit.at).toISOString(), path: hit.path })),
    notes: [
      "Only signed-out visitors are counted; a student who is signed in is not visitor traffic.",
      "What is stored: a random id this site puts in its own cookie, the page path without the query string, and the time. No address, no browser string, nothing typed into a form.",
      "The same visitor opening the same page twice within thirty minutes is one visit. Rows older than 90 days are deleted.",
      "Search engines and link previews are ignored, so the number is people rather than bots.",
    ],
  };
}
