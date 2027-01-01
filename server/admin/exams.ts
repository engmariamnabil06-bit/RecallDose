import { Router, type Request } from "express";
import { db } from "../db.js";
import { getSessionUser } from "../auth/sessionUser.js";
import { matchesStudent } from "../scoping.js";
import { QUESTION_COLUMNS } from "../db-columns.js";

const router = Router();
const MAX_QUESTIONS_PER_ATTEMPT = 20;

function tokenFrom(req: Request): string | null {
  const part = req.headers.cookie?.split(";").find((value) => value.trim().startsWith("session="));
  if (!part) return null;
  try { return decodeURIComponent(part.trim().slice("session=".length)); } catch { return null; }
}

async function adminFor(req: Request) {
  const token = tokenFrom(req);
  const user = token ? await getSessionUser(token) : null;
  return user?.role === "ADMIN" ? user : null;
}

function readExamInput(body: any) {
  const title = typeof body?.title === "string" ? body.title.trim() : "";
  const description = typeof body?.description === "string" ? body.description.trim() : "";
  const subject = typeof body?.subject === "string" ? body.subject.trim() : "";
  const topic = typeof body?.topic === "string" ? body.topic.trim() : "";
  // Blank faculty or year means the exam is for every student.
  const faculty = typeof body?.faculty === "string" ? body.faculty.trim() : "";
  const year = typeof body?.year === "string" ? body.year.trim() : "";
  const duration = body?.durationMinutes === "" || body?.durationMinutes === null || body?.durationMinutes === undefined
    ? null : Number(body.durationMinutes);
  if (!title || title.length > 180 || description.length > 1200 || subject.length > 120 || topic.length > 160 ||
      faculty.length > 120 || year.length > 60 ||
      (duration !== null && (!Number.isInteger(duration) || duration < 1 || duration > 240))) {
    throw new Error("Enter a title, optional description, subject/topic filters, faculty and year; duration must be 1–240 minutes or blank.");
  }
  return { title, description: description || null, subject: subject || null, topic: topic || null, faculty: faculty || null, year: year || null, block: typeof body?.block === "string" && body.block.trim() ? body.block.trim() : null, durationMinutes: duration };
}

async function matchingQuestionPool(subject: string | null, topic: string | null, faculty: string | null = null, year: string | null = null, block: string | null = null) {
  const [active, options] = await Promise.all([
    db.orm.public.Question.select(...QUESTION_COLUMNS).where({ isActive: true, reviewStatus: "APPROVED" }).all(),
    db.orm.public.QuestionOption.all(),
  ]);
  const optionsByQuestion = new Map<string, any[]>();
  for (const option of options as any[]) {
    const rows = optionsByQuestion.get(option.questionId) || [];
    rows.push(option);
    optionsByQuestion.set(option.questionId, rows);
  }
  return (active as any[]).filter((question) => {
    const questionOptions = optionsByQuestion.get(question.id) || [];
    const points = Array.isArray(question.markingPoints) ? question.markingPoints.filter((point: unknown) => typeof point === "string" && point.trim()) : [];
    const hasValidAnswer = question.type === "SHORT_ANSWER"
      ? Boolean(question.modelAnswer) && points.length >= 2
      : questionOptions.length >= 2 && questionOptions.some((option) => option.isCorrect === true);
    // The question's own faculty and year decide: a question written for every
    // student (both blank) belongs in every pool.
    return hasValidAnswer && (!subject || question.subject === subject) && (!topic || question.topic === topic) && (!block || question.block === block) && matchesStudent(question, { faculty, year });
  });
}

async function examSummary(exam: any) {
  // An exam with its own questions draws only from those, so that is the count
  // that matters. One without falls back to its subject and topic filters.
  const links = await db.orm.public.ExamQuestion.where({ examId: exam.id }).all();
  const ownIds = new Set(links.map((link: any) => link.questionId));
  const pool = await matchingQuestionPool(exam.subject ?? null, exam.topic ?? null, exam.faculty ?? null, exam.year ?? null, (exam as any).block ?? null);
  const eligible = ownIds.size ? pool.filter((question: any) => ownIds.has(question.id)).length : pool.length;
  return {
    ...exam,
    eligibleQuestionCount: eligible,
    questionCount: Math.min(MAX_QUESTIONS_PER_ATTEMPT, eligible),
    maxQuestionsPerAttempt: MAX_QUESTIONS_PER_ATTEMPT,
  };
}

function validationStatus(message: string) {
  return message.startsWith("Enter a title") || message.startsWith("No active, approved") ? 400 : 500;
}

router.get("/question-bank", async (req, res) => {
  const admin = await adminFor(req);
  if (!admin) return res.status(403).json({ message: "Administrator access is required." });
  try {
    const questions = await matchingQuestionPool(null, null);
    questions.sort((a: any, b: any) => String(b.createdAt).localeCompare(String(a.createdAt)));
    return res.json({
      questions: questions.map((question: any) => ({
        id: question.id,
        text: question.text,
        subject: question.subject,
        topic: question.topic,
        block: question.block ?? null,
        difficulty: question.difficulty,
        sourceTitle: question.sourceTitle,
      })),
    });
  } catch (error) {
    console.error("admin exam question bank", error);
    return res.status(500).json({ message: "Could not load approved exam questions." });
  }
});

router.get("/", async (req, res) => {
  const admin = await adminFor(req);
  if (!admin) return res.status(403).json({ message: "Administrator access is required." });
  try {
    const exams = await db.orm.public.Exam.all();
    exams.sort((a: any, b: any) => String(b.createdAt).localeCompare(String(a.createdAt)));
    return res.json({ exams: await Promise.all(exams.map(examSummary)) });
  } catch (error) {
    console.error("admin list exams", error);
    return res.status(500).json({ message: "Could not load the exam list." });
  }
});

router.post("/", async (req, res) => {
  const admin = await adminFor(req);
  if (!admin) return res.status(403).json({ message: "Administrator access is required." });
  try {
    const input = readExamInput(req.body);
    const pool = await matchingQuestionPool(input.subject, input.topic, input.faculty, input.year, (input as any).block ?? null);
    if (pool.length === 0) throw new Error("No active, approved questions match these subject, topic, faculty and year filters. Approve or add matching questions first.");
    const exam = await db.orm.public.Exam.create({ ...input, status: "PUBLISHED" });
    return res.status(201).json({
      exam: await examSummary(exam),
      eligibleQuestionCount: pool.length,
      questionCount: Math.min(MAX_QUESTIONS_PER_ATTEMPT, pool.length),
      message: `Exam published. Each attempt draws up to ${MAX_QUESTIONS_PER_ATTEMPT} random active, approved questions matching these filters.`,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Could not create the exam.";
    const status = validationStatus(message);
    if (status === 500) console.error("admin create exam", error);
    return res.status(status).json({ message: status === 400 ? message : "Could not create the exam." });
  }
});

router.put("/:id", async (req, res) => {
  const admin = await adminFor(req);
  if (!admin) return res.status(403).json({ message: "Administrator access is required." });
  try {
    const current = await db.orm.public.Exam.where({ id: req.params.id }).first();
    if (!current) return res.status(404).json({ message: "Exam not found." });
    const input = readExamInput(req.body);
    const pool = await matchingQuestionPool(input.subject, input.topic, input.faculty, input.year, (input as any).block ?? null);
    if (pool.length === 0) throw new Error("No active, approved questions match these subject, topic, faculty and year filters. Approve or add matching questions first.");
    const updated = await db.orm.public.Exam.where({ id: current.id }).update(input);
    return res.json({
      exam: await examSummary(updated),
      eligibleQuestionCount: pool.length,
      questionCount: Math.min(MAX_QUESTIONS_PER_ATTEMPT, pool.length),
      message: "Exam settings updated. Existing student attempts keep their saved questions; new attempts draw a fresh random set.",
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Could not update the exam.";
    const status = validationStatus(message);
    if (status === 500) console.error("admin update exam", error);
    return res.status(status).json({ message: status === 400 ? message : "Could not update the exam." });
  }
});

router.post("/:id/unpublish", async (req, res) => {
  const admin = await adminFor(req);
  if (!admin) return res.status(403).json({ message: "Administrator access is required." });
  try {
    const exam = await db.orm.public.Exam.where({ id: req.params.id }).first();
    if (!exam) return res.status(404).json({ message: "Exam not found." });
    const updated = await db.orm.public.Exam.where({ id: exam.id }).update({ status: "DRAFT" });
    return res.json({ exam: updated, message: "Exam unpublished. New attempts can no longer be started." });
  } catch (error) {
    console.error("admin unpublish exam", error);
    return res.status(500).json({ message: "Could not unpublish this exam." });
  }
});

router.post("/:id/publish", async (req, res) => {
  const admin = await adminFor(req);
  if (!admin) return res.status(403).json({ message: "Administrator access is required." });
  try {
    const exam = await db.orm.public.Exam.where({ id: req.params.id }).first();
    if (!exam) return res.status(404).json({ message: "Exam not found." });
    const eligible = await matchingQuestionPool(exam.subject ?? null, exam.topic ?? null, exam.faculty ?? null, exam.year ?? null, (exam as any).block ?? null);
    if (eligible.length === 0) return res.status(409).json({ message: "No active, approved questions match this exam's subject/topic filters." });
    const updated = await db.orm.public.Exam.where({ id: exam.id }).update({ status: "PUBLISHED" });
    return res.json({ exam: await examSummary(updated), eligibleQuestionCount: eligible.length, questionCount: Math.min(MAX_QUESTIONS_PER_ATTEMPT, eligible.length), message: "Exam published. Every new attempt draws a fresh random question set." });
  } catch (error) {
    console.error("admin publish exam", error);
    return res.status(500).json({ message: "Could not publish this exam." });
  }
});

export default router;

/** Blocks that hold questions this exam could actually use, for the builder. */
router.get("/blocks", async (req, res) => {
  const admin = await adminFor(req);
  if (!admin) return res.status(403).json({ message: "Administrator access is required." });
  try {
    const read = (value: unknown) =>
      typeof value === "string" && value.trim().length > 0 ? value.trim() : null;

    // The counts come from the same pool the exam draws on, so a block is only
    // offered with the number of questions the chosen subject, topic, faculty
    // and year can actually use. Nothing is counted that the exam cannot sit.
    const pool = await matchingQuestionPool(
      read(req.query?.subject),
      read(req.query?.topic),
      read(req.query?.faculty),
      read(req.query?.year)
    );

    const counts = new Map<string, number>();
    for (const question of pool as any[]) {
      const block = String(question.block ?? "").trim();
      if (!block) continue;
      counts.set(block, (counts.get(block) ?? 0) + 1);
    }

    return res.json({
      blocks: [...counts.entries()]
        .map(([block, count]) => ({ block, count }))
        .sort((a, b) => a.block.localeCompare(b.block)),
    });
  } catch (error) {
    console.error("admin blocks", error);
    return res.status(500).json({ message: "Could not load blocks." });
  }
});
