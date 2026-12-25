/**
 * Fixture check for the progress backfill plan.
 *
 * This exercises the planning logic without a database: the case it mirrors is
 * a student with fourteen recorded mistakes, no progress rows, and answers that
 * carry no subject. Run it with
 *
 *   npx tsx scripts/backfill-progress.selftest.ts
 *
 * Exit code 0 means every case passed.
 */
import { planBackfill, type BackfillInput, type PlannedRow } from "../server/progress/backfill.js";

let failures = 0;
function check(name: string, ok: boolean, detail = "") {
  if (!ok) failures += 1;
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? ` - ${detail}` : ""}`);
}

const at = (day: number) => new Date(Date.UTC(2026, 0, day, 9, 0, 0));

// --- the case she is in -----------------------------------------------------
// Fourteen wrong answers on questions that carry no subject, and no progress
// rows at all: the mistake count is fourteen and the answer count is zero.
const unfiled = Array.from({ length: 14 }, (_, index) => ({
  id: `q-unfiled-${index}`,
  subject: null as string | null,
  topic: null as string | null,
}));

const answers: BackfillInput["answers"] = unfiled.map((question, index) => ({
  id: `a-unfiled-${index}`,
  questionId: question.id,
  recallSessionId: `s-${index}`,
  attemptId: null,
  isCorrect: false,
  answeredAt: at(index + 1),
}));

const recallSessionUser = new Map(answers.map((answer) => [answer.recallSessionId!, "u1"]));
const attemptUser = new Map<string, string>();

// A subject that already has a correct row is left exactly as it is.
answers.push(
  { id: "a-phys-1", questionId: "q-phys-1", recallSessionId: "s-phys-1", attemptId: null, isCorrect: true, answeredAt: at(20) },
  { id: "a-phys-2", questionId: "q-phys-2", recallSessionId: "s-phys-2", attemptId: null, isCorrect: true, answeredAt: at(21) }
);
recallSessionUser.set("s-phys-1", "u1");
recallSessionUser.set("s-phys-2", "u1");

// A question with a blank subject belongs in the General bucket, keeping its topic.
answers.push({
  id: "a-renal-1",
  questionId: "q-renal-1",
  recallSessionId: null,
  attemptId: "attempt-1",
  isCorrect: false,
  answeredAt: at(22),
});
attemptUser.set("attempt-1", "u2");

// Answers that cannot be placed: ungraded, question gone, no owner.
answers.push(
  { id: "a-ungraded", questionId: "q-phys-1", recallSessionId: "s-phys-1", attemptId: null, isCorrect: null, answeredAt: at(23) },
  { id: "a-noquestion", questionId: "q-missing", recallSessionId: "s-phys-1", attemptId: null, isCorrect: true, answeredAt: at(24) },
  { id: "a-noowner", questionId: "q-phys-1", recallSessionId: null, attemptId: null, isCorrect: true, answeredAt: at(25) }
);

const questions: BackfillInput["questions"] = [
  ...unfiled,
  { id: "q-phys-1", subject: "Physiology", topic: "Cardiac" },
  { id: "q-phys-2", subject: "Physiology", topic: "Cardiac" },
  { id: "q-renal-1", subject: "   ", topic: "Renal" },
];

const progress: BackfillInput["progress"] = [
  {
    id: "p-1",
    userId: "u1",
    subject: "Physiology",
    topic: "Cardiac",
    questionsSeen: 2,
    questionsSolved: 2,
    correctAnswers: 2,
    wrongAnswers: 0,
  },
  // A row that disagrees with the answers: reported, never overwritten.
  {
    id: "p-2",
    userId: "u3",
    subject: "Anatomy",
    topic: "Upper limb",
    questionsSeen: 9,
    questionsSolved: 9,
    correctAnswers: 4,
    wrongAnswers: 5,
  },
];

answers.push({
  id: "a-anat-1",
  questionId: "q-anat-1",
  recallSessionId: "s-anat-1",
  attemptId: null,
  isCorrect: true,
  answeredAt: at(26),
});
recallSessionUser.set("s-anat-1", "u3");
questions.push({ id: "q-anat-1", subject: "Anatomy", topic: "Upper limb" });

const input: BackfillInput = { answers, questions, recallSessionUser, attemptUser, progress };
const plan = planBackfill(input);

const general = plan.create.find((row: PlannedRow) => row.userId === "u1" && row.subject === "General");
check("the fourteen unfiled answers produce one General row", Boolean(general));
check("that row carries fourteen answers", general?.questionsSolved === 14, String(general?.questionsSolved));
check("that row carries fourteen wrong answers", general?.wrongAnswers === 14, String(general?.wrongAnswers));
check("that row carries no correct answers", general?.correctAnswers === 0, String(general?.correctAnswers));
check("that row reads 0% accuracy", general?.accuracy === 0, String(general?.accuracy));
check("that row keeps the newest answer date", general?.lastActivityAt.getTime() === at(14).getTime(), String(general?.lastActivityAt?.toISOString()));

check("exactly two rows are planned", plan.create.length === 2, JSON.stringify(plan.create.map((row) => `${row.userId}:${row.subject}/${row.topic}`)));

const renal = plan.create.find((row) => row.userId === "u2");
check("a blank subject lands in General and keeps its topic", renal?.subject === "General" && renal?.topic === "Renal", `${renal?.subject}/${renal?.topic}`);

check("the row that already matches is not recreated", !plan.create.some((row) => row.userId === "u1" && row.subject === "Physiology"));
check("a row that disagrees is reported, not rewritten", plan.mismatched.length === 1 && plan.mismatched[0].userId === "u3", JSON.stringify(plan.mismatched));
check("nothing is written for the disagreeing row", !plan.create.some((row) => row.userId === "u3"));

check("ungraded answers are skipped", plan.skipped.ungraded === 1, String(plan.skipped.ungraded));
check("answers with no question are skipped", plan.skipped.noQuestion === 1, String(plan.skipped.noQuestion));
check("answers with no owner are skipped", plan.skipped.noOwner === 1, String(plan.skipped.noOwner));
check("every placeable answer is counted once", plan.attributedAnswers === 18, String(plan.attributedAnswers));

// --- idempotency ------------------------------------------------------------
// Apply the plan in memory, then plan again: a re-run must find nothing to do.
const applied: BackfillInput = {
  ...input,
  progress: [
    ...progress,
    ...plan.create.map((row, index) => ({
      id: `created-${index}`,
      userId: row.userId,
      subject: row.subject,
      topic: row.topic,
      questionsSeen: row.questionsSeen,
      questionsSolved: row.questionsSolved,
      correctAnswers: row.correctAnswers,
      wrongAnswers: row.wrongAnswers,
    })),
  ],
};
const second = planBackfill(applied);
check("a second pass creates nothing", second.create.length === 0, String(second.create.length));

// The database will not hold two rows for the same student, subject and topic.
const keys = applied.progress.map((row) => `${row.userId}|${row.subject}|${row.topic ?? ""}`);
check("no duplicate student/subject/topic rows", new Set(keys).size === keys.length);

console.log("");
console.log(failures === 0 ? "all cases passed" : `${failures} case(s) failed`);
process.exit(failures === 0 ? 0 : 1);
