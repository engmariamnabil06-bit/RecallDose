/**
 * The columns each of these tables is allowed to be read with.
 *
 * A read that asks for a whole row asks for every column the contract knows, so
 * one column that production's table does not have takes down a screen that
 * never used it. These lists make the reads name their columns: a query can
 * only fail on a column it asks for, and when the database and the contract
 * drift apart the blast radius is the one field that drifted, not the page.
 *
 * Each list is the contract's scalar columns for that model. They were checked
 * against production on 1 January 2027: Question, Mistake, Profile and
 * StudyCard all serve these columns today (GET /api/dashboard,
 * /api/insights/mistakes, /api/auth/profile and /api/study-tools/cards each
 * return 200 with real rows). A column that is ever added to the contract goes
 * here too; a column production loses comes out of here and nothing else.
 *
 * Writes are untouched: create and update already name their own columns.
 */

/** Question: every scalar column in the contract. */
export const QUESTION_COLUMNS = [
  "id", "text", "explanation", "type", "modelAnswer", "markingPoints", "difficulty",
  "subject", "topic", "faculty", "year", "topicId", "sourceTitle", "sourceReference",
  "sourcePage", "block", "reviewStatus", "reviewedAt", "reviewedByUserId", "isActive",
  "createdAt", "updatedAt",
] as const;

/** Mistake: every scalar column in the contract. */
export const MISTAKE_COLUMNS = [
  "id", "userId", "questionId", "attemptId", "recallSessionId", "type",
  "selectedAnswer", "correctAnswer", "reviewCount", "resolved", "reviewDays",
  "lastReviewedAt", "createdAt", "updatedAt",
] as const;

/** Profile: every scalar column in the contract. */
export const PROFILE_COLUMNS = [
  "id", "userId", "faculty", "facultyId", "university", "year", "specialization",
  "language", "teacherVoice", "createdAt", "updatedAt",
] as const;

/** StudyCard: every scalar column in the contract. */
export const STUDY_CARD_COLUMNS = [
  "id", "userId", "front", "back", "subject", "createdAt", "updatedAt", "reviewCount",
  "easeFactor", "intervalDays", "lastRating", "lastReviewedAt", "nextReviewAt",
  "figureId", "mnemonic", "detail",
] as const;
