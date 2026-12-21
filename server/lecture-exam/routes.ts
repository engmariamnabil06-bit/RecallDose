/**
 * Private exams built from a student's own uploaded lectures.
 *
 * The questions live in these tables and nowhere else: they are never written
 * to the shared question bank, and no admin screen reads them. A set is reused
 * for the same lecture so a retake is comparable; asking for fresh questions
 * spends one more AI request and replaces the set.
 */
import { Router } from "express";
import { Temporal } from "@js-temporal/polyfill";
import { db } from "../db.js";
import { getSessionUser } from "../auth/sessionUser.js";
import { refuse, consumeAiUse } from "../plans/entitlements.js";
import { expectedChoiceQuestions } from "../study-tools/lecture.js";

const router = Router();

function tokenFrom(req: import("express").Request): string | null {
  const cookie = req.headers.cookie?.split(";").find((part) => part.trim().startsWith("session="));
  if (!cookie) return null;
  try { return decodeURIComponent(cookie.trim().slice("session=".length)); } catch { return null; }
}

async function userFor(req: import("express").Request) {
  const token = tokenFrom(req);
  return token ? await getSessionUser(token) : null;
}

async function lectureFor(userId: string, fileId: string) {
  const access = await db.orm.public.FileAccess.where({ fileId, userId }).first();
  if (!access) return null;
  const file = await db.orm.public.File.where({ id: fileId }).first();
  if (!file) return null;
  const note = await db.orm.public.StudyNote.where({ id: file.storageKey, userId }).first();
  const material = (note?.content ?? "").trim();
  return { file, material };
}

/** The questions as a student sees them: no answer key in the payload. */
async function setPayload(setId: string, attemptId?: string) {
  const set = await db.orm.public.LectureExamSet.where({ id: setId }).first();
  if (!set) return null;
  const questions = await db.orm.public.LectureExamQuestion.where({ setId }).all();
  const ordered = questions.slice().sort((a: any, b: any) => a.position - b.position);
  const answered = attemptId
    ? await db.orm.public.LectureExamAnswer.where({ attemptId }).all()
    : [];
  const picked = new Map(answered.map((row: any) => [row.questionId, row]));
  return {
    id: set.id,
    lectureName: set.lectureName,
    fileId: set.fileId,
    createdAt: set.createdAt,
    questions: ordered.map((row: any) => {
      const mine = picked.get(row.id);
      return {
        id: row.id,
        stem: row.stem,
        options: row.options as string[],
        selectedIndex: mine?.selectedIndex ?? null,
        answered: Boolean(mine),
      };
    }),
    answeredCount: answered.filter((row: any) => row.selectedIndex !== null && row.selectedIndex !== undefined).length,
  };
}

/** Build the set for one lecture, or return the one that already exists. */
router.post("/:fileId/generate", async (req, res) => {
  const user = await userFor(req);
  if (!user) return res.status(401).json({ message: "Please sign in to build a lecture exam." });
  const lecture = await lectureFor(user.id, req.params.fileId);
  if (!lecture) return res.status(404).json({ message: "That lecture is not in your material." });
  if (lecture.material.length < 200) {
    return res.status(400).json({ code: "SHORT_TEXT", message: "There is not enough readable text in this lecture to build an exam from." });
  }
  const fresh = req.body?.fresh === true;
  const count = Math.min(12, Math.max(4, Number(req.body?.count ?? 8)));

  try {
    const existing = await db.orm.public.LectureExamSet.where({ userId: user.id, fileId: lecture.file.id }).first();
    if (existing && !fresh) {
      const questions = await db.orm.public.LectureExamQuestion.where({ setId: existing.id }).all();
      if (questions.length >= 4) {
        return res.json({ ...(await setPayload(existing.id)), reused: true });
      }
    }

    if (refuse(res, await consumeAiUse(user.id))) return;
    // The student's own faculty and year constrain the questions, rather than being
    // a hint to the model.
    const profile = await db.orm.public.Profile.where({ userId: user.id }).first();
    const generated = await expectedChoiceQuestions(lecture.material, count, { faculty: profile?.faculty ?? "", year: profile?.year ?? "" });
    if (generated.questions.length < 4) {
      return res.status(422).json({
        message: "This lecture did not give enough grounded questions to build an exam. Upload a fuller lecture, or try again.",
        droppedQuestions: generated.droppedQuestions,
      });
    }

    // Replace any previous set for this lecture, and its questions with it.
    if (existing) {
      await db.orm.public.LectureExamSet.where({ id: existing.id }).delete();
    }
    const set = await db.orm.public.LectureExamSet.create({
      userId: user.id,
      fileId: lecture.file.id,
      lectureName: lecture.file.originalName,
      createdAt: Temporal.Now.instant(),
      updatedAt: Temporal.Now.instant(),
    });
    for (const [index, question] of generated.questions.entries()) {
      await db.orm.public.LectureExamQuestion.create({
        setId: set.id,
        position: index + 1,
        stem: question.stem,
        options: question.options,
        correctIndex: question.correctIndex,
        why: question.why || null,
        quote: question.quote || null,
      });
    }
    return res.status(201).json({
      ...(await setPayload(set.id)),
      reused: false,
      droppedQuestions: generated.droppedQuestions,
      model: generated.model,
    });
  } catch (error) {
    const reason = error instanceof Error ? error.message : "unknown error";
    console.error("lecture exam generate failed", reason);
    if (reason === "AI_QUOTA_EXHAUSTED") {
      return res.status(429).json({
        message: "The question writer has used up the free allowance for today, so it cannot build a new exam right now. Your lecture is saved and untouched. The allowance comes back at 10:00 in the morning, Cairo time.",
        retryable: true,
        quotaExhausted: true,
      });
    }
    if (reason === "AI_NOT_CONFIGURED") {
      return res.status(503).json({ message: "Building an exam from a lecture is not switched on for this site yet. Your lecture is saved and untouched.", retryable: false });
    }
    return res.status(502).json({ message: "The question writer did not answer in time, so the exam was not built. Your lecture is saved and untouched; try again in a minute.", retryable: true });
  }
});

/** Every lecture exam this student has built, newest first. */
router.get("/", async (req, res) => {
  const user = await userFor(req);
  if (!user) return res.status(401).json({ message: "Please sign in." });
  try {
    const sets = await db.orm.public.LectureExamSet.where({ userId: user.id }).all();
    const rows = [];
    for (const set of sets) {
      const questions = await db.orm.public.LectureExamQuestion.where({ setId: set.id }).all();
      const attempts = await db.orm.public.LectureExamAttempt.where({ setId: set.id, userId: user.id }).all();
      const finished = attempts.filter((row: any) => row.status === "FINISHED");
      const best = finished.length ? Math.max(...finished.map((row: any) => (row.total ? Math.round((row.correct / row.total) * 100) : 0))) : null;
      rows.push({
        id: set.id,
        lectureName: set.lectureName,
        fileId: set.fileId,
        questionCount: questions.length,
        attempts: finished.length,
        bestPercent: best,
        createdAt: set.createdAt,
      });
    }
    rows.sort((a: any, b: any) => new Date(String(b.createdAt)).getTime() - new Date(String(a.createdAt)).getTime());
    return res.json({ sets: rows });
  } catch (error) {
    console.error("lecture exam list failed", error instanceof Error ? error.message : "unknown error");
    return res.status(500).json({ message: "Could not load your lecture exams." });
  }
});

/** Start a sitting. */
router.post("/:setId/start", async (req, res) => {
  const user = await userFor(req);
  if (!user) return res.status(401).json({ message: "Please sign in to sit this exam." });
  try {
    const set = await db.orm.public.LectureExamSet.where({ id: req.params.setId, userId: user.id }).first();
    if (!set) return res.status(404).json({ message: "That lecture exam is not in your account." });
    const questions = await db.orm.public.LectureExamQuestion.where({ setId: set.id }).all();
    if (questions.length < 4) return res.status(409).json({ message: "This exam has no questions yet. Build it again from the lecture." });
    const attempt = await db.orm.public.LectureExamAttempt.create({
      setId: set.id, userId: user.id, status: "IN_PROGRESS",
      total: questions.length, correct: 0, startedAt: Temporal.Now.instant(),
    });
    for (const question of questions) {
      await db.orm.public.LectureExamAnswer.create({ attemptId: attempt.id, questionId: question.id, selectedIndex: null, isCorrect: null });
    }
    return res.status(201).json({
      attemptId: attempt.id,
      total: questions.length,
      ...(await setPayload(set.id, attempt.id)),
    });
  } catch (error) {
    console.error("lecture exam start failed", error instanceof Error ? error.message : "unknown error");
    return res.status(500).json({ message: "Could not start this exam." });
  }
});

/** Save one answer as the student picks it. */
router.post("/attempts/:attemptId/answer", async (req, res) => {
  const user = await userFor(req);
  if (!user) return res.status(401).json({ message: "Please sign in." });
  const questionId = typeof req.body?.questionId === "string" ? req.body.questionId : "";
  const selectedIndex = Number(req.body?.selectedIndex);
  if (!questionId || !Number.isInteger(selectedIndex) || selectedIndex < 0 || selectedIndex > 3) {
    return res.status(400).json({ message: "Pick one of the four answers." });
  }
  try {
    const attempt = await db.orm.public.LectureExamAttempt.where({ id: req.params.attemptId, userId: user.id }).first();
    if (!attempt) return res.status(404).json({ message: "That exam sitting is not in your account." });
    if (attempt.status !== "IN_PROGRESS") return res.status(409).json({ message: "This sitting is already finished." });
    const question = await db.orm.public.LectureExamQuestion.where({ id: questionId, setId: attempt.setId }).first();
    if (!question) return res.status(400).json({ message: "That question is not part of this exam." });
    const row = await db.orm.public.LectureExamAnswer.where({ attemptId: attempt.id, questionId }).first();
    if (!row) return res.status(400).json({ message: "That question is not part of this sitting." });
    await db.orm.public.LectureExamAnswer.where({ id: row.id }).update({
      selectedIndex, isCorrect: selectedIndex === question.correctIndex, answeredAt: Temporal.Now.instant(),
    });
    return res.json({ saved: true });
  } catch (error) {
    console.error("lecture exam answer failed", error instanceof Error ? error.message : "unknown error");
    return res.status(500).json({ message: "Could not save that answer." });
  }
});

/** Finish the sitting and hand back the marked paper. */
router.post("/attempts/:attemptId/finish", async (req, res) => {
  const user = await userFor(req);
  if (!user) return res.status(401).json({ message: "Please sign in." });
  try {
    const attempt = await db.orm.public.LectureExamAttempt.where({ id: req.params.attemptId, userId: user.id }).first();
    if (!attempt) return res.status(404).json({ message: "That exam sitting is not in your account." });
    const answers = await db.orm.public.LectureExamAnswer.where({ attemptId: attempt.id }).all();
    const questions = await db.orm.public.LectureExamQuestion.where({ setId: attempt.setId }).all();
    const byId = new Map(questions.map((row: any) => [row.id, row]));
    let correct = 0;
    const breakdown = [];
    for (const answer of answers.slice().sort((a: any, b: any) => ((byId.get(a.questionId) as any)?.position ?? 0) - ((byId.get(b.questionId) as any)?.position ?? 0))) {
      const question: any = byId.get(answer.questionId);
      if (!question) continue;
      const isCorrect = answer.selectedIndex === question.correctIndex;
      if (isCorrect) correct += 1;
      breakdown.push({
        questionId: question.id,
        position: question.position,
        stem: question.stem,
        options: question.options,
        selectedIndex: answer.selectedIndex,
        correctIndex: question.correctIndex,
        isCorrect,
        why: question.why,
        quote: question.quote,
      });
    }
    const total = questions.length;
    const percent = total ? Math.round((correct / total) * 100) : 0;
    if (attempt.status !== "FINISHED") {
      await db.orm.public.LectureExamAttempt.where({ id: attempt.id }).update({
        status: "FINISHED", correct, total, finishedAt: Temporal.Now.instant(),
      });
    }
    return res.json({ attemptId: attempt.id, total, correct, percent, breakdown });
  } catch (error) {
    console.error("lecture exam finish failed", error instanceof Error ? error.message : "unknown error");
    return res.status(500).json({ message: "Could not finish this exam." });
  }
});

/** One sitting, to resume it or read the marked paper again. */
router.get("/attempts/:attemptId", async (req, res) => {
  const user = await userFor(req);
  if (!user) return res.status(401).json({ message: "Please sign in." });
  try {
    const attempt = await db.orm.public.LectureExamAttempt.where({ id: req.params.attemptId, userId: user.id }).first();
    if (!attempt) return res.status(404).json({ message: "That exam sitting is not in your account." });
    return res.json({
      attemptId: attempt.id,
      status: attempt.status,
      total: attempt.total,
      correct: attempt.correct,
      ...(await setPayload(attempt.setId, attempt.id)),
    });
  } catch (error) {
    console.error("lecture exam read failed", error instanceof Error ? error.message : "unknown error");
    return res.status(500).json({ message: "Could not load that sitting." });
  }
});

export default router;
