import { Router, type Request } from "express";
import M from "../messages.js";
import { Temporal } from "@js-temporal/polyfill";
import { db } from "../db.js";
import { getSessionUser } from "../auth/sessionUser.js";
import { updateProgress } from "../progress/service.js";
import { detectWeakSpots } from "../weakspots/service.js";
import { recordStudyActivity } from "../activity/service.js";
import { callGemini, studyAiEnabled } from "../ai/study-ai.js";
import { matchesStudent, normalizeFaculty, normalizeYear } from "../scoping.js";
import { humanDescription, readBankMeta } from "../exam-bank/service.js";
const router = Router();
// Each attempt persists its freshly sampled questions as placeholder Answer rows (selectedOptionId=null).
// This lets students resume the same attempt while future attempts receive a new random sample.
/** The parts a paper is named from, so the page can write the name in its own language. */
function bankParts(exam: any) {
  const meta = readBankMeta(exam);
  if (!meta) return null;
  return {
    university: String(exam.faculty ?? ""),
    year: String(exam.year ?? ""),
    subject: String(exam.subject ?? ""),
    kind: meta.kind,
    formatVerified: Boolean(meta.formatVerified),
  };
}

function token(req: Request) { const p=req.headers.cookie?.split(";").find(x=>x.trim().startsWith("session=")); if(!p)return null; try{return decodeURIComponent(p.trim().slice(8));}catch{return null;} }
async function userFor(req: Request) { const t=token(req); return t?getSessionUser(t):null; }

/**
 * Written answers are marked by the paid model, and the student can ask for a
 * re-mark as often as they press the button, so both marking routes count per
 * user. The window lives in this process, the same trade-off the AI routes
 * already make: on Vercel each instance counts on its own, and the attempt
 * lookup below it is what stops one student reaching another's paper.
 */
const MARKING_WINDOW_MS = 60_000;
const MARKING_REQUESTS_PER_WINDOW = Number(process.env.EXAM_MARKING_RATE_LIMIT || 6);
const markingWindows = new Map<string, number[]>();
function markingAllowed(userId: string): boolean {
  const now = Date.now();
  const active = (markingWindows.get(userId) ?? []).filter((stamp) => now - stamp < MARKING_WINDOW_MS);
  if (active.length >= MARKING_REQUESTS_PER_WINDOW) {
    markingWindows.set(userId, active);
    return false;
  }
  active.push(now);
  markingWindows.set(userId, active);
  if (markingWindows.size > 5000) {
    for (const [id, stamps] of markingWindows) {
      if (!stamps.some((stamp) => now - stamp < MARKING_WINDOW_MS)) markingWindows.delete(id);
    }
  }
  return true;
}
/**
 * A deterministic shuffle, seeded from the attempt and the question.
 *
 * The question bank tends to keep the correct answer in the same position, so a
 * fixed order lets a student score without reading. Shuffling per attempt fixes
 * that; seeding it means a refresh mid-exam shows the same order the student
 * already saw, and answering still works by option id, so scoring is untouched.
 */
function seededShuffle<T>(items: T[], seed: string): T[] {
  let state = 2166136261;
  for (let index = 0; index < seed.length; index += 1) {
    state ^= seed.charCodeAt(index);
    state = Math.imul(state, 16777619);
  }
  const random = () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const shuffled = [...items];
  for (let index = shuffled.length - 1; index > 0; index -= 1) {
    const target = Math.floor(random() * (index + 1));
    [shuffled[index], shuffled[target]] = [shuffled[target], shuffled[index]];
  }
  return shuffled;
}

function safeQuestion(q:any, opts:any[], seed?:string) {
  const ordered = [...opts].sort((a,b)=>a.optionOrder-b.optionOrder);
  const presented = seed ? seededShuffle(ordered, `${seed}:${q.id}`) : ordered;
  return {id:q.id,text:q.text,type:q.type,difficulty:q.difficulty,subject:q.subject,topic:q.topic,options:presented.map(o=>({id:o.id,text:o.text}))};
}
function shuffle<T>(items: T[]): T[] {
  const shuffled = [...items];
  for (let index = shuffled.length - 1; index > 0; index -= 1) {
    const target = Math.floor(Math.random() * (index + 1));
    [shuffled[index], shuffled[target]] = [shuffled[target], shuffled[index]];
  }
  return shuffled;
}
const MAX_QUESTIONS_PER_ATTEMPT = 20;
async function activeApprovedQuestionPool() {
  const [questions, options] = await Promise.all([
    db.orm.public.Question.where({ isActive: true, reviewStatus: "APPROVED" }).all(),
    db.orm.public.QuestionOption.all(),
  ]);
  const optionsByQuestion = new Map<string, any[]>();
  for (const option of options as any[]) {
    const existing = optionsByQuestion.get(option.questionId) || [];
    existing.push(option);
    optionsByQuestion.set(option.questionId, existing);
  }
  return (questions as any[]).flatMap((question) => {
    const questionOptions = optionsByQuestion.get(question.id) || [];
    if (questionOptions.length >= 2 && questionOptions.some((option) => option.isCorrect === true)) {
      return [{ question, options: questionOptions }];
    }
    // A written question has no options: it earns its place by having a model
    // answer and the points a marker looks for.
    const points = Array.isArray(question.markingPoints) ? question.markingPoints.filter((point: unknown) => typeof point === "string" && point.trim()) : [];
    return question.type === "SHORT_ANSWER" && question.modelAnswer && points.length >= 2
      ? [{ question, options: [] }]
      : [];
  });
}
/**
 * The questions an exam may draw from.
 *
 * An exam that has its own questions uses exactly those: its selection is the
 * syllabus it was written for, and a wider pool would put questions from other
 * subjects in it. An exam with no questions of its own falls back to its
 * subject and topic filters, which is how the catalogue exams work.
 */
async function eligibleForExam(exam: any, student: { faculty?: string; year?: string } | null = null) {
  const pool = await activeApprovedQuestionPool();
  const links = await db.orm.public.ExamQuestion.where({ examId: exam.id }).all();
  const ownIds = new Set(links.map((link: any) => link.questionId));
  // A question that names a faculty only belongs in a paper for that faculty, and a
  // question that names a year only belongs in a paper for that year. This is what
  // stops one "comprehensive" paper mixing nursing, pharmacy and dentistry items in
  // front of a medicine student.
  const belongsToStudent = (question: any, chosenPaper = false) => {
    if (!student) return true;
    // Stored values are free text, so "3" and "3rd Year" have to mean the same
    // year here too; comparing the raw strings kept a year-3 student out of a
    // year-3 paper.
    const faculty = normalizeFaculty(question.faculty);
    const year = normalizeYear(question.year);
    const examFaculty = normalizeFaculty(exam.faculty);
    const examYear = normalizeYear(exam.year);
    if (faculty && examFaculty && faculty !== examFaculty) return false;
    if (year && examYear && year !== examYear) return false;
    // A paper the student picked out of the exam bank is their own choice: the
    // bank shows every year, so a second-year paper has to be sittable by a
    // third-year student who chose it. An exam they were merely shown is still
    // scoped to their faculty and year.
    if (chosenPaper) return true;
    if (faculty && student.faculty && faculty !== normalizeFaculty(student.faculty)) return false;
    if (year && student.year && year !== normalizeYear(student.year)) return false;
    return true;
  };
  // Only a bank paper is exempt from the student's own year and faculty: the
  // bank shows every year, so a paper the student picked has to be sittable.
  // An exam built for one group keeps its scoping.
  const chosenPaper = Boolean(readBankMeta(exam));
  if (ownIds.size) return pool.filter(({ question }: any) => ownIds.has(question.id) && belongsToStudent(question, chosenPaper));
  return pool.filter(({ question }: any) => belongsToStudent(question) && (!exam.subject || question.subject === exam.subject) && (!exam.topic || question.topic === exam.topic) && (!(exam as any).block || question.block === (exam as any).block));
}
/**
 * The general paper names no subject, topic, faculty or year, so it draws from
 * the whole bank. Every exam payload carries this, so the page can write its own
 * copy for that one paper instead of printing the stored English title.
 */
function examKind(exam: any): "comprehensive" | "subject" {
  return (!exam?.subject && !exam?.topic && !exam?.faculty && !exam?.year) ? "comprehensive" : "subject";
}

router.get("/", async (req, res) => {
  const user = await userFor(req);
  if (!user) return res.status(401).json({ ...M.exam_please_sign_in_to_view_2 });
  try {
    const exams = await db.orm.public.Exam.where({ status: "PUBLISHED" }).all();
    const profile = await db.orm.public.Profile.where({ userId: user.id }).first();
    const student = { faculty: profile?.faculty ?? "", year: profile?.year ?? "" };
    const visible = [];
    for (const exam of exams as any[]) {
      // Only the exams written for this student's faculty and year, plus the
      // general ones that name neither.
      if (!matchesStudent(exam, student)) continue;
      const eligible = (await eligibleForExam(exam, student)).length;
      visible.push({ kind: examKind(exam), id: exam.id, title: exam.title, description: humanDescription(exam.description), parts: bankParts(exam), subject: exam.subject, topic: exam.topic, block: (exam as any).block ?? null, faculty: exam.faculty ?? null, year: exam.year ?? null, durationMinutes: exam.durationMinutes, questionCount: Math.min(MAX_QUESTIONS_PER_ATTEMPT, eligible), eligibleQuestionCount: eligible, maxQuestionsPerAttempt: MAX_QUESTIONS_PER_ATTEMPT });
    }
    visible.sort((a: any, b: any) => b.eligibleQuestionCount - a.eligibleQuestionCount);
    return res.json({ exams: visible, student });
    return res.json({ exams: visible });
  } catch (error) { console.error("list published exams", error); return res.status(500).json({ ...M.exam_could_not_load_exams }); }
});
router.post("/:examId/start", async (req, res) => {
  const user = await userFor(req);
  if (!user) return res.status(401).json({ ...M.exam_please_sign_in_to_start });

  let createdAttemptId: string | null = null;
  try {
    const exam = await db.orm.public.Exam.where({ id: req.params.examId, status: "PUBLISHED" }).first();
    if (!exam) return res.status(404).json({ ...M.exam_this_exam_is_not_available });

    const active = await db.orm.public.ExamAttempt.where({
      examId: exam.id, userId: user.id, status: "IN_PROGRESS",
    }).first();
    if (active) return res.status(409).json({ ...M.exam_you_have_an_unfinished_attempt });

    const profile = await db.orm.public.Profile.where({ userId: user.id }).first();
    const student = { faculty: profile?.faculty ?? "", year: profile?.year ?? "" };
    const eligible = await eligibleForExam(exam, student);
    if (!eligible.length) {
      return res.status(409).json({ ...M.exam_no_active_approved_questions_with });
    }

    // Every new attempt receives a fresh random sample, capped at 20 questions.
    const selected = shuffle(eligible).slice(0, MAX_QUESTIONS_PER_ATTEMPT);
    const now = Temporal.Now.instant();
    const attempt = await db.orm.public.ExamAttempt.create({
      examId: exam.id, userId: user.id, status: "IN_PROGRESS",
      totalQuestions: selected.length, correctAnswers: 0, wrongAnswers: 0,
      skippedAnswers: 0, startedAt: now,
    });
    createdAttemptId = attempt.id;

    // Placeholder Answer rows pin this attempt's question set so a refresh can resume it.
    for (const item of selected) {
      await db.orm.public.Answer.create({
        attemptId: attempt.id,
        questionId: item.question.id,
        selectedOptionId: null,
        isCorrect: null,
        answeredAt: now,
      });
    }

    return res.status(201).json({
      attempt: {
        id: attempt.id, examId: exam.id, title: exam.title,
        durationMinutes: exam.durationMinutes, startedAt: attempt.startedAt,
        totalQuestions: selected.length, status: attempt.status,
      },
      questions: selected.map((item) => safeQuestion(item.question, item.options, attempt.id)),
    });
  } catch (error) {
    // A partial write must not leave a stuck attempt that prevents the student from retrying.
    if (createdAttemptId) {
      await db.orm.public.Answer.where({ attemptId: createdAttemptId }).delete().catch(() => undefined);
      await db.orm.public.ExamAttempt.where({ id: createdAttemptId, userId: user.id }).delete().catch(() => undefined);
    }
    console.error("start random exam", error);
    return res.status(500).json({ ...M.exam_could_not_start_this_exam });
  }
});
router.get("/active", async (req, res) => {
  const user = await userFor(req);
  if (!user) return res.status(401).json({ ...M.exam_please_sign_in_to_resume_2 });

  try {
    const attempts = await db.orm.public.ExamAttempt
      .where({ userId: user.id, status: "IN_PROGRESS" })
      .all();

    const activeAttempts = await Promise.all(attempts.map(async (attempt: any) => {
      const exam = await db.orm.public.Exam
        .where({ id: attempt.examId })
        .first();

      if (!exam) return null;

      return {
        kind: examKind(exam),
        attemptId: attempt.id,
        examId: exam.id,
        title: exam.title,
        description: humanDescription(exam.description),
        parts: bankParts(exam),
        subject: exam.subject,
        topic: exam.topic,
        durationMinutes: exam.durationMinutes,
        startedAt: attempt.startedAt,
        totalQuestions: attempt.totalQuestions,
      };
    }));

    return res.json({ attempts: activeAttempts.filter(Boolean) });
  } catch (error) {
    console.error("list active exam attempts", error);
    return res.status(500).json({ ...M.exam_could_not_load_active_exam });
  }
});
router.get("/:examId/:attemptId", async (req, res) => {
  const user = await userFor(req);
  if (!user) return res.status(401).json({ ...M.exam_please_sign_in_to_resume });

  try {
    const attempt = await db.orm.public.ExamAttempt.where({
      id: req.params.attemptId, examId: req.params.examId, userId: user.id,
    }).first();
    if (!attempt) return res.status(404).json({ ...M.exam_exam_attempt_not_found });
    if (attempt.status !== "IN_PROGRESS") return res.status(409).json({ ...M.exam_this_exam_attempt_is_already });

    const exam = await db.orm.public.Exam.where({ id: req.params.examId }).first();
    if (!exam) return res.status(404).json({ ...M.exam_exam_not_found });

    const rows = await db.orm.public.Answer.where({ attemptId: attempt.id }).all();
    const expectedCount = Number(attempt.totalQuestions || 0);

    // Older active attempts stored their selected set on the exam itself and only
    // created Answer rows after a student answered. Restore any missing legacy rows
    // without changing newly-created attempts (which already have one row per question).
    if (rows.length < expectedCount) {
      const legacySelection = await db.orm.public.ExamQuestion.where({ examId: exam.id }).all();
      legacySelection.sort((a: any, b: any) => a.questionOrder - b.questionOrder);
      const existingIds = new Set(rows.map((row: any) => row.questionId));
      const missing = legacySelection
        .filter((item: any) => !existingIds.has(item.questionId))
        .slice(0, Math.max(0, expectedCount - rows.length));
      for (const item of missing) {
        await db.orm.public.Answer.create({
          attemptId: attempt.id,
          questionId: item.questionId,
          selectedOptionId: null,
          isCorrect: null,
          answeredAt: Temporal.Now.instant(),
        });
        rows.push({ questionId: item.questionId, selectedOptionId: null } as any);
      }
    }

    const questions = await Promise.all(rows.map(async (row: any) => {
      // Do not silently drop a question from an already-started attempt if an admin later deactivates it.
      const question = await db.orm.public.Question.where({ id: row.questionId }).first();
      if (!question) return null;
      const options = await db.orm.public.QuestionOption.where({ questionId: question.id }).all();
      // The student's own typed answer comes back so a refresh does not look like a blank page.
      return { ...safeQuestion(question, options, attempt.id), selectedOptionId: row.selectedOptionId || null, textAnswer: row.textAnswer || null };
    }));

    return res.json({
      attempt: {
        id: attempt.id, examId: exam.id, title: exam.title,
        durationMinutes: exam.durationMinutes, startedAt: attempt.startedAt,
        totalQuestions: attempt.totalQuestions, status: attempt.status,
      },
      questions: questions.filter(Boolean),
    });
  } catch (error) {
    console.error("resume exam", error);
    return res.status(500).json({ ...M.exam_could_not_resume_this_exam });
  }
});
router.post("/:examId/answer", async (req, res) => {
  const user = await userFor(req);
  if (!user) return res.status(401).json({ ...M.exam_please_sign_in_to_answer });
  const { attemptId, questionId, selectedOptionId } = req.body ?? {};
  if (![attemptId, questionId, selectedOptionId].every((v) => typeof v === "string" && v.trim())) {
    return res.status(400).json({ ...M.exam_attemptid_questionid_and_selectedoptionid_are });
  }
  try {
    const attempt = await db.orm.public.ExamAttempt.where({ id: attemptId, examId: req.params.examId, userId: user.id }).first();
    if (!attempt) return res.status(404).json({ ...M.exam_exam_attempt_not_found });
    if (attempt.status !== "IN_PROGRESS") return res.status(409).json({ ...M.exam_this_attempt_is_already_closed });
    const exam = await db.orm.public.Exam.where({ id: req.params.examId }).first();
    if (!exam) return res.status(404).json({ ...M.exam_exam_not_found });
    if (exam.durationMinutes && Date.now() > new Date(String(attempt.startedAt)).getTime() + exam.durationMinutes * 60000) {
      return res.status(409).json({ ...M.exam_time_is_up_submit_the });
    }
    const sheetRow = await db.orm.public.Answer.where({ attemptId: attempt.id, questionId }).first();
    if (!sheetRow) return res.status(400).json({ ...M.exam_question_is_not_part_of });
    const q = await db.orm.public.Question.where({ id: questionId, isActive: true }).first();
    if (!q || (exam.subject && q.subject !== exam.subject) || (exam.topic && q.topic !== exam.topic)) {
      return res.status(400).json({ ...M.exam_question_does_not_match_this });
    }
    const option = await db.orm.public.QuestionOption.where({ id: selectedOptionId }).first();
    if (!option || option.questionId !== q.id) return res.status(400).json({ ...M.exam_selected_option_does_not_belong });
    const correct = await db.orm.public.QuestionOption.where({ questionId: q.id, isCorrect: true }).first();
    if (!correct) return res.status(409).json({ ...M.exam_question_has_no_configured_correct });
    // A student may change a choice as often as they like until the exam is
    // submitted. The answer sheet row is rewritten in place, so the mark at
    // submit is calculated from the last choice, not the first. Only the first
    // pick counts toward progress and activity, so changing an answer cannot
    // count the same question twice.
    const changing = Boolean(sheetRow.selectedOptionId);
    const now = Temporal.Now.instant();
    await db.orm.public.Answer.where({ id: sheetRow.id }).update({
      selectedOptionId: option.id, isCorrect: option.isCorrect === true, answeredAt: now,
    });
    // The mistake record follows the current answer, so a question the student
    // has since corrected drops out of the mistake bank and a wrong final pick
    // leaves exactly one entry.
    const existingMistakes = (await db.orm.public.Mistake.where({ attemptId: attempt.id, questionId: q.id }).all()) as any[];
    for (const mistake of existingMistakes) {
      await db.orm.public.Mistake.where({ id: mistake.id }).delete().catch(() => undefined);
    }
    if (option.isCorrect !== true) {
      await db.orm.public.Mistake.create({
        userId: user.id, questionId: q.id, attemptId: attempt.id, type: "WRONG_ANSWER",
        selectedAnswer: option.text, correctAnswer: correct.text, reviewCount: 0, resolved: false, createdAt: now, updatedAt: now,
      });
    }
    if (!changing) {
      await updateProgress({ userId: user.id, subject: q.subject, topic: q.topic, isCorrect: option.isCorrect === true });
      await detectWeakSpots({ userId: user.id });
    }
    return res.json({ saved: true });
  } catch (e) {
    console.error("save exam answer", e);
    return res.status(500).json({ ...M.exam_could_not_save_this_answer });
  }
});
router.get("/history", async (req, res) => {
  const user = await userFor(req);
  if (!user) return res.status(401).json({ ...M.exam_please_sign_in_to_view });
  try {
    const attempts = await db.orm.public.ExamAttempt.where({ userId: user.id, status: "COMPLETED" }).all();
    // A written answer carries points, not a right-or-wrong mark, so the score
    // stored at submit only ever covers the choice questions. Rebuild the score
    // here from the marks, and say "pending" rather than 0 when they are missing.
    const questions = await db.orm.public.Question.all();
    const typeById = new Map<string, string>((questions as any[]).map((question) => [question.id, String(question.type || "")]));
    const history = await Promise.all(attempts.map(async (attempt: any) => {
      const exam = await db.orm.public.Exam.where({ id: attempt.examId }).first();
      if (!exam) return null;
      const rows = (await db.orm.public.Answer.where({ attemptId: attempt.id }).all()) as any[];
      const writtenRows = rows.filter((row) => typeById.get(row.questionId) === "SHORT_ANSWER" && row.textAnswer && String(row.textAnswer).trim());
      const choiceRows = rows.filter((row) => typeById.get(row.questionId) !== "SHORT_ANSWER");
      const markedRows = writtenRows.filter((row) => row.gradingState === "GRADED" && row.score !== null && row.score !== undefined);
      const pending = writtenRows.length > markedRows.length;
      let score: number | null = Number(attempt.score ?? 0);
      if (writtenRows.length) {
        if (pending) score = null;
        else {
          const choiceCorrect = choiceRows.filter((row) => row.isCorrect === true).length;
          const writtenAwarded = markedRows.reduce((sum, row) => sum + Number(row.score || 0), 0);
          const writtenMax = markedRows.reduce((sum, row) => sum + Number(row.maxScore || 0), 0);
          const denominator = choiceRows.length + writtenMax;
          score = denominator ? Math.round((choiceCorrect + writtenAwarded) / denominator * 100) : null;
        }
      }
      return {
        kind: examKind(exam), attemptId: attempt.id, examId: exam.id, title: exam.title,
        subject: exam.subject, topic: exam.topic, score,
        pendingMarking: pending,
        writtenPoints: markedRows.length ? markedRows.reduce((sum, row) => sum + Number(row.score || 0), 0) : null,
        writtenMaxPoints: markedRows.length ? markedRows.reduce((sum, row) => sum + Number(row.maxScore || 0), 0) : null,
        correctAnswers: attempt.correctAnswers, wrongAnswers: attempt.wrongAnswers,
        skippedAnswers: attempt.skippedAnswers, totalQuestions: attempt.totalQuestions,
        completedAt: attempt.completedAt,
      };
    }));
    const completed = history.filter(Boolean).sort((a: any, b: any) =>
      new Date(String(b.completedAt)).getTime() - new Date(String(a.completedAt)).getTime()
    );
    // Only scored attempts count towards an average: an attempt still waiting for
    // its marking is not a zero.
    const scored = (completed as any[]).filter((item) => typeof item.score === "number");
    const pendingExams = completed.length - scored.length;
    const averageScore = scored.length
      ? Math.round(scored.reduce((sum: number, item: any) => sum + Number(item.score), 0) / scored.length)
      : null;
    // Performance by subject is counted from the questions themselves. A published
    // exam can mix subjects, so the exam's own subject was blank on a mixed exam
    // and every attempt landed in one "Uncategorized" bucket.
    const subjectTotals = new Map<string, { awarded: number; possible: number; questions: number }>();
    if (scored.length) {
      const questionBank = await db.orm.public.Question.where({ isActive: true }).all();
      const subjectOf = new Map<string, string>();
      for (const question of questionBank) {
        const subject = String((question as any).subject || "").trim();
        if (subject) subjectOf.set(question.id, subject);
      }
      for (const item of scored) {
        const answers = await db.orm.public.Answer.where({ attemptId: item.attemptId }).all();
        for (const answer of answers) {
          const examSubject = String(item.subject || "").trim();
          const subject = subjectOf.get(answer.questionId) || examSubject || "Uncategorized";
          const writtenMax = Number((answer as any).maxScore ?? 0);
          const possible = writtenMax > 0 ? writtenMax : 1;
          const awarded = writtenMax > 0
            ? Math.max(0, Math.min(Number((answer as any).score ?? 0), writtenMax))
            : ((answer as any).isCorrect === true ? 1 : 0);
          const bucket = subjectTotals.get(subject) || { awarded: 0, possible: 0, questions: 0 };
          bucket.awarded += awarded;
          bucket.possible += possible;
          bucket.questions += 1;
          subjectTotals.set(subject, bucket);
        }
      }
    }
    const bySubject = [...subjectTotals.entries()].map(([subject, totals]) => ({
      subject, exams: totals.questions,
      averageScore: totals.possible ? Math.round(totals.awarded / totals.possible * 100) : 0,
    })).sort((a, b) => a.averageScore - b.averageScore);
    return res.json({ attempts: completed.slice(0, 30), analytics: {
      totalExams: completed.length, averageScore, pendingExams,
      bestScore: scored.length ? Math.max(...scored.map((item: any) => Number(item.score))) : null,
      bySubject,
    }});
  } catch (error) {
    console.error("load exam history", error);
    return res.status(500).json({ ...M.exam_could_not_load_exam_analytics });
  }
});

router.post("/:examId/:attemptId/finish", async (req, res) => {
  const user = await userFor(req);
  if (!user) return res.status(401).json({ ...M.exam_please_sign_in_to_finish });
  try {
    const attempt = await db.orm.public.ExamAttempt.where({
      id: req.params.attemptId, examId: req.params.examId, userId: user.id,
    }).first();
    if (!attempt) return res.status(404).json({ ...M.exam_exam_attempt_not_found });
    const exam = await db.orm.public.Exam.where({ id: req.params.examId }).first();
    if (!exam) return res.status(404).json({ ...M.exam_exam_not_found });

    const allRows = await db.orm.public.Answer.where({ attemptId: attempt.id }).all();
    const total = Number(attempt.totalQuestions || allRows.length);
    const answers = allRows.filter((row: any) => Boolean(row.selectedOptionId) || Boolean(row.textAnswer && String(row.textAnswer).trim()));
    const correct = answers.filter((row: any) => row.isCorrect === true).length;
    const wrong = answers.filter((row: any) => row.isCorrect === false).length;
    const skipped = Math.max(0, total - answers.length);
    const score = total ? Math.round(correct / total * 100) : 0;
    const now = Temporal.Now.instant();

    if (attempt.status !== "COMPLETED") {
      // A written answer is not a skipped question: it has no option to select.
      for (const row of allRows.filter((item: any) => !item.selectedOptionId && !(item.textAnswer && String(item.textAnswer).trim()))) {
        const existing = await db.orm.public.Mistake.where({
          userId: user.id, questionId: row.questionId, attemptId: attempt.id,
        }).first();
        if (!existing) {
          const correctOption = await db.orm.public.QuestionOption.where({
            questionId: row.questionId, isCorrect: true,
          }).first();
          await db.orm.public.Mistake.create({
            userId: user.id, questionId: row.questionId, attemptId: attempt.id,
            type: "SKIPPED", selectedAnswer: null, correctAnswer: correctOption?.text ?? null,
            reviewCount: 0, resolved: false, createdAt: now, updatedAt: now,
          });
        }
      }
      await db.orm.public.ExamAttempt.where({ id: attempt.id }).update({
        status: "COMPLETED", score, totalQuestions: total,
        correctAnswers: correct, wrongAnswers: wrong, skippedAnswers: skipped, completedAt: now,
      });
      await recordStudyActivity({ userId: user.id, sessionCompleted: true });
    }

    const review = await Promise.all(allRows.map(async (row: any) => {
      const question = await db.orm.public.Question.where({ id: row.questionId }).first();
      if (!question) return null;
      const options = await db.orm.public.QuestionOption.where({ questionId: question.id }).all();
      const selectedOption = options.find((option: any) => option.id === row.selectedOptionId);
      const correctOption = options.find((option: any) => option.isCorrect === true);
      return {
        questionId: question.id, text: question.text, subject: question.subject,
        topic: question.topic,
        // A written question's explanation is its model answer: it stays behind the
        // marking, which returns the points earned and the points missed instead.
        explanation: question.type === "SHORT_ANSWER" ? null : question.explanation,
        selectedAnswer: selectedOption?.text ?? null, correctAnswer: correctOption?.text ?? null,
        isCorrect: row.isCorrect === true,
        skipped: !row.selectedOptionId && !(row.textAnswer && String(row.textAnswer).trim()),
        sourceTitle: question.sourceTitle, sourceReference: question.sourceReference,
        reviewed: Boolean(question.reviewedAt || question.reviewedByUserId),
      };
    }));
    return res.json({ result: {
      score, correctAnswers: correct, wrongAnswers: wrong, skippedAnswers: skipped,
      totalQuestions: total, completedAt: attempt.completedAt || now, review: review.filter(Boolean),
    }});
  } catch (error) {
    console.error("finish exam", error);
    return res.status(500).json({ ...M.exam_could_not_finish_the_exam });
  }
});

// ---------------------------------------------------------------------------
// Written answers
//
// The model answer and the marking points stay on the server: the page receives
// an id and sends typed text, and the marking happens here. One call marks a
// whole submission, each answer gets one retry, and an answer the marker is not
// sure about comes back as not final with the points that were being looked for,
// never as a wrong answer.
// ---------------------------------------------------------------------------

const WRITTEN_MAX_CHARS = 4000;

type GradedAnswer = {
  id: string;
  awarded: number;
  hit: string[];
  missed: string[];
  feedback: string;
  confident: boolean;
};

function pointsFor(question: any): string[] {
  const points = Array.isArray(question?.markingPoints)
    ? question.markingPoints.filter((point: unknown) => typeof point === "string" && point.trim())
    : [];
  return points.length ? points : ["The key idea the question is testing"];
}

async function gradeBatch(questions: any[], answers: Map<string, string>): Promise<GradedAnswer[]> {
  const payload = questions.map((question) => ({
    id: question.id,
    question: question.text,
    markingPoints: pointsFor(question),
    modelAnswer: question.modelAnswer || "",
    studentAnswer: answers.get(question.id) || "",
  }));

  const result = await callGemini({
    surface: "question-generation",
    json: true,
    material: "",
    maxOutputTokens: 2200,
    instruction: `Mark these written exam answers.

For each answer, decide for each marking point whether the student earns it. Judge the meaning, not the wording: a point counts if the student states it, even in different words. Do not award a point the answer does not support, and do not invent a marking point that is not in the list.

Return JSON only, an array with one object per answer:
[{"id":"<the id you were given>","hit":["<marking point earned>"],"missed":["<marking point not earned>"],"feedback":"<two sentences addressed to the student: what was right, what to add>","confident":true}]

Set "confident" to false when the answer is too vague, too short or too ambiguous to judge fairly, or when you would be guessing.

ANSWERS TO MARK
${JSON.stringify(payload)}`,
  });

  const text = result.text.trim();
  const start = text.indexOf("[");
  const end = text.lastIndexOf("]");
  if (start === -1 || end === -1) throw new Error("AI_EMPTY_RESPONSE");
  const parsed = JSON.parse(text.slice(start, end + 1)) as any[];
  return parsed.flatMap((item) => {
    const id = String(item?.id ?? "");
    if (!id) return [];
    const points = pointsFor(questions.find((question) => question.id === id));
    const hit = Array.isArray(item.hit) ? item.hit.map(String).filter((point: string) => points.includes(point)) : [];
    const missed = points.filter((point) => !hit.includes(point));
    return [{
      id,
      awarded: hit.length,
      hit,
      missed,
      feedback: typeof item.feedback === "string" ? item.feedback.slice(0, 600) : "",
      confident: item.confident !== false,
    }];
  });
}

/** Mark every written answer in this attempt that has not been marked yet. */
router.post("/:examId/:attemptId/grade", async (req, res) => {
  const user = await userFor(req);
  if (!user) return res.status(401).json({ ...M.exam_please_sign_in_to_mark });
  if (!studyAiEnabled()) return res.status(503).json({ ...M.exam_marking_is_not_available_right_3 });
  if (!markingAllowed(user.id)) return res.status(429).json({ ...M.ai_you_ve_reached_the_short });
  try {
    const attempt = await db.orm.public.ExamAttempt.where({ id: req.params.attemptId, examId: req.params.examId, userId: user.id }).first();
    if (!attempt) return res.status(404).json({ ...M.exam_exam_attempt_not_found });

    const rows = (await db.orm.public.Answer.where({ attemptId: attempt.id }).all()) as any[];
    // A re-mark names the questions to mark again; those are marked even if they
    // already carry a mark, so a student can ask for a second look.
    const only = Array.isArray(req.body?.only) ? req.body.only.slice(0, 100).map(String) : null;
    const written = rows.filter((row) => typeof row.textAnswer === "string" && row.textAnswer.trim()
      && (only ? only.includes(row.questionId) : row.gradingState !== "GRADED"));
    if (!written.length) return res.json({ graded: [] });

    const questions: any[] = [];
    for (const row of written) {
      const question = await db.orm.public.Question.where({ id: row.questionId }).first();
      if (question) questions.push(question);
    }
    const answers = new Map<string, string>(written.map((row) => [row.questionId, String(row.textAnswer)]));

    let graded: GradedAnswer[] = [];
    for (let round = 0; round < 2 && !graded.length; round += 1) {
      try {
        graded = await gradeBatch(questions, answers);
      } catch (error) {
        console.error("Written marking batch failed:", error instanceof Error ? error.message.slice(0, 160) : "unknown");
      }
    }
    if (!graded.length) {
      // One more try per answer, so a single hiccup does not cost the whole section.
      for (const question of questions) {
        try {
          graded.push(...await gradeBatch([question], answers));
        } catch (error) {
          console.error("Written marking single answer failed:", error instanceof Error ? error.message.slice(0, 160) : "unknown");
        }
      }
    }

    const results = [];
    for (const row of written) {
      const question = questions.find((item) => item.id === row.questionId);
      const marked = graded.find((item) => item.id === row.questionId);
      const points = pointsFor(question);
      if (!marked) {
        await db.orm.public.Answer.where({ id: row.id }).update({ gradingState: "NOT_FINAL", maxScore: points.length, missedPoints: points, feedback: null });
        results.push({ questionId: row.questionId, state: "not-final", awarded: null, maxScore: points.length, feedback: "This answer has not been marked yet. Check it against the points below yourself, or try marking again.", missed: points });
        continue;
      }
      const state = marked.confident ? "GRADED" : "NOT_FINAL";
      await db.orm.public.Answer.where({ id: row.id }).update({
        score: marked.awarded, maxScore: points.length, feedback: marked.feedback || null,
        gradingState: state, missedPoints: marked.missed,
      });
      results.push({ questionId: row.questionId, state: state === "GRADED" ? "graded" : "not-final", awarded: marked.awarded, maxScore: points.length, feedback: marked.feedback, hit: marked.hit, missed: marked.missed });
    }

    return res.json({ graded: results });
  } catch (error) {
    console.error("mark written answers", error);
    return res.status(500).json({ ...M.exam_could_not_mark_your_written });
  }
});

/** Save a typed answer. Marking happens separately, on submission. */
router.post("/:examId/:attemptId/answer-text", async (req, res) => {
  const user = await userFor(req);
  if (!user) return res.status(401).json({ ...M.exam_please_sign_in_to_answer });
  const { questionId, textAnswer } = req.body ?? {};
  if (typeof questionId !== "string" || !questionId.trim()) return res.status(400).json({ ...M.api_questionid_is_required });
  if (typeof textAnswer !== "string") return res.status(400).json({ ...M.exam_write_your_answer_first });
  try {
    const attempt = await db.orm.public.ExamAttempt.where({ id: req.params.attemptId, examId: req.params.examId, userId: user.id }).first();
    if (!attempt) return res.status(404).json({ ...M.exam_exam_attempt_not_found });
    if (attempt.status !== "IN_PROGRESS") return res.status(409).json({ ...M.exam_this_attempt_is_already_closed });
    const row = await db.orm.public.Answer.where({ attemptId: attempt.id, questionId }).first();
    if (!row) return res.status(400).json({ ...M.exam_question_is_not_part_of_2 });
    const text = textAnswer.slice(0, WRITTEN_MAX_CHARS);
    await db.orm.public.Answer.where({ id: (row as any).id }).update({
      textAnswer: text.trim() ? text : null,
      score: null, maxScore: null, feedback: null, missedPoints: null, gradingState: null,
      answeredAt: Temporal.Now.instant(),
    });
    return res.json({ saved: true, characters: text.length });
  } catch (error) {
    console.error("save written answer", error);
    return res.status(500).json({ ...M.exam_could_not_save_this_answer });
  }
});

/** Mark one answer again from the result screen. */
router.post("/:examId/:attemptId/answers/:answerId/remark", async (req, res) => {
  const user = await userFor(req);
  if (!user) return res.status(401).json({ ...M.exam_please_sign_in_to_mark });
  if (!studyAiEnabled()) return res.status(503).json({ ...M.exam_marking_is_not_available_right });
  if (!markingAllowed(user.id)) return res.status(429).json({ ...M.ai_you_ve_reached_the_short });
  try {
    const attempt = await db.orm.public.ExamAttempt.where({ id: req.params.attemptId, examId: req.params.examId, userId: user.id }).first();
    if (!attempt) return res.status(404).json({ ...M.exam_exam_attempt_not_found });
    const row = await db.orm.public.Answer.where({ id: req.params.answerId, attemptId: attempt.id }).first();
    if (!row || !(row as any).textAnswer) return res.status(404).json({ ...M.exam_that_written_answer_was_not });
    const question = await db.orm.public.Question.where({ id: (row as any).questionId }).first();
    if (!question) return res.status(404).json({ ...M.api_question_not_found });
    const points = pointsFor(question);
    const answers = new Map<string, string>([[(row as any).questionId, String((row as any).textAnswer)]]);

    let marked: GradedAnswer | undefined;
    for (let round = 0; round < 2 && !marked; round += 1) {
      try {
        marked = (await gradeBatch([question], answers))[0];
      } catch (error) {
        console.error("Re-marking failed:", error instanceof Error ? error.message.slice(0, 160) : "unknown");
      }
    }
    if (!marked) return res.status(503).json({ ...M.exam_marking_is_not_available_right_2 });

    const state = marked.confident ? "GRADED" : "NOT_FINAL";
    await db.orm.public.Answer.where({ id: (row as any).id }).update({
      score: marked.awarded, maxScore: points.length, feedback: marked.feedback || null,
      gradingState: state, missedPoints: marked.missed,
    });
    return res.json({ state: state === "GRADED" ? "graded" : "not-final", awarded: marked.awarded, maxScore: points.length, feedback: marked.feedback, hit: marked.hit, missed: marked.missed });
  } catch (error) {
    console.error("re-mark written answer", error);
    return res.status(500).json({ ...M.exam_could_not_mark_this_answer });
  }
});

export default router;

