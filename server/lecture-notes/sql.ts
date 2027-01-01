/**
 * The two lecture tables, talked to in SQL.
 *
 * The generated contract in `src/prisma` is pinned to the runtime the whole API
 * runs on. This feature's two models are newer than that pin, and moving every
 * other model onto a newer runtime for a pair of tables would put the rest of
 * the product at risk for a feature that only needs eleven columns. So the
 * lecture notes address their own two tables directly, with the DDL in
 * `migrations/lecture-notes.sql` as the shape both sides agree on.
 */
import pg from "pg";

let pool: pg.Pool | null = null;

/** One pool per process, opened on first use so a cold route does not pay for it. */
export function lecturePool(): pg.Pool {
  if (pool) return pool;
  const connectionString = process.env.DATABASE_URL || process.env.POSTGRES_URL || "";
  if (!connectionString) throw new Error("DATABASE_URL is not set");
  pool = new pg.Pool({
    connectionString,
    max: 3,
    idleTimeoutMillis: 10_000,
    connectionTimeoutMillis: 15_000,
  });
  return pool;
}

/** The columns of a note row, in the order every statement below returns them. */
export const LECTURE_NOTE_COLUMNS = `"id", "userId", "title", "sourceKind", "sourceLabel", "status", "note", "errorMessage", "countedSeconds", "createdAt", "updatedAt"`;

/** A timestamp column as text the page can parse, whichever shape the driver gives back. */
export function iso(value: unknown): string {
  if (value instanceof Date) return value.toISOString();
  return String(value ?? "");
}
