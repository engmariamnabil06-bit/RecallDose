/**
 * Private exams built from a student's own uploaded lectures.
 *
 * The questions live in these tables and nowhere else: they are never written
 * to the shared question bank, and no admin screen reads them. A set is reused
 * for the same lecture so a retake is comparable; asking for fresh questions
 * spends one more AI request and replaces the set.
 */
import { Router } from "express";
import M from "../messages.js";
import { Temporal } from "@js-temporal/polyfill";
import { db } from "../db.js";
import { getSessionUser } from "../auth/sessionUser.js";
import { refuse, consumeAiUse } from "../plans/entitlements.js";
import { expectedChoiceQuestions } from "../study-tools/lecture.js";
import { updateProgress } from "../progress/service.js";
import { recordStudyActivity } from "../activity/service.js";
import { detectWeakSpots } from "../weakspots/service.js";
import { LECTURE_SUBJECT } from "./mistakes.js";
import { PROFILE_COLUMNS } from "../db-columns.js";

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
        // A row exists for every question the moment the attempt starts, so the
        // row alone says nothing: answered means a choice was actually saved.
        answered: mine ? mine.selectedIndex !== null && mine.selectedIndex !== undefined : false,
      };
    }),
    answeredCount: answered.filter((row: any) => row.selectedIndex !== null && row.selectedIndex !== undefined).length,
  };
}

/** The subject the lecture was filed under, or the one uploads are stored with. */
async function lectureSubject(userId: string, fileId: string): Promise<string> {
  if (!fileId) return LECTURE_SUBJECT;
  const file = await db.orm.public.File.where({ id: fileId }).first();
  const note = file?.storageKey
    ? await db.orm.public.StudyNote.where({ id: file.storageKey, userId }).first()
    : null;
  const subject = String(note?.subject ?? "").trim();
  return subject || LECTURE_SUBJECT;
}

/**
 * A lecture exam is a sitting like any other, so its answers feed the same
 * Progress rows, the same daily activity and the same weak spots as a recall
 * session. Until this ran, a student who only sat lecture exams had a Progress
 * page reading zero answers, a streak of nothing and no weak spots: the
 * platform telling them they had done nothing just after they finished a paper.
 *
 * Only questions a choice was saved for are counted. A row exists for every
 * question from the start of a sitting, so an untouched one is unanswered, not
 * wrong, and must not enter the accuracy.
 */
async function recordSittingInProgress(
  userId: string,
  setId: string,
  marked: Array<{ selectedIndex: number | null; isCorrect: boolean }>
) {
  const answered = marked.filter((row) => row.selectedIndex !== null && row.selectedIndex !== undefined);
  if (!answered.length) return;
  const set = await db.orm.public.LectureExamSet.where({ id: setId }).first();
  // The lecture's own note carries the subject it was filed under; the lecture's
  // name is the topic, so the Progress page reads "Uploaded material / CVS
  // lecture" instead of a row nobody can place.
  const subject = await lectureSubject(userId, String(set?.fileId ?? ""));
  const topic = String(set?.lectureName ?? "").slice(0, 200) || null;
  for (const row of answered) {
    await updateProgress({ userId, subject, topic, isCorrect: row.isCorrect === true });
  }
  await recordStudyActivity({ userId, sessionCompleted: true });
  await detectWeakSpots({ userId });
}

/** Build the set for one lecture, or return the one that already exists. */
router.post("/:fileId/generate", async (req, res) => {
  const user = await userFor(req);
  if (!user) return res.status(401).json({ ...M.lecture_please_sign_in_to_build });
  const lecture = await lectureFor(user.id, req.params.fileId);
  if (!lecture) return res.status(404).json({ ...M.api_that_lecture_is_not_in });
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
    const profile = await db.orm.public.Profile.select(...PROFILE_COLUMNS).where({ userId: user.id }).first();
    const generated = await expectedChoiceQuestions(lecture.material, count, { faculty: profile?.faculty ?? "", year: profile?.year ?? "" });
    if (generated.questions.length < 4) {
      return res.status(422).json({
        ...M.lecture_this_lecture_did_not_give,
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
        ...M.lecture_the_question_writer_has_used,
        retryable: true,
        quotaExhausted: true,
      });
    }
    if (reason === "AI_NOT_CONFIGURED") {
      return res.status(503).json({ ...M.lecture_building_an_exam_from_a, retryable: false });
    }
    return res.status(502).json({ ...M.lecture_the_question_writer_did_not, retryable: true });
  }
});

/** Every lecture exam this student has built, newest first. */
router.get("/", async (req, res) => {
  const user = await userFor(req);
  if (!user) return res.status(401).json({ ...M.api_please_sign_in });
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
    return res.status(500).json({ ...M.lecture_could_not_load_your_lecture });
  }
});

/** Start a sitting. */
router.post("/:setId/start", async (req, res) => {
  const user = await userFor(req);
  if (!user) return res.status(401).json({ ...M.lecture_please_sign_in_to_sit });
  try {
    const set = await db.orm.public.LectureExamSet.where({ id: req.params.setId, userId: user.id }).first();
    if (!set) return res.status(404).json({ ...M.lecture_that_lecture_exam_is_not });
    const questions = await db.orm.public.LectureExamQuestion.where({ setId: set.id }).all();
    if (questions.length < 4) return res.status(409).json({ ...M.lecture_this_exam_has_no_questions });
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
    return res.status(500).json({ ...M.lecture_could_not_start_this_exam });
  }
});

/** Save one answer as the student picks it. */
router.post("/attempts/:attemptId/answer", async (req, res) => {
  const user = await userFor(req);
  if (!user) return res.status(401).json({ ...M.api_please_sign_in });
  const questionId = typeof req.body?.questionId === "string" ? req.body.questionId : "";
  const selectedIndex = Number(req.body?.selectedIndex);
  if (!questionId || !Number.isInteger(selectedIndex) || selectedIndex < 0 || selectedIndex > 3) {
    return res.status(400).json({ ...M.lecture_pick_one_of_the_four });
  }
  try {
    const attempt = await db.orm.public.LectureExamAttempt.where({ id: req.params.attemptId, userId: user.id }).first();
    if (!attempt) return res.status(404).json({ ...M.lecture_that_exam_sitting_is_not });
    if (attempt.status !== "IN_PROGRESS") return res.status(409).json({ ...M.lecture_this_sitting_is_already_finished });
    const question = await db.orm.public.LectureExamQuestion.where({ id: questionId, setId: attempt.setId }).first();
    if (!question) return res.status(400).json({ ...M.lecture_that_question_is_not_part });
    const row = await db.orm.public.LectureExamAnswer.where({ attemptId: attempt.id, questionId }).first();
    if (!row) return res.status(400).json({ ...M.lecture_that_question_is_not_part_2 });
    await db.orm.public.LectureExamAnswer.where({ id: row.id }).update({
      selectedIndex, isCorrect: selectedIndex === question.correctIndex, answeredAt: Temporal.Now.instant(),
    });
    return res.json({ saved: true });
  } catch (error) {
    console.error("lecture exam answer failed", error instanceof Error ? error.message : "unknown error");
    return res.status(500).json({ ...M.lecture_could_not_save_that_answer });
  }
});

/** Finish the sitting and hand back the marked paper. */
router.post("/attempts/:attemptId/finish", async (req, res) => {
  const user = await userFor(req);
  if (!user) return res.status(401).json({ ...M.api_please_sign_in });
  try {
    const attempt = await db.orm.public.LectureExamAttempt.where({ id: req.params.attemptId, userId: user.id }).first();
    if (!attempt) return res.status(404).json({ ...M.lecture_that_exam_sitting_is_not });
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
      // The mark is written first: if the progress write below fails, the paper
      // is still finished and the student can see it, and a retry of finish is
      // refused by the status check rather than counting the paper twice.
      await recordSittingInProgress(user.id, String(attempt.setId), breakdown)
        .catch((error) => console.error("lecture exam progress", error instanceof Error ? error.message : "unknown error"));
    }
    return res.json({ attemptId: attempt.id, total, correct, percent, breakdown });
  } catch (error) {
    console.error("lecture exam finish failed", error instanceof Error ? error.message : "unknown error");
    return res.status(500).json({ ...M.lecture_could_not_finish_this_exam });
  }
});

/** One sitting, to resume it or read the marked paper again. */
router.get("/attempts/:attemptId", async (req, res) => {
  const user = await userFor(req);
  if (!user) return res.status(401).json({ ...M.api_please_sign_in });
  try {
    const attempt = await db.orm.public.LectureExamAttempt.where({ id: req.params.attemptId, userId: user.id }).first();
    if (!attempt) return res.status(404).json({ ...M.lecture_that_exam_sitting_is_not });
    return res.json({
      attemptId: attempt.id,
      status: attempt.status,
      total: attempt.total,
      correct: attempt.correct,
      ...(await setPayload(attempt.setId, attempt.id)),
    });
  } catch (error) {
    console.error("lecture exam read failed", error instanceof Error ? error.message : "unknown error");
    return res.status(500).json({ ...M.lecture_could_not_load_that_sitting });
  }
});

export default router;
