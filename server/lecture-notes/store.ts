/**
 * Where a note lives between the moment a student adds a lecture and the moment
 * they can read it.
 *
 * A lecture takes minutes to process and the API request that starts it returns
 * in milliseconds, so the note is a row with a status, not a response body. The
 * same row is what the student's page polls, and what a worker picks up when the
 * processing host is not the request host.
 *
 * The note itself is stored as one JSON document. It is written once, read whole,
 * and never queried by its inside, so a column per field would buy nothing and
 * would have to change every time the note gains a part.
 *
 * Every statement here is scoped by `userId` as well as by `id`, so a row can
 * only ever be read, changed or deleted by the student who owns it.
 */
import crypto from "node:crypto";
import { iso, LECTURE_NOTE_COLUMNS, lecturePool } from "./sql.js";
import type { LectureNote, LectureNoteStatus } from "./types.js";

export type LectureNoteRow = {
  id: string;
  userId: string;
  title: string;
  sourceKind: "upload" | "link";
  sourceLabel: string;
  status: LectureNoteStatus;
  note: LectureNote | null;
  errorMessage: string | null;
  createdAt: string;
  updatedAt: string;
};

/** Creates the row a student's page will poll. */
export async function createLectureNote(input: {
  userId: string;
  title: string;
  sourceKind: "upload" | "link";
  sourceLabel: string;
}): Promise<LectureNoteRow> {
  const { rows } = await lecturePool().query(
    `INSERT INTO "LectureNote" ("id", "userId", "title", "sourceKind", "sourceLabel", "status", "note", "errorMessage")
     VALUES ($1, $2, $3, $4, $5, 'queued', '', '')
     RETURNING ${LECTURE_NOTE_COLUMNS}`,
    [
      crypto.randomUUID(),
      input.userId,
      input.title.slice(0, 200),
      input.sourceKind,
      input.sourceLabel.slice(0, 500),
    ],
  );
  return toRow(rows[0]);
}

export async function setStatus(userId: string, id: string, status: LectureNoteStatus, errorMessage = ""): Promise<void> {
  await lecturePool().query(
    `UPDATE "LectureNote"
        SET "status" = $3, "errorMessage" = $4, "updatedAt" = CURRENT_TIMESTAMP
      WHERE "id" = $1 AND "userId" = $2`,
    [id, userId, status, errorMessage],
  );
}

export async function saveNote(userId: string, id: string, note: LectureNote): Promise<void> {
  await lecturePool().query(
    `UPDATE "LectureNote"
        SET "status" = 'ready', "note" = $3, "errorMessage" = '', "updatedAt" = CURRENT_TIMESTAMP
      WHERE "id" = $1 AND "userId" = $2`,
    [id, userId, JSON.stringify(note)],
  );
}

export async function getLectureNote(userId: string, id: string): Promise<LectureNoteRow | null> {
  const { rows } = await lecturePool().query(
    `SELECT ${LECTURE_NOTE_COLUMNS} FROM "LectureNote" WHERE "id" = $1 AND "userId" = $2 LIMIT 1`,
    [id, userId],
  );
  return rows[0] ? toRow(rows[0]) : null;
}

/** The student's own notes, newest first. Nobody sees another student's lecture. */
export async function listLectureNotes(userId: string, limit = 30): Promise<LectureNoteRow[]> {
  const { rows } = await lecturePool().query(
    `SELECT ${LECTURE_NOTE_COLUMNS} FROM "LectureNote"
      WHERE "userId" = $1
      ORDER BY "createdAt" DESC
      LIMIT $2`,
    [userId, Math.max(1, Math.min(200, Math.round(limit)))],
  );
  return rows.map(toRow);
}

export async function deleteLectureNote(userId: string, id: string): Promise<void> {
  await lecturePool().query(`DELETE FROM "LectureNote" WHERE "id" = $1 AND "userId" = $2`, [id, userId]);
}

function toRow(row: any): LectureNoteRow {
  let note: LectureNote | null = null;
  if (row.note) {
    try {
      note = JSON.parse(row.note) as LectureNote;
    } catch {
      note = null;
    }
  }
  return {
    id: row.id,
    userId: row.userId,
    title: row.title,
    sourceKind: row.sourceKind,
    sourceLabel: row.sourceLabel,
    status: row.status as LectureNoteStatus,
    note,
    errorMessage: row.errorMessage || null,
    createdAt: iso(row.createdAt),
    updatedAt: iso(row.updatedAt),
  };
}
