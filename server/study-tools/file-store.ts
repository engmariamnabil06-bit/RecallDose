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
import { head, put, get } from "@vercel/blob";

export const blobConfigured = () => Boolean(process.env.BLOB_READ_WRITE_TOKEN);

/** The one place the layout of the store is decided. */
export const originalPathname = (userId: string, fileId: string, extension: string) =>
  `recalldose/lectures/${userId}/${fileId}${(extension || "").toLowerCase()}`;

/** Saves the uploaded bytes. Returns true only when the store accepted them. */
export async function keepOriginal(pathname: string, bytes: Buffer, contentType: string): Promise<boolean> {
  if (!blobConfigured()) return false;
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
  if (!blobConfigured()) return false;
  try {
    await head(pathname);
    return true;
  } catch {
    return false;
  }
}

/** The stored file, or null when it is gone. */
export async function readOriginal(pathname: string) {
  if (!blobConfigured()) return null;
  try {
    const result = await get(pathname, { access: "private" });
    if (!result || result.statusCode !== 200) return null;
    return result;
  } catch {
    return null;
  }
}
