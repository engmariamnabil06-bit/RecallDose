/**
 * Practical exams: stations generated from the student's own material, marked
 * against that material, in the shape their faculty's practical takes.
 *
 * Nothing is stored: the station travels to the browser sealed (token.ts) and
 * comes back with the answer, so marking works on any instance and a station
 * cannot be read for its answer key before it is answered.
 *
 * The two rules the rest of the app keeps hold here too. A station is written
 * only from the material the student (or their teacher) uploaded, and an answer
 * is marked against the passage the station rests on; when the material does not
 * support something, the student is told that rather than given a confident
 * sentence nobody can check.
 */
import { Router, type Request } from "express";
import { db } from "../db.js";
import { getSessionUser } from "../auth/sessionUser.js";
import { consumeAiUse, refuse } from "../plans/entitlements.js";
import { studyAiEnabled } from "../ai/study-ai.js";
import { FACULTY_SHAPES, kindLabel, shapeFor } from "./faculties.js";
import { markStation } from "./grade.js";
import { writeStations, type StationFigure } from "./stations.js";
import { readStation, sealStation } from "./token.js";

const router = Router();
const WINDOW_MS = 60_000;
const windows = new Map<string, number[]>();

type Language = "ar" | "en";

const MIN_MATERIAL = 300;

function tokenFrom(req: Request): string | null {
  const cookie = req.headers.cookie?.split(";").find((part) => part.trim().startsWith("session="));
  if (!cookie) return null;
  try { return decodeURIComponent(cookie.trim().slice("session=".length)); } catch { return null; }
}

async function userFor(req: Request) {
  const token = tokenFrom(req);
  return token ? await getSessionUser(token) : null;
}

function languageOf(value: unknown): Language {
  return value === "ar" ? "ar" : "en";
}

function clean(value: unknown, max: number): string {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}

function rateAllowed(userId: string, limit = Number(process.env.AI_USER_RATE_LIMIT || 12)): boolean {
  const now = Date.now();
  const active = (windows.get(userId) ?? []).filter((stamp) => now - stamp < WINDOW_MS);
  if (active.length >= limit) { windows.set(userId, active); return false; }
  active.push(now);
  windows.set(userId, active);
  if (windows.size > 5000) {
    for (const [id, stamps] of windows) if (!stamps.some((stamp) => now - stamp < WINDOW_MS)) windows.delete(id);
  }
  return true;
}

/** The shapes a station can take, so the setup screen offers them without guessing. */
router.get("/faculties", async (req, res) => {
  const user = await userFor(req);
  if (!user) return res.status(401).json({ message: "Please sign in to sit a practical." });
  const profile = await db.orm.public.Profile.where({ userId: user.id }).first();
  const mine = shapeFor(profile?.faculty ?? "");
  return res.json({
    defaultFaculty: mine.key,
    profileFaculty: profile?.faculty ?? null,
    profileYear: profile?.year ?? null,
    faculties: FACULTY_SHAPES.map((shape) => ({
      key: shape.key,
      en: shape.en,
      ar: shape.ar,
      kinds: shape.kinds,
      cannotGrade: shape.cannotGrade,
    })),
  });
});

/** The student's own material, so a station is written from something they have. */
router.get("/materials", async (req, res) => {
  const user = await userFor(req);
  if (!user) return res.status(401).json({ message: "Please sign in to sit a practical." });
  const notes = (await db.orm.public.StudyNote.where({ userId: user.id }).all()) as {
    id: string; title: string; subject: string; content: string;
  }[];
  const materials = notes
    .map((note) => ({
      id: note.id,
      title: note.title || "Untitled",
      subject: note.subject || "",
      characters: (note.content || "").length,
    }))
    .filter((note) => note.characters >= MIN_MATERIAL)
    .sort((a, b) => b.characters - a.characters)
    .slice(0, 40);
  return res.json({ materials, minCharacters: MIN_MATERIAL });
});

/** Build the stations for one piece of material. */
router.post("/start", async (req, res) => {
  const user = await userFor(req);
  if (!user) return res.status(401).json({ message: "Please sign in to sit a practical." });
  if (refuse(res, await consumeAiUse(user.id))) return;
  if (!rateAllowed(user.id, 30)) {
    return res.status(429).json({ message: "Too many requests. Wait a minute and try again." });
  }

  const language = languageOf(req.body?.language);
  const ar = language === "ar";
  const count = Math.max(2, Math.min(6, Number(req.body?.count) || 4));
  const noteId = clean(req.body?.noteId, 120);
  const pasted = clean(req.body?.materialText, 14000);

  const profile = await db.orm.public.Profile.where({ userId: user.id }).first();
  const faculty = clean(req.body?.faculty, 60) || shapeFor(profile?.faculty ?? "").key;
  const shape = shapeFor(faculty);

  let material = pasted;
  let sourceNote = ar ? "النص اللي لصقته" : "The text you pasted";
  let subject = clean(req.body?.subject, 120);
  let figures: StationFigure[] = [];

  if (!material && noteId) {
    // Only the student's own material: the userId in the lookup is the gate.
    const note = await db.orm.public.StudyNote.where({ id: noteId, userId: user.id }).first() as
      { id?: string; title?: string; subject?: string; content?: string } | null;
    if (!note?.content) return res.status(404).json({ message: ar ? "الملزمة دي مش موجودة." : "That material is not in your account." });
    material = note.content;
    sourceNote = note.title || (ar ? "ملزمة من عندك" : "Your material");
    if (!subject && note.subject) subject = note.subject;
    try {
      const file = await db.orm.public.File.where({ storageKey: noteId }).first();
      if (file?.id) {
        const access = await db.orm.public.FileAccess.where({ fileId: file.id, userId: user.id }).first();
        if (!access) return res.status(404).json({ message: ar ? "الملزمة دي مش موجودة." : "That material is not in your account." });
        const rows = (await db.orm.public.Figure.where({ fileId: file.id, userId: user.id }).all()) as {
          id: string; page: number;
        }[];
        figures = rows.map((row) => ({ id: row.id, page: row.page })).slice(0, 40);
      }
    } catch {
      // Figures are a bonus: a station without one is still a station.
      figures = [];
    }
  }

  if (material.trim().length < MIN_MATERIAL) {
    return res.status(422).json({
      message: ar
        ? `المادة قصيرة (${material.trim().length} حرف) ومش كفاية لمحطات عملية. ارفع محاضرة أو الصق سكشن أطول.`
        : `That material is too short for practical stations (${material.trim().length} characters). Upload a lecture or paste a longer section.`,
      short: true,
    });
  }
  if (!studyAiEnabled()) {
    return res.status(503).json({
      message: ar
        ? "مفيش موديل شغال دلوقتي، فمش هنقدر نكتب محطات من مادتك. جرّب تاني بعد شوية."
        : "No study model is available right now, so the stations cannot be written from your material. Try again shortly.",
      retryable: true,
    });
  }

  try {
    const written = await writeStations({
      material,
      faculty,
      subject,
      topic: clean(req.body?.topic, 120),
      count,
      language,
      figures,
    });

    if (written.stations.length === 0) {
      // The honest answer: this material does not support a practical station.
      return res.status(422).json({
        message: ar
          ? "المادة دي مش فيها حاجة تتحوّل لمحطة عملية (مصطلحات، خطوات، أو أرقام تتسأل عليها). جرّب محاضرة تانية، أو الصق الجزء العملي منها."
          : "This material does not hold a practical station: no structure to name, no steps to order, no numbers to work with. Try another lecture, or paste the practical part of it.",
        notCovered: true,
        dropped: written.dropped,
      });
    }

    return res.json({
      language,
      engine: written.model,
      source: pasted && !noteId ? "paste" : "note",
      sourceNote,
      subject,
      faculty: { key: shape.key, en: shape.en, ar: shape.ar },
      limitNote: shape.cannotGrade,
      total: written.stations.length,
      dropped: written.dropped,
      figuresUsed: written.stations.filter((station) => station.figureId).length,
      stations: written.stations.map((station) => {
        const label = kindLabel(shape, station.kind);
        return {
          id: sealStation(station, user.id),
          kind: station.kind,
          kindLabel: label,
          title: station.title,
          prompt: station.prompt,
          checklistCount: station.checklist.length,
          figureUrl: station.figureId ? `/api/study-tools/figures/${station.figureId}/image` : null,
          figurePage: station.figurePage,
        };
      }),
    });
  } catch (error) {
    const reason = error instanceof Error ? error.message : "unknown error";
    console.error("practical stations generate failed", reason);
    if (reason === "AI_QUOTA_EXHAUSTED") {
      return res.status(429).json({
        message: ar
          ? "الحد المجاني للموديل خلص دلوقتي. جرّب تاني بعد شوية."
          : "The free allowance for the study model is used up right now. Try again shortly.",
        retryable: true,
      });
    }
    if (reason === "AI_NOT_CONFIGURED") {
      return res.status(503).json({ message: ar ? "موديل المذاكرة مش متظبط." : "The study model is not configured.", retryable: false });
    }
    return res.status(502).json({
      message: ar ? "كتابة المحطات فشلت. جرّب تاني." : "The stations could not be written. Try again.",
      retryable: true,
    });
  }
});

/** Mark one answer against the sealed station. */
router.post("/answer", async (req, res) => {
  const user = await userFor(req);
  if (!user) return res.status(401).json({ message: "Please sign in to sit a practical." });
  if (refuse(res, await consumeAiUse(user.id))) return;
  if (!rateAllowed(user.id)) {
    return res.status(429).json({ message: "Too many requests. Wait a minute and try again." });
  }

  const language = languageOf(req.body?.language);
  const ar = language === "ar";
  const stationId = clean(req.body?.stationId, 24000);
  const answer = clean(req.body?.answer, 4000);
  if (!stationId) return res.status(400).json({ message: ar ? "مفيش محطة." : "No station was given." });
  if (!answer) return res.status(400).json({ message: ar ? "اكتب أو قول إجابة الأول." : "Write or say an answer first." });

  const station = readStation(stationId, user.id);
  if (!station) {
    return res.status(404).json({
      message: ar ? "المحطة دي مش صالحة تاني. ابدأ الجلسة من جديد." : "That station is no longer valid. Start the set again.",
    });
  }

  const mark = await markStation(station, answer, language);
  const shape = shapeFor(station.faculty);
  return res.json({
    ...mark,
    kind: station.kind,
    kindLabel: kindLabel(shape, station.kind),
    figureUrl: station.figureId ? `/api/study-tools/figures/${station.figureId}/image` : null,
    figurePage: station.figurePage,
  });
});

/** The set's result, from the marks the browser already holds. */
router.post("/summary", async (req, res) => {
  const user = await userFor(req);
  if (!user) return res.status(401).json({ message: "Please sign in to sit a practical." });
  const language = languageOf(req.body?.language);
  const ar = language === "ar";
  const raw = Array.isArray(req.body?.results) ? req.body.results.slice(0, 12) : [];
  const results = raw.flatMap((item: unknown) => {
    if (!item || typeof item !== "object") return [];
    const record = item as Record<string, unknown>;
    const score = Math.max(0, Math.min(10, Math.round(Number(record.score) || 0)));
    const checklist = Array.isArray(record.checklist)
      ? record.checklist.flatMap((entry: unknown) => {
        if (!entry || typeof entry !== "object") return [];
        const row = entry as Record<string, unknown>;
        const step = typeof row.step === "string" ? row.step.slice(0, 300) : "";
        return step ? [{ step, hit: row.hit === true }] : [];
      })
      : [];
    return [{
      score,
      kind: typeof record.kind === "string" ? record.kind.slice(0, 40) : "",
      title: typeof record.title === "string" ? record.title.slice(0, 200) : "",
      checklist,
    }];
  });
  if (results.length === 0) return res.status(400).json({ message: ar ? "مفيش محطات متصححة." : "No marked stations." });

  const total = results.reduce((sum: number, item: { score: number }) => sum + item.score, 0);
  const outOf = results.length * 10;
  const percent = Math.round((total / outOf) * 100);
  const band = percent >= 85 ? "excellent" : percent >= 70 ? "good" : percent >= 50 ? "borderline" : "needs-work";
  const bandLine = {
    excellent: ar ? "مستوى ممتاز. المحطات عدّت بثقة." : "Excellent. You went through the stations with confidence.",
    good: ar ? "مستوى كويس، وناقص تفاصيل في محطات." : "Good, with detail missing at a station or two.",
    borderline: ar ? "على الحد. الترتيب والمصطلح محتاجين مراجعة." : "Borderline. The order and the terms need another pass.",
    "needs-work": ar ? "محتاج مراجعة للجزء العملي." : "The practical needs another pass.",
  }[band];

  const missed: string[] = Array.from(new Set<string>(
    results.flatMap((item: { checklist: { step: string; hit: boolean }[] }) =>
      item.checklist.filter((entry) => !entry.hit).map((entry) => entry.step)),
  )).slice(0, 8);

  const strengths = results
    .filter((item: { score: number }) => item.score >= 7)
    .map((item: { title: string }) => item.title)
    .filter(Boolean)
    .slice(0, 6);

  const plan = missed.slice(0, 4).map((step: string) => ar
    ? `اتدرّب على: ${step}`
    : `Practise: ${step}`);

  return res.json({
    total,
    outOf,
    percent,
    band,
    bandLine,
    stations: results.length,
    strengths: strengths.length
      ? strengths.map((title: string) => ar ? `${title}: عدّت.` : `${title}: passed.`)
      : [ar ? "كمّلت المحطات كلها." : "You worked through every station."],
    missed,
    plan: plan.length ? plan : [ar ? "مفيش خطوة ناقصة في الجلسة دي." : "No checklist step was missed in this set."],
  });
});

export default router;
