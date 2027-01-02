/**
 * «نمّي مهاراتك»: the practical skills a lecture does not teach.
 *
 * The section is a home for do-it-yourself skills, and reading a drug and a
 * prescription is the first one. Each skill is a route of its own under
 * /api/skills, so the next one (an ECG strip, a lab report) is a new file and a
 * new card on the hub rather than a redesign.
 *
 * Everything a student sees about a drug comes from the material they uploaded,
 * and the lesson is cached against that material so a second visit costs no
 * model call.
 */
import { Router, type Request } from "express";
import { db } from "../db.js";
import M from "../messages.js";
import { getSessionUser } from "../auth/sessionUser.js";
import { consumeAiUse, refuse } from "../plans/entitlements.js";
import {
  ecgLessonCacheVersion,
  ECG_REFERENCE_STRIP,
  ECG_SOURCES,
  ECG_STEPS,
  ECG_PATTERNS,
  ECG_STRIPS,
  generateEcgLesson,
  gradeStrip,
  publicStrip,
  readEcgLesson,
  stripById,
} from "../ai/ecg-skill.js";
import {
  generateLabLesson,
  gradeReport,
  labLessonCacheVersion,
  LAB_REPORTS,
  LAB_SOURCES,
  LAB_TESTS,
  publicReport,
  readLabLesson,
  REPORT_PARTS,
  reportById,
} from "../ai/lab-skill.js";
import {
  coverageGrade,
  generatePrescriptionLesson,
  gradeReading,
  lessonCacheVersion,
  notationFor,
  readLesson,
  type SkillLanguage,
} from "../ai/prescription-skill.js";

const router = Router();

const WINDOW_MS = 60_000;
const MAX_REQUESTS_PER_WINDOW = Number(process.env.AI_STUDY_RATE_LIMIT || 12);
const windows = new Map<string, number[]>();

function tokenFrom(req: Request): string | null {
  const cookie = req.headers.cookie?.split(";").find((part) => part.trim().startsWith("session="));
  if (!cookie) return null;
  try { return decodeURIComponent(cookie.trim().slice("session=".length)); } catch { return null; }
}

async function userFor(req: Request) {
  const token = tokenFrom(req);
  return token ? getSessionUser(token) : null;
}

function rateAllowed(userId: string): boolean {
  const now = Date.now();
  const active = (windows.get(userId) ?? []).filter((stamp) => now - stamp < WINDOW_MS);
  if (active.length >= MAX_REQUESTS_PER_WINDOW) { windows.set(userId, active); return false; }
  active.push(now);
  windows.set(userId, active);
  if (windows.size > 5000) {
    for (const [id, stamps] of windows) if (!stamps.some((stamp) => now - stamp < WINDOW_MS)) windows.delete(id);
  }
  return true;
}

function languageOf(value: unknown): SkillLanguage {
  return value === "ar" ? "ar" : "en";
}

/**
 * The student's own material, from an uploaded lecture or from something they
 * pasted. A file id alone is not enough: access is a FileAccess row.
 */
async function materialFor(userId: string, fileId: string, pasted: string) {
  if (fileId) {
    const access = await db.orm.public.FileAccess.where({ fileId, userId }).first();
    if (!access) return null;
    const file = await db.orm.public.File.where({ id: fileId }).first();
    if (!file) return null;
    const note = await db.orm.public.StudyNote.where({ id: file.storageKey, userId }).first();
    const content = String((note as { content?: string } | null)?.content ?? "").trim();
    return { material: content, title: String(file.originalName ?? "") };
  }
  const text = String(pasted ?? "").trim();
  return text ? { material: text, title: "" } : null;
}

/** One lesson per material, language and prompt version, kept in the database. */
async function cacheKeyFor(userId: string, material: string, language: SkillLanguage, prefix = "rx") {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(material.replace(/\s+/g, " ").trim().toLowerCase()));
  const hex = [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
  return `${prefix}:${userId}:${language}:${prefix === "rx" ? lessonCacheVersion() : prefix === "ecg" ? ecgLessonCacheVersion() : labLessonCacheVersion()}:${hex}`;
}

router.get("/prescription/status", (_req, res) => {
  res.json({ enabled: Boolean(process.env.GEMINI_API_KEY?.trim() || process.env.GROQ_API_KEY?.trim()) });
});

/**
 * Build the lesson. One model call for the whole lesson, then every quote is
 * checked against the material before anything is shown.
 */
router.post("/prescription/lesson", async (req, res) => {
  const user = await userFor(req);
  if (!user) return res.status(401).json({ ...M.api_please_sign_in });
  if (!rateAllowed(user.id)) return res.status(429).json({ ...M.ai_you_ve_reached_the_short });

  const language = languageOf(req.body?.language);
  const fileId = String(req.body?.fileId ?? "").trim();
  const pasted = String(req.body?.text ?? "").slice(0, 20_000);

  const source = await materialFor(user.id, fileId, pasted);
  if (!source) return res.status(404).json({ ...M.api_that_lecture_is_not_in });
  if (source.material.length < 200) return res.status(400).json({ code: "skills.there_is_not_enough", message: "There is not enough readable text in this material to build the lesson." });

  const cacheKey = await cacheKeyFor(user.id, source.material, language);
  const stored = await db.orm.public.GeneratedSet.where({ cacheKey }).first().catch(() => null);
  if (stored?.payload && stored.userId === user.id) {
    try {
      const payload = JSON.parse(String(stored.payload));
      return res.json({ ...payload, notation: notationFor(source.material), sourceTitle: source.title, cached: true });
    } catch { /* a corrupt row is regenerated below */ }
  }

  if (refuse(res, await consumeAiUse(user.id))) return;

  try {
    const { raw, model } = await generatePrescriptionLesson(source.material, language);
    const lesson = readLesson(raw, source.material, language);
    const payload = { ...lesson, model };
    try {
      await db.orm.public.GeneratedSet.create({
        cacheKey,
        userId: user.id,
        kind: "prescription-lesson",
        payload: JSON.stringify(payload),
        model,
      });
    } catch (error) {
      console.error("store prescription lesson failed", error instanceof Error ? error.message : "unknown");
    }
    return res.status(201).json({
      ...payload,
      notation: notationFor(source.material),
      sourceTitle: source.title,
      cached: false,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    console.error("prescription lesson", message.slice(0, 200));
    if (message === "AI_QUOTA_EXHAUSTED") return res.status(503).json({ ...M.ai_the_free_ai_allowance_is, retryable: true });
    // No model is not a dead end: the lesson's own line can be built from the
    // material, so the page still does what it promises instead of stopping at
    // the abbreviation reference.
    if (message === "AI_NOT_CONFIGURED") {
      const built = readLesson(null, source.material, language);
      if (built.line) {
        return res.status(201).json({
          ...built,
          model: "built",
          notation: notationFor(source.material),
          sourceTitle: source.title,
          cached: false,
        });
      }
      return res.status(503).json({ ...M.ai_the_ai_tutor_is_not });
    }
    return res.status(502).json({ ...M.skills_the_lesson_did_not_come, retryable: true });
  }
});

/**
 * Mark one reading. The material is reloaded here rather than trusted from the
 * client, and a model that is out of quota falls back to the coverage marker,
 * so a student's answer is always marked.
 */
router.post("/prescription/grade", async (req, res) => {
  const user = await userFor(req);
  if (!user) return res.status(401).json({ ...M.api_please_sign_in });
  if (!rateAllowed(user.id)) return res.status(429).json({ ...M.ai_you_ve_reached_the_short });

  const language = languageOf(req.body?.language);
  const answer = String(req.body?.answer ?? "").trim().slice(0, 2000);
  const line = String(req.body?.line ?? "").trim().slice(0, 400);
  const components = (Array.isArray(req.body?.components) ? req.body.components : [])
    .map((component: { label?: unknown; expected?: unknown }) => ({
      label: String(component?.label ?? "").trim().slice(0, 120),
      expected: String(component?.expected ?? "").trim().slice(0, 400),
    }))
    .filter((component: { label: string; expected: string }) => component.label && component.expected)
    .slice(0, 8);

  if (answer.length < 3) return res.status(400).json({ ...M.skills_write_your_reading_first });
  if (!line || components.length === 0) return res.status(400).json({ ...M.skills_that_line_is_not });

  const source = await materialFor(user.id, String(req.body?.fileId ?? "").trim(), String(req.body?.text ?? "").slice(0, 20_000));
  if (!source) return res.status(404).json({ ...M.api_that_lecture_is_not_in });

  if (refuse(res, await consumeAiUse(user.id))) return;

  try {
    const graded = await gradeReading({ material: source.material, line, components, answer, language });
    return res.json(graded);
  } catch (error) {
    // The deterministic marker is not a degraded product here: it is the same
    // score without the sentence, so the student still sees what they missed.
    console.warn("prescription grade fell back to coverage", error instanceof Error ? error.message : "unknown");
    return res.json(coverageGrade({ components, answer, language }));
  }
});

/* ------------------------------------------------------------------- ECG */

router.get("/ecg/status", (_req, res) => {
  res.json({ enabled: Boolean(process.env.GEMINI_API_KEY?.trim() || process.env.GROQ_API_KEY?.trim()) });
});

/**
 * The fixed part of the skill: the reading order, the patterns, and the strips.
 * None of it depends on the student's material, so it is served as it is - and
 * the strips arrive without their answers, which stay on the server until the
 * student has written their own reading.
 */
router.get("/ecg/guide", (_req, res) => {
  res.json({
    steps: ECG_STEPS,
    patterns: ECG_PATTERNS,
    sources: ECG_SOURCES,
    reference: ECG_REFERENCE_STRIP,
    strips: ECG_STRIPS.map(publicStrip),
  });
});

/** Build the lesson from the student's own material, and cache it there. */
router.post("/ecg/lesson", async (req, res) => {
  const user = await userFor(req);
  if (!user) return res.status(401).json({ ...M.api_please_sign_in });
  if (!rateAllowed(user.id)) return res.status(429).json({ ...M.ai_you_ve_reached_the_short });

  const language = languageOf(req.body?.language);
  const fileId = String(req.body?.fileId ?? "").trim();
  const pasted = String(req.body?.text ?? "").slice(0, 20_000);

  const source = await materialFor(user.id, fileId, pasted);
  if (!source) return res.status(404).json({ ...M.api_that_lecture_is_not_in });
  if (source.material.length < 200) return res.status(400).json({ code: "skills.there_is_not_enough", message: "There is not enough readable text in this material to build the lesson." });

  const cacheKey = await cacheKeyFor(user.id, source.material, language, "ecg");
  const stored = await db.orm.public.GeneratedSet.where({ cacheKey }).first().catch(() => null);
  if (stored?.payload && stored.userId === user.id) {
    try {
      const payload = JSON.parse(String(stored.payload));
      return res.json({ ...payload, sourceTitle: source.title, cached: true });
    } catch { /* a corrupt row is regenerated below */ }
  }

  if (refuse(res, await consumeAiUse(user.id))) return;

  try {
    const { raw, model } = await generateEcgLesson(source.material, language);
    const lesson = readEcgLesson(raw, source.material, language);
    const payload = { ...lesson, model };
    try {
      await db.orm.public.GeneratedSet.create({ cacheKey, userId: user.id, kind: "ecg-lesson", payload: JSON.stringify(payload), model });
    } catch (error) {
      console.error("store ecg lesson failed", error instanceof Error ? error.message : "unknown");
    }
    return res.status(201).json({ ...payload, sourceTitle: source.title, cached: false });
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    console.error("ecg lesson", message.slice(0, 200));
    if (message === "AI_QUOTA_EXHAUSTED") return res.status(503).json({ ...M.ai_the_free_ai_allowance_is, retryable: true });
    if (message === "AI_NOT_CONFIGURED") return res.status(503).json({ ...M.ai_the_ai_tutor_is_not });
    return res.status(502).json({ ...M.skills_the_lesson_did_not_come, retryable: true });
  }
});

/**
 * Mark one strip. The answer is the finding the image's own source records, so
 * this needs no model: it cannot drift, and it costs the student nothing.
 */
router.post("/ecg/grade", async (req, res) => {
  const user = await userFor(req);
  if (!user) return res.status(401).json({ ...M.api_please_sign_in });

  const strip = stripById(String(req.body?.stripId ?? "").trim());
  if (!strip) return res.status(404).json({ code: "skills.that_strip_is_not", message: "That strip is not in the bank." });

  const answers = (req.body?.answers ?? {}) as Record<string, unknown>;
  const cleaned: Record<string, string> = {};
  for (const [key, value] of Object.entries(answers)) cleaned[String(key)] = String(value ?? "").slice(0, 400);

  const answered = Object.values(cleaned).filter((value) => value.trim().length > 0).length;
  if (answered === 0) return res.status(400).json({ code: "skills.write_your_reading_first", message: "Write your reading first." });

  return res.json(gradeStrip(strip, cleaned, languageOf(req.body?.language)));
});

/* ------------------------------------------------------------------ labs */

router.get("/labs/guide", (_req, res) => {
  res.json({
    parts: REPORT_PARTS,
    tests: LAB_TESTS,
    sources: LAB_SOURCES,
    reports: LAB_REPORTS.map(publicReport),
  });
});

router.post("/labs/lesson", async (req, res) => {
  const user = await userFor(req);
  if (!user) return res.status(401).json({ ...M.api_please_sign_in });
  if (!rateAllowed(user.id)) return res.status(429).json({ ...M.ai_you_ve_reached_the_short });

  const language = languageOf(req.body?.language);
  const fileId = String(req.body?.fileId ?? "").trim();
  const pasted = String(req.body?.text ?? "").slice(0, 20_000);

  const source = await materialFor(user.id, fileId, pasted);
  if (!source) return res.status(404).json({ ...M.api_that_lecture_is_not_in });
  if (source.material.length < 200) return res.status(400).json({ code: "skills.there_is_not_enough", message: "There is not enough readable text in this material to build the lesson." });

  const cacheKey = await cacheKeyFor(user.id, source.material, language, "lab");
  const stored = await db.orm.public.GeneratedSet.where({ cacheKey }).first().catch(() => null);
  if (stored?.payload && stored.userId === user.id) {
    try {
      const payload = JSON.parse(String(stored.payload));
      return res.json({ ...payload, sourceTitle: source.title, cached: true });
    } catch { /* regenerate */ }
  }

  if (refuse(res, await consumeAiUse(user.id))) return;

  try {
    const { raw, model } = await generateLabLesson(source.material, language);
    const lesson = readLabLesson(raw, source.material, language);
    const payload = { ...lesson, model };
    try {
      await db.orm.public.GeneratedSet.create({ cacheKey, userId: user.id, kind: "lab-lesson", payload: JSON.stringify(payload), model });
    } catch (error) {
      console.error("store lab lesson failed", error instanceof Error ? error.message : "unknown");
    }
    return res.status(201).json({ ...payload, sourceTitle: source.title, cached: false });
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    console.error("lab lesson", message.slice(0, 200));
    if (message === "AI_QUOTA_EXHAUSTED") return res.status(503).json({ ...M.ai_the_free_ai_allowance_is, retryable: true });
    if (message === "AI_NOT_CONFIGURED") return res.status(503).json({ ...M.ai_the_ai_tutor_is_not });
    return res.status(502).json({ ...M.skills_the_lesson_did_not_come, retryable: true });
  }
});

router.post("/labs/grade", async (req, res) => {
  const user = await userFor(req);
  if (!user) return res.status(401).json({ ...M.api_please_sign_in });

  const report = reportById(String(req.body?.reportId ?? "").trim());
  if (!report) return res.status(404).json({ code: "skills.that_report_is_not", message: "That report is not in the bank." });

  const answers = (req.body?.answers ?? {}) as Record<string, unknown>;
  const cleaned: Record<string, string> = {};
  for (const [key, value] of Object.entries(answers)) cleaned[String(key)] = String(value ?? "").slice(0, 600);

  const answered = Object.values(cleaned).filter((value) => value.trim().length > 0).length;
  if (answered === 0) return res.status(400).json({ code: "skills.write_your_reading_first", message: "Write your reading first." });

  return res.json(gradeReport(report, cleaned, languageOf(req.body?.language)));
});

export default router;
