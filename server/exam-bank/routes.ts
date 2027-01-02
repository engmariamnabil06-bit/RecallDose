/**
 * The exam bank's HTTP surface: browse, read a paper, contribute, generate.
 *
 * Reading the bank is for everyone who is signed in: a student browses it and
 * sits its papers. Writing it is not. The two endpoints that put a paper into
 * the bank - /contribute and /generate - answer only an ADMIN, so no student's
 * keyboard and no student's click can add a question to what everyone else
 * reads. A student's own practice questions are written elsewhere, from the
 * material they uploaded.
 *
 * Nothing here is a copy of a real paper. Browsing returns what exists, with a
 * provenance line on every question and an honest "format not verified" where
 * nobody has confirmed a faculty's paper structure. A contribution is saved for
 * review rather than published straight away, because the bank's whole claim is
 * that every question says where it came from.
 */
import { Router, type Request } from "express";
import M from "../messages.js";
import { db } from "../db.js";
import { getSessionUser } from "../auth/sessionUser.js";
import { callGemini, parseGeneratedSet, questionSetProblem, studyAiEnabled } from "../ai/study-ai.js";
import {
  MAX_GENERATED_QUESTIONS,
  buildTaxonomy,
  filterPapers,
  humanDescription,
  kindFromToken,
  provenanceLabel,
  provenanceToken,
  publishedPapers,
  readBankMeta,
  scopePapersForStudent,
  validateContribution,
  type BankMeta,
} from "./service.js";
import { SUBJECT_SUGGESTIONS, UNIVERSITIES, YEARS } from "./taxonomy.js";

const router = Router();

function tokenFrom(req: Request): string | null {
  const cookie = req.headers.cookie?.split(";").find((part) => part.trim().startsWith("session="));
  if (!cookie) return null;
  try { return decodeURIComponent(cookie.trim().slice("session=".length)); } catch { return null; }
}

async function userFor(req: Request) {
  const token = tokenFrom(req);
  return token ? await getSessionUser(token) : null;
}

/** The faculty and year the signed-in student is in, or an admin who sees all. */
async function scopeFor(req: Request) {
  const user = await userFor(req);
  if (!user) return { faculty: "", year: "", isAdmin: false, signedIn: false };
  const profile = await db.orm.public.Profile.where({ userId: user.id }).first().catch(() => null);
  return {
    faculty: String((profile as any)?.faculty ?? ""),
    year: String((profile as any)?.year ?? ""),
    isAdmin: user.role === "ADMIN",
    signedIn: true,
  };
}

/** What the page needs to open on the student's own year and to explain an empty list. */
function scopeView(scope: { faculty: string; year: string; signedIn: boolean }) {
  return { faculty: scope.faculty, year: scope.year, signedIn: scope.signedIn };
}

function paperView(paper: Awaited<ReturnType<typeof publishedPapers>>[number]) {
  return {
    id: paper.id,
    title: paper.title,
    university: paper.university,
    year: paper.year,
    subject: paper.subject,
    description: paper.description,
    questionCount: paper.questionCount,
    durationMinutes: paper.durationMinutes,
    contributedAt: paper.contributedAt,
    provenance: {
      kind: paper.provenance.kind,
      label: provenanceLabel(paper.provenance, paper.university, paper.subject),
      formatVerified: paper.provenance.formatVerified,
      formatNote: paper.provenance.formatVerified ? (paper.provenance.formatNote ?? null) : null,
      sourceYear: paper.provenance.sourceYear ?? null,
    },
  };
}

/**
 * The three lists the page opens with.
 *
 * The counts are of papers that exist, so an empty university is an empty
 * dropdown entry rather than a promise. The full university list still comes
 * back, because a student at a university with nothing contributed yet needs to
 * see it in the picker to be able to add the first paper.
 */
router.get("/", async (req, res) => {
  try {
    const scope = await scopeFor(req);
    const papers = scopePapersForStudent(await publishedPapers(), scope);
    return res.json({
      taxonomy: buildTaxonomy(papers),
      universities: UNIVERSITIES,
      years: YEARS,
      subjectSuggestions: SUBJECT_SUGGESTIONS,
      scope: scopeView(scope),
      totals: { papers: papers.length, questions: papers.reduce((sum, paper) => sum + paper.questionCount, 0) },
    });
  } catch (error) {
    console.error("exam bank index", error);
    return res.status(500).json({ ...M.exam_bank_could_not_load });
  }
});

/** The papers that match the three choices. An empty result is an answer. */
router.get("/papers", async (req, res) => {
  try {
    const scope = await scopeFor(req);
    const papers = filterPapers(scopePapersForStudent(await publishedPapers(), scope), {
      university: String(req.query.university ?? ""),
      year: String(req.query.year ?? ""),
      subject: String(req.query.subject ?? ""),
    });
    return res.json({ papers: papers.map(paperView), scope: scopeView(scope) });
  } catch (error) {
    console.error("exam bank papers", error);
    return res.status(500).json({ ...M.exam_bank_could_not_load });
  }
});

/** One paper's questions, as a student reads them: no answers in the payload. */
router.get("/papers/:examId", async (req, res) => {
  try {
    const exam = await db.orm.public.Exam.where({ id: req.params.examId }).first();
    if (!exam) return res.status(404).json({ ...M.exam_bank_paper_not_found });
    const meta = readBankMeta(exam as any);
    if (!meta) return res.status(404).json({ ...M.exam_bank_paper_not_found });
    const isOwner = meta.contributorId ? Boolean(await userFor(req).then((user) => user && user.id === meta.contributorId)) : false;
    if ((exam as any).status !== "PUBLISHED" && !isOwner) return res.status(404).json({ ...M.exam_bank_paper_not_found });

    const links = (await db.orm.public.ExamQuestion.where({ examId: exam.id }).all()) as any[];
    links.sort((a, b) => Number(a.questionOrder) - Number(b.questionOrder));
    const university = String((exam as any).faculty ?? "");
    const subject = String((exam as any).subject ?? "");
    const questions = [];
    for (const link of links) {
      const question = (await db.orm.public.Question.where({ id: link.questionId }).first()) as any;
      if (!question || question.isActive === false) continue;
      const options = (await db.orm.public.QuestionOption.where({ questionId: question.id }).all()) as any[];
      options.sort((a, b) => Number(a.optionOrder) - Number(b.optionOrder));
      questions.push({
        id: question.id,
        stem: question.text,
        options: options.map((option) => ({ id: option.id, text: option.text })),
        topic: question.topic ?? null,
        difficulty: question.difficulty ?? null,
        // The label is stored on the question itself, so it survives even if the
        // paper's own row is edited later.
        provenanceLabel: String(question.sourceTitle ?? "").trim() || provenanceLabel(meta, university, subject),
        provenanceKind: kindFromToken(question.sourceReference) ?? meta.kind,
      });
    }
    return res.json({
      paper: {
        ...paperView({
          id: exam.id,
          title: String((exam as any).title ?? ""),
          university,
          faculty: String((exam as any).block ?? ""),
          year: String((exam as any).year ?? ""),
          subject,
          provenance: meta,
          description: humanDescription((exam as any).description),
          questionCount: questions.length,
          durationMinutes: meta.formatVerified ? ((exam as any).durationMinutes ?? null) : null,
          contributedAt: new Date(String((exam as any).createdAt)).toISOString(),
          contributorId: meta.contributorId ?? null,
        }),
        status: (exam as any).status,
      },
      questions,
      // Said out loud, on the payload, so no client has to remember the rule.
      formatNotice: meta.formatVerified
        ? (meta.formatNote ?? "")
        : "This faculty's paper format has not been verified here, so the bank shows no timing and no structure for it.",
    });
  } catch (error) {
    console.error("exam bank paper", error);
    return res.status(500).json({ ...M.exam_bank_could_not_load });
  }
});

/** What this student has contributed, including papers still waiting for review. */
router.get("/mine", async (req, res) => {
  const user = await userFor(req);
  if (!user) return res.status(401).json({ ...M.exam_bank_please_sign_in });
  try {
    const exams = (await db.orm.public.Exam.all()) as any[];
    const mine = [];
    for (const exam of exams) {
      const meta = readBankMeta(exam);
      if (!meta || meta.contributorId !== user.id) continue;
      const links = (await db.orm.public.ExamQuestion.where({ examId: exam.id }).all()) as any[];
      mine.push({
        id: exam.id,
        title: exam.title,
        university: String(exam.faculty ?? ""),
        year: String(exam.year ?? ""),
        subject: String(exam.subject ?? ""),
        status: exam.status,
        questionCount: links.length,
        contributedAt: new Date(String(exam.createdAt)).toISOString(),
        provenance: { kind: meta.kind, label: provenanceLabel(meta, String(exam.faculty ?? ""), String(exam.subject ?? "")) },
      });
    }
    return res.json({ papers: mine.sort((a, b) => b.contributedAt.localeCompare(a.contributedAt)) });
  } catch (error) {
    console.error("exam bank mine", error);
    return res.status(500).json({ ...M.exam_bank_could_not_load });
  }
});

/**
 * A contributed paper is written, not copied.
 *
 * It is saved as a draft: the questions are approved individually so a reviewer
 * can publish the paper with the existing admin screen, but nothing reaches the
 * bank until someone does. The contributor's own label is stored verbatim,
 * because "a 3rd-year student" is the honest provenance, not "student".
 */
router.post("/contribute", async (req, res) => {
  const user = await userFor(req);
  if (!user) return res.status(401).json({ ...M.exam_bank_please_sign_in });
  if (user.role !== "ADMIN") return res.status(403).json({ ...M.exam_bank_admin_only });

  const checked = validateContribution(req.body);
  if (!checked.ok) return res.status(400).json({ ...M.exam_bank_check_the_form, message: checked.problem, code: "exam_bank.check_the_form" });
  const contribution = checked.value;

  try {
    const meta: BankMeta = {
      kind: contribution.kind,
      sourceYear: contribution.sourceYear,
      contributorLabel: contribution.contributorLabel,
      contributorId: user.id,
      formatVerified: Boolean(contribution.formatVerified),
      formatNote: contribution.formatNote ?? null,
      hasAnswerKey: contribution.hasAnswerKey,
    };
    const university = contribution.university;
    const title = contribution.title
      || `${university} · Year ${contribution.year} · ${contribution.subject}${contribution.sourceYear ? ` · ${contribution.sourceYear}` : ""}`;
    const sentence = contribution.kind === "teacher"
      ? `A paper for ${contribution.subject} written by a teacher${contribution.contributorLabel ? ` (${contribution.contributorLabel})` : ""} at ${university}.`
      : `A ${contribution.subject} paper written up by ${contribution.contributorLabel || "a student"} at ${university}${contribution.sourceYear ? ` from the ${contribution.sourceYear} sitting` : ""}. The questions were typed by hand, not copied from the paper.`;

    const exam = await db.orm.public.Exam.create({
      title,
      description: `${sentence}\n\n[[bank:${JSON.stringify(meta)}]]`,
      subject: contribution.subject,
      faculty: university,
      year: contribution.year,
      status: "DRAFT",
    } as any);

    const label = provenanceLabel(meta, university, contribution.subject);
    let order = 0;
    for (const item of contribution.questions) {
      const question = await db.orm.public.Question.create({
        text: item.stem,
        explanation: item.explanation ?? null,
        type: "SINGLE_CHOICE",
        difficulty: "MEDIUM",
        subject: contribution.subject,
        topic: item.topic ?? contribution.subject,
        faculty: university,
        year: contribution.year,
        sourceTitle: label,
        sourceReference: provenanceToken(meta),
        reviewStatus: "APPROVED",
        isActive: true,
      } as any);
      for (const [index, option] of item.options.entries()) {
        await db.orm.public.QuestionOption.create({
          questionId: question.id,
          text: option,
          isCorrect: index === item.correctIndex,
          optionOrder: index,
        } as any);
      }
      order += 1;
      await db.orm.public.ExamQuestion.create({ examId: exam.id, questionId: question.id, questionOrder: order } as any);
    }

    return res.status(201).json({
      paper: { id: exam.id, title, status: "DRAFT", questionCount: contribution.questions.length },
      notice: "Saved. A reviewer publishes it before it appears in the bank for everyone else.",
    });
  } catch (error) {
    console.error("exam bank contribute", error);
    return res.status(500).json({ ...M.exam_bank_could_not_save });
  }
});

/**
 * Practice questions written for a subject, not a copy of a faculty's paper.
 *
 * The generation prompt is explicit about what it is: single-best-answer
 * practice for a subject and year, with no claim to reproduce how that faculty
 * sets its paper. The stored paper says "format not verified", so nothing on the
 * page can be mistaken for the real thing.
 */
router.post("/generate", async (req, res) => {
  const user = await userFor(req);
  if (!user) return res.status(401).json({ ...M.exam_bank_please_sign_in });
  if (user.role !== "ADMIN") return res.status(403).json({ ...M.exam_bank_admin_only });
  if (!studyAiEnabled()) return res.status(503).json({ ...M.exam_bank_generation_unavailable });

  const university = String(req.body?.university ?? "").trim().slice(0, 120);
  const year = String(req.body?.year ?? "").trim();
  const subject = String(req.body?.subject ?? "").trim().slice(0, 80);
  const count = Math.max(3, Math.min(MAX_GENERATED_QUESTIONS, Number(req.body?.count) || 6));
  const topic = String(req.body?.topic ?? "").trim().slice(0, 160);
  if (!university || !/^[1-6]$/.test(year) || !subject) {
    return res.status(400).json({ ...M.exam_bank_check_the_form, message: "Choose a university, a year and a subject first.", code: "exam_bank.check_the_form" });
  }

  try {
    const instruction = `Write ${count} single-best-answer practice questions for ${subject}, year ${year} of a medical programme in Egypt${topic ? `, focused on ${topic}` : ""}.
These are practice questions written for a student who wants more of this subject. They are NOT a reproduction of any faculty's real paper and must not be presented as one.
Use standard ${subject} content at the level a ${year}-year medical student is examined on.
Each question has exactly four options with one correct answer, and an explanation of why the answer is right and why the likely wrong answer is wrong.
Return JSON: {"questions":[{"stem":"","options":["","","",""],"correctIndex":0,"explanation":""}]}`;
    const result = await callGemini({ surface: "question-generation", json: true, instruction, material: `${subject}, year ${year}${topic ? `, ${topic}` : ""}` });
    const set = parseGeneratedSet(result.text);
    const problem = set ? questionSetProblem(set) : "the answer could not be read";
    if (!set || problem) return res.status(502).json({ ...M.exam_bank_generation_failed });

    const meta: BankMeta = {
      kind: "ai",
      contributorId: null,
      contributorLabel: null,
      sourceYear: null,
      formatVerified: false,
      formatNote: null,
      hasAnswerKey: true,
    };
    const title = `${university} · Year ${year} · ${subject} · practice questions${topic ? ` (${topic})` : ""}`;
    const sentence = `Practice questions written for ${subject} at ${university}, year ${year}. They are generated practice, not a past paper and not a copy of one.`;

    const exam = await db.orm.public.Exam.create({
      title,
      description: `${sentence}\n\n[[bank:${JSON.stringify(meta)}]]`,
      subject,
      faculty: university,
      year,
      status: "PUBLISHED",
    } as any);

    const label = provenanceLabel(meta, university, subject);
    let order = 0;
    for (const item of (set.questions ?? []).slice(0, count)) {
      const question = await db.orm.public.Question.create({
        text: String(item.stem ?? "").slice(0, 2000),
        explanation: item.explanation ? String(item.explanation).slice(0, 4000) : null,
        type: "SINGLE_CHOICE",
        difficulty: "MEDIUM",
        subject,
        topic: topic || subject,
        faculty: university,
        year,
        sourceTitle: label,
        sourceReference: provenanceToken(meta),
        reviewStatus: "APPROVED",
        isActive: true,
      } as any);
      for (const [index, option] of (item.options ?? []).entries()) {
        await db.orm.public.QuestionOption.create({
          questionId: question.id,
          text: String(option).slice(0, 600),
          isCorrect: index === item.correctIndex,
          optionOrder: index,
        } as any);
      }
      order += 1;
      await db.orm.public.ExamQuestion.create({ examId: exam.id, questionId: question.id, questionOrder: order } as any);
    }

    return res.status(201).json({
      paper: { id: exam.id, title, status: "PUBLISHED", questionCount: order },
      notice: "Practice questions added to the bank, labelled as generated practice.",
    });
  } catch (error) {
    const reason = error instanceof Error ? error.message : "unknown error";
    console.error("exam bank generate", reason);
    if (reason === "AI_QUOTA_EXHAUSTED") return res.status(429).json({ ...M.exam_bank_generation_quota, retryable: true });
    return res.status(502).json({ ...M.exam_bank_generation_failed });
  }
});

export default router;
