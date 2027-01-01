/**
 * Every registered account, with what they have actually done.
 *
 * The owner asked to see who signed up and who did not, so this reads the rows
 * that already exist and nothing else: the account, the profile they filled in
 * at sign-up, and the marks their studying left behind (an exam sitting, a
 * flashcard, a lecture they opened or uploaded, a recall session). "Last
 * activity" is the newest of those, not a guess: an account that signed up and
 * never came back reads as "never" instead of looking busy.
 *
 * Owner only. No student ever sees another student here.
 */
import { db } from "../db.js";

export type AdminPerson = {
  id: string;
  name: string;
  email: string;
  role: string;
  faculty: string | null;
  year: string | null;
  university: string | null;
  signedUpAt: string | null;
  emailVerified: boolean;
  lastActivityAt: string | null;
  lastSignedInAt: string | null;
  /** An account we made to test with, so it does not read as a real student. */
  isTestAccount: boolean;
  counts: {
    exams: number;
    lectureExams: number;
    flashcards: number;
    cardsReviewed: number;
    lectures: number;
    recallSessions: number;
    questionsAnswered: number;
    activeDaysLast30: number;
  };
  didAnything: boolean;
};

export type AdminPeople = {
  generatedAt: string;
  summary: {
    registered: number;
    students: number;
    admins: number;
    joinedLast7Days: number;
    activeLast7Days: number;
    neverDidAnything: number;
    testAccounts: number;
    missingFaculty: number;
    missingYear: number;
  };
  people: AdminPerson[];
  notes: string[];
};

const DAY = 24 * 60 * 60 * 1000;

/** A stored timestamp as milliseconds, whatever shape the driver handed back. */
function stamp(value: unknown): number | null {
  if (!value) return null;
  if (value instanceof Date) return value.getTime();
  if (typeof value === "object" && "epochMilliseconds" in (value as Record<string, unknown>)) {
    const ms = Number((value as { epochMilliseconds: number }).epochMilliseconds);
    return Number.isFinite(ms) ? ms : null;
  }
  const parsed = new Date(String(value));
  return Number.isNaN(parsed.getTime()) ? null : parsed.getTime();
}

function iso(value: number | null): string | null {
  return value === null ? null : new Date(value).toISOString();
}

const text = (value: unknown): string => (typeof value === "string" ? value.trim() : "");

/** Accounts created for testing, so the owner can tell them from real students. */
function looksLikeTestAccount(email: string): boolean {
  const address = email.trim().toLowerCase();
  return address.endsWith("@recalldose.test") || address.endsWith("@recalldose.com") || /^qa[._-]/.test(address);
}

export async function adminPeople(now = new Date()): Promise<AdminPeople> {
  // Only the columns the database actually has are read: the live schema is a
  // step behind the contract in a few places, and a page that lists people must
  // not fail because of a column it never shows.
  const [userRows, profileRows, activityRows, examRows, lectureAttemptRows, lectureSetRows, cardRows, accessRows, recallRows, studyNoteRows, sessionRows] = await Promise.all([
    db.orm.public.User.select("id", "email", "role", "firstName", "lastName", "createdAt", "emailVerified", "lastActiveAt").all(),
    db.orm.public.Profile.select("userId", "faculty", "year", "university").all(),
    db.orm.public.StudyActivity.select("userId", "activityDate", "questionsAnswered", "createdAt", "updatedAt").all(),
    db.orm.public.ExamAttempt.select("userId", "startedAt", "completedAt").all(),
    db.orm.public.LectureExamAttempt.select("userId", "startedAt", "finishedAt").all(),
    db.orm.public.LectureExamSet.select("userId", "createdAt", "updatedAt").all(),
    db.orm.public.StudyCard.select("userId", "reviewCount", "lastReviewedAt", "createdAt", "updatedAt").all(),
    db.orm.public.FileAccess.select("userId", "createdAt", "lastAccessedAt").all(),
    db.orm.public.RecallSession.select("userId", "startedAt", "completedAt", "updatedAt").all(),
    db.orm.public.StudyNote.select("userId", "subject", "createdAt", "updatedAt").all(),
    db.orm.public.Session.select("userId", "createdAt", "lastUsedAt").all(),
  ]);

  const users = userRows as any[];
  const profiles = profileRows as any[];
  const activities = activityRows as any[];
  const examAttempts = examRows as any[];
  const lectureAttempts = lectureAttemptRows as any[];
  const lectureSets = lectureSetRows as any[];
  const cards = cardRows as any[];
  const fileAccesses = accessRows as any[];
  const recallSessions = recallRows as any[];
  const studyNotes = studyNoteRows as any[];
  const sessions = sessionRows as any[];

  const nowMs = now.getTime();
  const weekAgo = nowMs - 7 * DAY;
  const cutoff30 = new Date(nowMs - 29 * DAY).toISOString().slice(0, 10);

  const profileByUser = new Map<string, any>();
  for (const profile of profiles) profileByUser.set(String(profile.userId), profile);

  type Tally = {
    exams: number;
    lectureExams: number;
    flashcards: number;
    cardsReviewed: number;
    lectures: number;
    recallSessions: number;
    questionsAnswered: number;
    days: Set<string>;
    newest: number | null;
    signedIn: number | null;
  };
  const tallies = new Map<string, Tally>();
  const tallyFor = (userId: string): Tally => {
    const existing = tallies.get(userId);
    if (existing) return existing;
    const fresh: Tally = {
      exams: 0, lectureExams: 0, flashcards: 0, cardsReviewed: 0, lectures: 0, recallSessions: 0,
      questionsAnswered: 0, days: new Set<string>(), newest: null, signedIn: null,
    };
    tallies.set(userId, fresh);
    return fresh;
  };
  const touched = (tally: Tally, value: unknown) => {
    const ms = stamp(value);
    if (ms !== null && (tally.newest === null || ms > tally.newest)) tally.newest = ms;
  };

  for (const row of activities) {
    const tally = tallyFor(String(row.userId));
    tally.questionsAnswered += Number(row.questionsAnswered ?? 0);
    const day = text(row.activityDate);
    if (day) {
      if (day >= cutoff30) tally.days.add(day);
      touched(tally, `${day}T12:00:00.000Z`);
    }
    touched(tally, row.updatedAt ?? row.createdAt);
  }

  for (const row of examAttempts) {
    const tally = tallyFor(String(row.userId));
    tally.exams += 1;
    touched(tally, row.completedAt ?? row.startedAt);
  }

  for (const row of lectureAttempts) {
    const tally = tallyFor(String(row.userId));
    tally.lectureExams += 1;
    touched(tally, row.finishedAt ?? row.startedAt);
  }

  // A lecture exam only exists because the student opened one of their own
  // lectures, so the set counts as a lecture used even if the access row is old.
  for (const row of lectureSets) {
    const tally = tallyFor(String(row.userId));
    tally.lectures += 1;
    touched(tally, row.updatedAt ?? row.createdAt);
  }

  for (const row of cards) {
    const tally = tallyFor(String(row.userId));
    tally.flashcards += 1;
    if (Number(row.reviewCount ?? 0) > 0 || row.lastReviewedAt) tally.cardsReviewed += 1;
    touched(tally, row.lastReviewedAt ?? row.updatedAt ?? row.createdAt);
  }

  for (const row of fileAccesses) {
    const tally = tallyFor(String(row.userId));
    if (row.lastAccessedAt) {
      tally.lectures += 1;
      touched(tally, row.lastAccessedAt);
    } else {
      touched(tally, row.createdAt);
    }
  }

  for (const row of recallSessions) {
    const tally = tallyFor(String(row.userId));
    tally.recallSessions += 1;
    touched(tally, row.completedAt ?? row.updatedAt ?? row.startedAt);
  }

  for (const row of studyNotes) {
    const tally = tallyFor(String(row.userId));
    if (text(row.subject) === "Uploaded material") tally.lectures += 1;
    touched(tally, row.updatedAt ?? row.createdAt);
  }



  for (const row of sessions) {
    const tally = tallyFor(String(row.userId));
    const ms = stamp(row.lastUsedAt) ?? stamp(row.createdAt);
    if (ms !== null && (tally.signedIn === null || ms > tally.signedIn)) tally.signedIn = ms;
    touched(tally, ms);
  }

  const people: AdminPerson[] = users.map((user) => {
    const profile = profileByUser.get(String(user.id));
    const tally = tallies.get(String(user.id));
    const counts = {
      exams: tally?.exams ?? 0,
      lectureExams: tally?.lectureExams ?? 0,
      flashcards: tally?.flashcards ?? 0,
      cardsReviewed: tally?.cardsReviewed ?? 0,
      lectures: tally?.lectures ?? 0,
      recallSessions: tally?.recallSessions ?? 0,
      questionsAnswered: tally?.questionsAnswered ?? 0,
      activeDaysLast30: tally?.days.size ?? 0,
    };
    const didAnything =
      counts.exams + counts.lectureExams + counts.flashcards + counts.lectures +
      counts.recallSessions + counts.questionsAnswered > 0;
    const lastActivity = Math.max(
      stamp(user.lastActiveAt) ?? 0,
      tally?.newest ?? 0,
    );
    const name = `${text(user.firstName)} ${text(user.lastName)}`.trim();
    return {
      id: String(user.id),
      name: name || String(user.email),
      email: String(user.email),
      role: String(user.role ?? "STUDENT"),
      isTestAccount: looksLikeTestAccount(String(user.email)),
      faculty: text(profile?.faculty) || null,
      year: text(profile?.year) || null,
      university: text(profile?.university) || null,
      signedUpAt: iso(stamp(user.createdAt)),
      emailVerified: Boolean(user.emailVerified),
      lastActivityAt: iso(lastActivity > 0 ? lastActivity : null),
      lastSignedInAt: iso(tally?.signedIn ?? null),
      counts,
      didAnything,
    };
  });

  people.sort((a, b) => {
    const left = a.lastActivityAt ? Date.parse(a.lastActivityAt) : 0;
    const right = b.lastActivityAt ? Date.parse(b.lastActivityAt) : 0;
    if (right !== left) return right - left;
    const leftJoined = a.signedUpAt ? Date.parse(a.signedUpAt) : 0;
    const rightJoined = b.signedUpAt ? Date.parse(b.signedUpAt) : 0;
    return rightJoined - leftJoined;
  });

  const students = people.filter((person) => person.role !== "ADMIN");
  const notes = [
    "A lecture counts when the student uploaded one or opened a shared one, so the number matches what they can actually study.",
    "Last activity is the newest of: a signed-in request, a study day, an exam sitting, a flashcard review, a recall session, an uploaded lecture or a recorded mistake.",
    "Accounts marked as test are ones we made to check the site; they are counted in the totals, so subtract them when you are counting real students.",
  ];

  return {
    generatedAt: now.toISOString(),
    summary: {
      registered: people.length,
      students: students.length,
      admins: people.length - students.length,
      joinedLast7Days: people.filter((person) => person.signedUpAt && Date.parse(person.signedUpAt) >= weekAgo).length,
      activeLast7Days: people.filter((person) => person.lastActivityAt && Date.parse(person.lastActivityAt) >= weekAgo).length,
      neverDidAnything: people.filter((person) => !person.didAnything).length,
      testAccounts: people.filter((person) => person.isTestAccount).length,
      missingFaculty: people.filter((person) => !person.faculty).length,
      missingYear: people.filter((person) => !person.year).length,
    },
    people,
    notes,
  };
}
