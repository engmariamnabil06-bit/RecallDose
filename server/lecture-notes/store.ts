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
 */
import crypto from "node:crypto";
import { db } from "../db.js";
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
  const row = await db.orm.public.LectureNote.create({
    id: crypto.randomUUID(),
    userId: input.userId,
    title: input.title.slice(0, 200),
    sourceKind: input.sourceKind,
    sourceLabel: input.sourceLabel.slice(0, 500),
    status: "queued",
    note: "",
    errorMessage: "",
  });
  return toRow(row);
}

export async function setStatus(userId: string, id: string, status: LectureNoteStatus, errorMessage = ""): Promise<void> {
  await db.orm.public.LectureNote.where({ id, userId }).update({ status, errorMessage });
}

export async function saveNote(userId: string, id: string, note: LectureNote): Promise<void> {
  await db.orm.public.LectureNote.where({ id, userId }).update({
    status: "ready",
    note: JSON.stringify(note),
    errorMessage: "",
  });
}

export async function getLectureNote(userId: string, id: string): Promise<LectureNoteRow | null> {
  const row = await db.orm.public.LectureNote.where({ id, userId }).first();
  return row ? toRow(row) : null;
}

/** The student's own notes, newest first. Nobody sees another student's lecture. */
export async function listLectureNotes(userId: string, limit = 30): Promise<LectureNoteRow[]> {
  const rows = await db.orm.public.LectureNote.where({ userId }).orderBy("createdAt", "desc").limit(limit);
  return (rows ?? []).map(toRow);
}

export async function deleteLectureNote(userId: string, id: string): Promise<void> {
  await db.orm.public.LectureNote.where({ id, userId }).delete();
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
    createdAt: String(row.createdAt ?? ""),
    updatedAt: String(row.updatedAt ?? ""),
  };
}
