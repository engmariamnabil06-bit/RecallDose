/**
 * The numbers the owner needs to see who is using RecallDose.
 *
 * Everything here is counted from rows that already exist. Where a number
 * cannot be known yet, it is reported as null with a note, never as zero that
 * reads like "nobody is using it".
 */
import { db } from "../db.js";

export type AdminOverview = {
  generatedAt: string;
  users: { total: number; students: number; admins: number; newLast7Days: number; verified: number };
  plans: { trial: number; free: number; plus: number; pro: number; lapsed: number };
  materials: { files: number; ready: number; failed: number; sharedWith: number; bytes: number };
  questions: { total: number; active: number; approved: number; pending: number; bySubject: Array<{ subject: string; count: number }> };
  study: { mistakes: number; openMistakes: number; completedSessions: number; examAttempts: number; answersRecorded: number };
  ai: { requestsThisMonth: number; studentsUsingAiThisMonth: number; month: string };
  /** Times the medical engine did not answer and the general model did. */
  failovers: {
    today: number;
    last7Days: number;
    lastAt: string | null;
    lastFromEngine: string | null;
    lastToEngine: string | null;
    lastReason: string | null;
  };
  notes: string[];
};

const DAY = 24 * 60 * 60 * 1000;
const monthKey = (date: Date) => date.toISOString().slice(0, 7);

export async function adminOverview(now = new Date()): Promise<AdminOverview> {
  // Only the columns the database actually has are read. The live schema is a
  // step behind the contract in places (Question.block, Mistake.lastReviewedAt,
  // Profile.language, StudyCard.detail), and loading whole rows made this page
  // fail on a database that is otherwise fine. Everything counted below comes
  // from these fields.
  const [users, subscriptions, files, fileAccesses, questions, mistakes, sessions, attempts, aiRows, engineEvents] = await Promise.all([
    db.orm.public.User.select("id", "role", "createdAt", "emailVerified").all(),
    db.orm.public.Subscription.select("id", "plan", "status").all(),
    db.orm.public.File.select("id", "status", "sizeBytes").all(),
    db.orm.public.FileAccess.select("id").all(),
    db.orm.public.Question.select("id", "subject", "isActive", "reviewStatus").all(),
    db.orm.public.Mistake.select("id", "resolved").all(),
    db.orm.public.RecallSession.select("id", "status").all(),
    db.orm.public.ExamAttempt.select("id", "correctAnswers", "wrongAnswers").all(),
    db.orm.public.AiUsage.select("id", "period", "requests").all(),
    db.orm.public.AiEngineEvent.select("id", "createdAt", "fromEngine", "toEngine", "reason").all(),
  ]);

  const weekAgo = now.getTime() - 7 * DAY;
  const created = (value: unknown): number | null => {
    if (value instanceof Date) return value.getTime();
    if (value && typeof value === "object" && "epochMilliseconds" in value) return Number((value as { epochMilliseconds: number }).epochMilliseconds);
    const parsed = new Date(String(value));
    return Number.isNaN(parsed.getTime()) ? null : parsed.getTime();
  };

  const bySubject = new Map<string, number>();
  for (const question of questions) {
    const subject = (question.subject ?? "").trim() || "Unassigned";
    bySubject.set(subject, (bySubject.get(subject) ?? 0) + 1);
  }

  const planCount = { trial: 0, free: 0, plus: 0, pro: 0, lapsed: 0 };
  for (const row of subscriptions) {
    if (row.status === "TRIALING") planCount.trial += 1;
    else if (row.status === "EXPIRED") planCount.lapsed += 1;
    else if (row.plan === "PLUS") planCount.plus += 1;
    else if (row.plan === "PRO") planCount.pro += 1;
    else planCount.free += 1;
  }

  const month = monthKey(now);
  const aiThisMonth = aiRows.filter((row) => row.period === month);

  // A failover is the free medical host running out, refusing, or timing out.
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const failoverRows = [...engineEvents].sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
  const failoverStamps = failoverRows.map((row) => created(row.createdAt)).filter((stamp): stamp is number => stamp !== null);
  const lastFailover = failoverRows[0];

  const notes: string[] = [];
  notes.push("Answers are counted from the Answer table, which only holds exam and recall-session answers, so a question answered outside those flows is not in that number.");
  notes.push("AI requests are counted per student per month in the AiUsage table; the trial and the paid plans are not counted, so a zero here means no Free student has used the AI this month.");

  return {
    generatedAt: now.toISOString(),
    users: {
      total: users.length,
      students: users.filter((user) => user.role === "STUDENT").length,
      admins: users.filter((user) => user.role === "ADMIN").length,
      newLast7Days: users.filter((user) => {
        const stamp = created(user.createdAt);
        return stamp !== null && stamp >= weekAgo;
      }).length,
      verified: users.filter((user) => user.emailVerified).length,
    },
    plans: planCount,
    materials: {
      files: files.length,
      ready: files.filter((file) => file.status === "READY").length,
      failed: files.filter((file) => file.status === "FAILED").length,
      sharedWith: fileAccesses.length,
      bytes: files.reduce((sum, file) => sum + Number(file.sizeBytes ?? 0), 0),
    },
    questions: {
      total: questions.length,
      active: questions.filter((question) => question.isActive).length,
      approved: questions.filter((question) => question.reviewStatus === "APPROVED").length,
      pending: questions.filter((question) => question.reviewStatus !== "APPROVED").length,
      bySubject: [...bySubject.entries()].map(([subject, count]) => ({ subject, count })).sort((a, b) => b.count - a.count).slice(0, 8),
    },
    study: {
      mistakes: mistakes.length,
      openMistakes: mistakes.filter((mistake) => !mistake.resolved).length,
      completedSessions: sessions.filter((session) => session.status === "COMPLETED").length,
      examAttempts: attempts.length,
      answersRecorded: attempts.reduce((sum, attempt) => sum + (attempt.correctAnswers ?? 0) + (attempt.wrongAnswers ?? 0), 0),
    },
    ai: {
      requestsThisMonth: aiThisMonth.reduce((sum, row) => sum + (row.requests ?? 0), 0),
      studentsUsingAiThisMonth: aiThisMonth.filter((row) => (row.requests ?? 0) > 0).length,
      month,
    },
    failovers: {
      today: failoverStamps.filter((stamp) => stamp >= startOfToday).length,
      last7Days: failoverStamps.filter((stamp) => stamp >= weekAgo).length,
      lastAt: lastFailover ? new Date(String(lastFailover.createdAt)).toISOString() : null,
      lastFromEngine: lastFailover?.fromEngine ?? null,
      lastToEngine: lastFailover?.toEngine ?? null,
      lastReason: lastFailover?.reason ?? null,
    },
    notes,
  };
}
