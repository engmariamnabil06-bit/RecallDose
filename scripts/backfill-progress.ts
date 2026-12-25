/**
 * Backfill the progress rows that answers never wrote.
 *
 * Answers to questions with no subject used to be dropped before they reached
 * Progress: the mistake was recorded and the answer count was not. The fix in
 * server/progress/service.ts stops that happening from now on; this script
 * rebuilds what the old behaviour lost, from the answers that are still in the
 * table.
 *
 * It writes nothing unless it is told to. Both modes print the same report, so
 * a dry run is a preview of exactly what an apply would do.
 *
 *   DATABASE_URL=... npx tsx scripts/backfill-progress.ts            # dry run
 *   DATABASE_URL=... npx tsx scripts/backfill-progress.ts --apply    # write
 *
 * Safe to re-run: a row that exists is never touched, so a second run finds
 * nothing left to create. Run it twice and the second run is the proof.
 */
import { Temporal } from "@js-temporal/polyfill";
Object.assign(globalThis, { Temporal });
import { db } from "../server/db.js";
import {
  planBackfill,
  totalsByUser,
  type AnswerInput,
  type ProgressInput,
  type QuestionInput,
} from "../server/progress/backfill.js";

const APPLY = process.argv.includes("--apply");
const short = (id: string) => id.slice(0, 8);
const label = (row: { subject: string; topic: string | null }) =>
  row.topic ? `${row.subject} / ${row.topic}` : row.subject;

async function readState() {
  const answers = (await db.orm.public.Answer.all()) as Array<{
    id: string;
    questionId: string;
    recallSessionId: string | null;
    attemptId: string | null;
    isCorrect: boolean | null;
    answeredAt: Date;
  }>;
  const questions = (await db.orm.public.Question.all()) as Array<{
    id: string;
    subject: string | null;
    topic: string | null;
  }>;
  const sessions = (await db.orm.public.RecallSession.all()) as Array<{ id: string; userId: string }>;
  const attempts = (await db.orm.public.ExamAttempt.all()) as Array<{ id: string; userId: string }>;
  const progress = (await db.orm.public.Progress.all()) as Array<{
    id: string;
    userId: string;
    subject: string;
    topic: string | null;
    questionsSeen: number;
    questionsSolved: number;
    correctAnswers: number;
    wrongAnswers: number;
  }>;

  const input = {
    answers: answers as AnswerInput[],
    questions: questions as QuestionInput[],
    recallSessionUser: new Map(sessions.map((row) => [row.id, row.userId])),
    attemptUser: new Map(attempts.map((row) => [row.id, row.userId])),
    progress: progress as ProgressInput[],
  };

  return { input, answers, progress };
}

function report(plan: ReturnType<typeof planBackfill>, progress: ProgressInput[], answers: number, pass: string) {
  console.log("");
  console.log(`== ${pass} ==`);
  console.log(`answers in the table: ${answers}`);
  console.log(`answers that can be placed on a progress row: ${plan.attributedAnswers}`);
  console.log(`skipped: ${plan.skipped.ungraded} ungraded, ${plan.skipped.noQuestion} with no question, ${plan.skipped.noOwner} with no owner`);
  console.log(`progress rows already there: ${progress.length}`);
  console.log(`progress rows to create: ${plan.create.length}`);

  if (plan.create.length) {
    console.log("");
    console.log("rows to create:");
    for (const row of plan.create) {
      console.log(
        `  student ${short(row.userId)}  ${label(row)}  answers ${row.questionsSolved}  correct ${row.correctAnswers}  wrong ${row.wrongAnswers}  accuracy ${row.accuracy}%`
      );
    }
  }

  if (plan.mismatched.length) {
    console.log("");
    console.log(`rows that already exist but disagree with the answers (left alone): ${plan.mismatched.length}`);
    for (const row of plan.mismatched.slice(0, 20)) {
      console.log(
        `  student ${short(row.userId)}  ${label(row)}  stored ${row.stored.questionsSolved} answers / ${row.stored.wrongAnswers} wrong, answers say ${row.derived.questionsSolved} / ${row.derived.wrongAnswers}`
      );
    }
    if (plan.mismatched.length > 20) console.log(`  ... and ${plan.mismatched.length - 20} more`);
  }

  const totals = totalsByUser(progress, plan.create);
  const touched = [...totals.entries()].filter(([, value]) => value.after.rows !== value.before.rows);
  if (touched.length) {
    console.log("");
    console.log("what each student's totals would read:");
    for (const [userId, value] of touched) {
      console.log(
        `  student ${short(userId)}  ${value.before.rows} rows / ${value.before.solved} answers  ->  ${value.after.rows} rows / ${value.after.solved} answers`
      );
    }
  }
}

async function main() {
  if (!process.env.DATABASE_URL) {
    console.error("No DATABASE_URL in the environment, so there is no database to read.");
    console.error("Nothing was read and nothing was written.");
    process.exit(1);
  }
  await db.connect();

  const before = await readState();
  const plan = planBackfill(before.input);
  report(plan, before.progress, before.answers.length, APPLY ? "dry run, before writing" : "dry run, nothing written");

  if (!APPLY) {
    console.log("");
    console.log("Nothing written. Run the same command with --apply to create these rows.");
    return;
  }

  let created = 0;
  for (const row of plan.create) {
    await db.orm.public.Progress.create({
      userId: row.userId,
      subject: row.subject,
      topic: row.topic,
      questionsSeen: row.questionsSeen,
      questionsSolved: row.questionsSolved,
      correctAnswers: row.correctAnswers,
      wrongAnswers: row.wrongAnswers,
      accuracy: row.accuracy,
      studyTime: 0,
      lastActivityAt: row.lastActivityAt,
    });
    created += 1;
  }
  console.log("");
  console.log(`created ${created} progress rows`);

  // The proof of idempotency: read the database again and plan the same work.
  const after = await readState();
  const second = planBackfill(after.input);
  report(second, after.progress, after.answers.length, "re-read after writing");
  console.log("");
  console.log(
    second.create.length === 0
      ? "second pass has nothing to create: a re-run is safe"
      : `second pass still wants ${second.create.length} rows: stop and look before running again`
  );
}

main()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error("backfill failed:", error);
    process.exit(1);
  });
