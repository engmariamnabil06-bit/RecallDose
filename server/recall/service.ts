import { Temporal } from "@js-temporal/polyfill";
import { db } from "../db.js";
import { MISTAKE_COLUMNS, PROFILE_COLUMNS, QUESTION_COLUMNS } from "../db-columns.js";

const DEFAULT_QUESTION_COUNT = 5;
const MAX_QUESTION_COUNT = 10;

type CreateRecallSessionOptions = {
  dailyDoseId?: string | null;
  /** A faculty chosen for this session, usually from the faculty step. */
  facultyName?: string | null;
  /**
   * Save the chosen faculty on the profile. Set only when the student picked
   * it themselves, so the choice carries into the next session instead of
   * being asked again.
   */
  rememberFaculty?: boolean;
  /** Optional curriculum block, so a student can practise a single block. */
  block?: string | null;
};

async function buildSessionResponse(
  session: any,
  selectedQuestions: any[]
) {
  const savedAnswers =
    await db.orm.public.Answer
      .where({ recallSessionId: session.id })
      .all();

  const answeredQuestionIds = new Set(
    savedAnswers.map((answer) => answer.questionId)
  );

  return {
    session: {
      id: session.id,
      status: session.status,
      totalQuestions: selectedQuestions.length,
      startedAt: session.startedAt,
      dailyDoseId: session.dailyDoseId,
    },

    questions: await Promise.all(
      selectedQuestions.map(
        async (question, index) => {
          const options =
            await db.orm.public.QuestionOption
              .where({
                questionId: question.id,
              })
              .all();

          return {
            id: question.id,
            order: index + 1,
            text: question.text,
            type: question.type,
            difficulty: question.difficulty,
            subject: question.subject,
            topic: question.topic,
            answered: answeredQuestionIds.has(question.id),
            options: options
              .sort(
                (a, b) =>
                  a.optionOrder -
                  b.optionOrder
              )
              .map((option) => ({
                id: option.id,
                text: option.text,
              })),
          };
        }
      )
    ),
  };
}

export async function createRecallSession(
  userId: string,
  requestedCount = DEFAULT_QUESTION_COUNT,
  options: CreateRecallSessionOptions = {}
) {
  const now = Temporal.Now.instant();

  let dailyDose: any = null;

  // 1. Validate Daily Dose if this is a Daily Dose session.
  if (options.dailyDoseId) {
    const dose =
      await db.orm.public.DailyDose
        .where({
          id: options.dailyDoseId,
        })
        .first();

    if (!dose) {
      throw new Error("Daily Dose not found");
    }

    if (dose.userId !== userId) {
      throw new Error(
        "You are not allowed to use this Daily Dose"
      );
    }

    if (dose.status === "COMPLETED") {
      throw new Error(
        "This Daily Dose is already completed"
      );
    }

    dailyDose = dose;

    // 2. Idempotency protection:
    // If this Daily Dose already has an active Recall Session,
    // return that session instead of creating a duplicate.
    const existingSession =
      await db.orm.public.RecallSession
        .where({
          dailyDoseId: dose.id,
          status: "IN_PROGRESS",
        })
        .first();

    if (existingSession) {
      const existingSessionQuestions =
        await db.orm.public.RecallSessionQuestion
          .where({
            sessionId: existingSession.id,
          })
          .all();

      const questionIds =
        existingSessionQuestions
          .sort(
            (a, b) => a.order - b.order
          )
          .map(
            (item) => item.questionId
          );

      const existingQuestions =
        await Promise.all(
          questionIds.map(
            async (questionId) =>
              await db.orm.public.Question.select(...QUESTION_COLUMNS)
                .where({
                  id: questionId,
                })
                .first()
          )
        );

      const validQuestions =
        existingQuestions.filter(
          (question) => question !== null
        );

      return buildSessionResponse(
        existingSession,
        validQuestions
      );
    }
  }

  // 3. Get the student's profile.
  const profile =
    await db.orm.public.Profile.select(...PROFILE_COLUMNS)
      .where({ userId })
      .first();

  if (!profile) {
    throw new Error(
      "Student profile not found"
    );
  }

  // 4. Find the faculty connected to the profile, unless this session asked
  // for another one. A student whose own faculty has no questions yet can sit
  // a session from a faculty that does, without their profile being rewritten.
  let facultyId = profile.facultyId;

  if (options.facultyName) {
    const chosen =
      await db.orm.public.Faculty
        .where({
          name: options.facultyName,
        })
        .first();

    if (chosen?.id) {
      facultyId = chosen.id;

      if (options.rememberFaculty) {
        await db.orm.public.Profile
          .where({ id: profile.id })
          .update({
            facultyId: chosen.id,
            faculty: chosen.name,
          });
      }
    }
  }

  if (!facultyId && profile.faculty) {
    const faculty =
      await db.orm.public.Faculty
        .where({
          name: profile.faculty,
        })
        .first();

    facultyId = faculty?.id ?? null;
  }

  if (!facultyId) {
    throw new Error(
      "Your profile needs a faculty before a recall session can start."
    );
  }

  // 5. Get active subjects for the student's faculty.
  const subjects =
    await db.orm.public.Subject
      .where({
        facultyId,
        isActive: true,
      })
      .all();

  if (subjects.length === 0) {
    throw new Error(
      "No academic subjects are available for your faculty yet"
    );
  }

  const subjectNames =
    subjects.map(
      (subject) => subject.name
    );

  // 6. Get active questions.
  const allQuestions =
    await db.orm.public.Question.select(...QUESTION_COLUMNS)
      .where({
        isActive: true,
      })
      .all();

  // A recall question is only usable when it can actually be answered: a
  // choice question with fewer than two options would reach the student as a
  // card with nothing to pick and a Check Answer button that never enables.
  // The option rows are read once and the usable ids kept, so a half-written
  // question cannot be selected even though it is active.
  const optionRows =
    await db.orm.public.QuestionOption
      .all();

  const optionsByQuestion =
    new Map<string, number>();

  for (const option of optionRows) {
    const questionId = String(option.questionId);
    optionsByQuestion.set(
      questionId,
      (optionsByQuestion.get(questionId) ?? 0) + 1
    );
  }

  let facultyQuestions =
    allQuestions.filter(
      (question) =>
        question.subject &&
        subjectNames.includes(
          question.subject
        ) &&
        (optionsByQuestion.get(String(question.id)) ?? 0) >= 2
    );

  // 6b. Optional curriculum block filter. The block column is part of the
  // runtime contract but not yet of the generated types, hence the cast.
  const blockFilter =
    typeof options.block === "string" && options.block.trim().length > 0
      ? options.block.trim()
      : null;

  if (blockFilter) {
    facultyQuestions = facultyQuestions.filter(
      (question: any) => question.block === blockFilter
    );

    if (facultyQuestions.length === 0) {
      throw new Error("No recall questions are available in that block yet");
    }
  }

  // 7. Restrict Daily Dose sessions to
  // their assigned subject/topic.
  if (dailyDose) {
    facultyQuestions =
      facultyQuestions.filter(
        (question) => {
          const sameSubject =
            !dailyDose.subject ||
            question.subject ===
              dailyDose.subject;

          const sameTopic =
            !dailyDose.topic ||
            question.topic ===
              dailyDose.topic;

          return (
            sameSubject &&
            sameTopic
          );
        }
      );

    if (
      facultyQuestions.length === 0
    ) {
      throw new Error(
        "No recall questions are available for this Daily Dose yet"
      );
    }
  }

  if (facultyQuestions.length === 0) {
    throw new Error(
      "No recall questions are available for your faculty yet"
    );
  }

  // 8. Get unresolved mistakes.
  const previousMistakes =
    await db.orm.public.Mistake.select(...MISTAKE_COLUMNS)
      .where({
        userId,
      })
      .all();

  const mistakeQuestionIds =
    new Set(
      previousMistakes
        .filter(
          (mistake) =>
            !mistake.resolved
        )
        .map(
          (mistake) =>
            mistake.questionId
        )
    );

  // 9. Prioritize unresolved mistakes.
  const prioritizedQuestions =
    [...facultyQuestions].sort(
      (a, b) => {
        const aPriority =
          mistakeQuestionIds.has(
            a.id
          )
            ? 1
            : 0;

        const bPriority =
          mistakeQuestionIds.has(
            b.id
          )
            ? 1
            : 0;

        return (
          bPriority - aPriority
        );
      }
    );

  // 10. Daily Dose target controls
  // the session size.
  const doseTarget =
    dailyDose?.targetCount ?? null;

  const requestedQuestionCount =
    dailyDose
      ? doseTarget ??
        requestedCount
      : requestedCount;

  const questionCount =
    Math.min(
      Math.max(
        requestedQuestionCount,
        1
      ),
      MAX_QUESTION_COUNT
    );

  const selectedQuestions =
    prioritizedQuestions.slice(
      0,
      Math.min(
        questionCount,
        prioritizedQuestions.length
      )
    );

  if (
    selectedQuestions.length === 0
  ) {
    throw new Error(
      "No questions are available for this recall session"
    );
  }

  // 11. Create the Recall Session.
  const session =
    await db.orm.public.RecallSession.create(
      {
        userId,
        dailyDoseId:
          dailyDose?.id ?? null,
        status: "IN_PROGRESS",
        totalQuestions:
          selectedQuestions.length,
        correctAnswers: 0,
        wrongAnswers: 0,
        skippedAnswers: 0,
        startedAt: now,
        createdAt: now,
      }
    );

  // 12. Move Daily Dose to IN_PROGRESS.
  if (dailyDose) {
    await db.orm.public.DailyDose
      .where({
        id: dailyDose.id,
      })
      .update({
        status: "IN_PROGRESS",
        updatedAt: now,
      });
  }

  // 13. Attach questions.
  for (
    let index = 0;
    index <
    selectedQuestions.length;
    index++
  ) {
    await db.orm.public
      .RecallSessionQuestion.create(
        {
          sessionId:
            session.id,
          questionId:
            selectedQuestions[index].id,
          order: index + 1,
          createdAt: now,
        }
      );
  }

  // 14. Return the session.
  return buildSessionResponse(
    session,
    selectedQuestions
  );
}


/**
 * Which faculties can actually start a recall session right now, and how many
 * usable questions each one holds.
 *
 * A question is usable when it is active, its subject belongs to that faculty's
 * active subjects, and it has at least two options. Computed from the data so
 * the empty state never names a faculty that has nothing, and never promises a
 * number the bank does not hold.
 */
export async function recallAvailability() {
  const [faculties, subjects, questions, optionRows] =
    await Promise.all([
      db.orm.public.Faculty.all(),
      db.orm.public.Subject.where({ isActive: true }).all(),
      db.orm.public.Question.select(...QUESTION_COLUMNS).where({ isActive: true }).all(),
      db.orm.public.QuestionOption.all(),
    ]);

  const optionsByQuestion = new Map<string, number>();

  for (const option of optionRows) {
    const id = String(option.questionId);
    optionsByQuestion.set(id, (optionsByQuestion.get(id) ?? 0) + 1);
  }

  const available = (faculties as any[])
    .map((faculty) => {
      const names = (subjects as any[])
        .filter((subject) => subject.facultyId === faculty.id)
        .map((subject) => String(subject.name));

      const usable = (questions as any[]).filter(
        (question) =>
          question.subject &&
          names.includes(String(question.subject)) &&
          (optionsByQuestion.get(String(question.id)) ?? 0) >= 2
      );

      return {
        faculty: String(faculty.name),
        subjects: names,
        questions: usable.length,
      };
    })
    .filter((entry) => entry.questions > 0)
    .sort((a, b) => b.questions - a.questions);

  return available;
}


/**
 * The curriculum blocks that actually hold usable questions for one faculty.
 *
 * Defaults to the student's own faculty; a faculty name can be passed so the
 * same list is right when a session was started for another faculty.
 */
export async function recallBlocks(facultyName: string | null, userId: string) {
  const profile: any = await db.orm.public.Profile.select(...PROFILE_COLUMNS).where({ userId }).first();

  let facultyId = profile?.facultyId ?? null;

  if (facultyName) {
    const chosen: any = await db.orm.public.Faculty.where({ name: facultyName }).first();
    if (chosen?.id) facultyId = chosen.id;
  }

  if (!facultyId && profile?.faculty) {
    const own: any = await db.orm.public.Faculty.where({ name: profile.faculty }).first();
    facultyId = own?.id ?? null;
  }

  if (!facultyId) return { faculty: null, blocks: [] as { block: string; count: number }[] };

  const faculty: any = (await db.orm.public.Faculty.all()).find(
    (entry: any) => entry.id === facultyId
  );

  const subjects = await db.orm.public.Subject.where({ facultyId, isActive: true }).all();
  const names = (subjects as any[]).map((subject) => String(subject.name));

  const questions = await db.orm.public.Question.select(...QUESTION_COLUMNS).where({ isActive: true }).all();
  const optionRows = await db.orm.public.QuestionOption.all();

  const optionCount = new Map<string, number>();
  for (const option of optionRows) {
    const id = String(option.questionId);
    optionCount.set(id, (optionCount.get(id) ?? 0) + 1);
  }

  const counts = new Map<string, number>();

  for (const question of questions as any[]) {
    if (!question.subject || !names.includes(String(question.subject))) continue;
    if ((optionCount.get(String(question.id)) ?? 0) < 2) continue;
    const block = String(question.block ?? "").trim();
    if (!block) continue;
    counts.set(block, (counts.get(block) ?? 0) + 1);
  }

  return {
    faculty: faculty ? String(faculty.name) : null,
    blocks: [...counts.entries()]
      .map(([block, count]) => ({ block, count }))
      .sort((a, b) => a.block.localeCompare(b.block)),
  };
}
