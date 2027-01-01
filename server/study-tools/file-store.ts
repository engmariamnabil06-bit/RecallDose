/**
 * Where the original lecture file lives.
 *
 * The extracted text is not the file: a student who uploaded a lecture PDF
 * wants that PDF back, and until now the bytes were dropped the moment the
 * request finished. This keeps them in a private object store.
 *
 * The store is Vercel Blob, private, one per product so a student's lectures
 * never share a bucket with anything else. The pathname is derived from the
 * File row's own id rather than stored in a new column: the row is created
 * first, so `recalldose/lectures/<userId>/<fileId><ext>` can be rebuilt from
 * the row at any time. That keeps the database out of the file business, which
 * matters on a plan where the database and its backups are small.
 *
 * With no BLOB_READ_WRITE_TOKEN the app still works: it extracts text as
 * before, and says plainly that the original was not kept, instead of
 * pretending it was.
 */
import { del, head, put, get } from "@vercel/blob";
import { db } from "../db.js";

/**
 * Whether there is somewhere to keep the bytes. Vercel Blob when its token is
 * set, otherwise a row in the same Postgres the app already uses. The row path
 * exists so a preview on a host without Blob can still exercise upload and
 * download; it is capped well below the upload limit, because a database is the
 * wrong place for a large file.
 */
/** Blob first when it is configured; the database row is the fallback. */
const useBlob = () => Boolean(process.env.BLOB_READ_WRITE_TOKEN);

/**
 * Whether a blob store is really configured. This used to be a hardcoded true,
 * which made every PDF row promise page figures the deployment could never
 * make, and made the upload path believe it had a place to put a large file.
 */
export const blobConfigured = () => useBlob();

/**
 * The largest file kept as a database row. Kept small on purpose: writing
 * megabytes into Postgres on a serverless function is what spent the whole
 * request budget and failed uploads that had already been saved.
 */
export const DB_FILE_LIMIT = 4 * 1024 * 1024;

/** The one place the layout of the store is decided. */
export const originalPathname = (userId: string, fileId: string, extension: string) =>
  `recalldose/lectures/${userId}/${fileId}${(extension || "").toLowerCase()}`;

/** Saves the uploaded bytes. Returns true only when the store accepted them. */
export async function keepOriginal(pathname: string, bytes: Buffer, contentType: string): Promise<boolean> {
  if (!useBlob()) {
    if (bytes.length > DB_FILE_LIMIT) return false;
    try {
      const row = {
        contentType: contentType || "application/octet-stream",
        size: bytes.length,
        bytes: new Uint8Array(bytes),
      };
      const existing = await db.orm.public.StoredFile.where({ pathname }).first();
      if (existing) await db.orm.public.StoredFile.where({ pathname }).update(row);
      else await db.orm.public.StoredFile.create({ pathname, ...row });
      return true;
    } catch (error) {
      console.error("keep original in database failed", error instanceof Error ? error.message : "unknown error");
      return false;
    }
  }
  try {
    await put(pathname, bytes, {
      access: "private",
      contentType: contentType || "application/octet-stream",
      addRandomSuffix: false,
      allowOverwrite: true,
    });
    return true;
  } catch (error) {
    console.error("keep original lecture file failed", error instanceof Error ? error.message : "unknown error");
    return false;
  }
}

/** Whether the bytes are still in the store, for a list that wants to offer a download. */
export async function originalExists(pathname: string): Promise<boolean> {
  if (!useBlob()) {
    try {
      return Boolean(await db.orm.public.StoredFile.where({ pathname }).first());
    } catch { return false; }
  }
  try {
    await head(pathname);
    return true;
  } catch {
    return false;
  }
}

/** The stored file, or null when it is gone. */
export async function readOriginal(pathname: string) {
  if (!useBlob()) {
    try {
      const row = await db.orm.public.StoredFile.where({ pathname }).first();
      if (!row || !row.bytes) return null;
      const body = new Response(row.bytes as unknown as Uint8Array).body;
      if (!body) return null;
      return { statusCode: 200, stream: body, headers: new Headers({ "content-type": row.contentType }) };
    } catch (error) {
      console.error("read original from database failed", error instanceof Error ? error.message : "unknown error");
      return null;
    }
  }
  try {
    const result = await get(pathname, { access: "private" });
    if (!result || result.statusCode !== 200) return null;
    return result;
  } catch {
    return null;
  }
}

/**
 * Removes one stored lecture for good.
 *
 * A student who uploaded the wrong file had no way to take it back, so deleting
 * the File row is not enough: the bytes are the part they want gone. A missing
 * object is not an error here - the point is that it is absent afterwards.
 */
export async function deleteOriginal(pathname: string): Promise<void> {
  if (!useBlob()) {
    await db.orm.public.StoredFile.where({ pathname }).delete().catch(() => undefined);
    return;
  }
  try {
    await del(pathname);
  } catch (error) {
    console.warn("delete stored lecture failed", error instanceof Error ? error.message : "unknown error");
  }
}
