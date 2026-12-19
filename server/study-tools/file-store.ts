/**
 * Where the original lecture file lives, and where anything made from it is
 * kept: extracted figures, card voices, and the narration of an explanation
 * video.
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
 * With no BLOB_READ_WRITE_TOKEN the bytes go to a directory on the machine
 * instead. That is what makes the whole pipeline - figures, voices, narration -
 * work in local development and in a preview without a bucket, and it is the
 * same shape: one pathname in, one stream out. A deployment without a bucket
 * therefore stops losing a student's file the moment it is uploaded; only a
 * serverless deployment, whose disk is thrown away between requests, needs the
 * real store.
 */
import { head, put, get } from "@vercel/blob";
import { createReadStream } from "node:fs";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { Readable } from "node:stream";

export const blobConfigured = () => Boolean(process.env.BLOB_READ_WRITE_TOKEN);

/** Where the local stand-in keeps its files. Under /tmp unless told otherwise. */
const localRoot = path.resolve(process.env.STUDY_STORE_DIR || path.join(os.tmpdir(), "recalldose-store"));

/** The one place the layout of the store is decided. */
export const originalPathname = (userId: string, fileId: string, extension: string) =>
  `recalldose/lectures/${userId}/${fileId}${(extension || "").toLowerCase()}`;

/** A pathname turned into a path inside the local store, refusing to escape it. */
function localPath(pathname: string) {
  const full = path.resolve(localRoot, pathname);
  if (full !== localRoot && !full.startsWith(localRoot + path.sep)) {
    throw new Error("store path escapes its root");
  }
  return full;
}

/** Saves bytes. Returns true only when the store accepted them. */
export async function keepOriginal(pathname: string, bytes: Buffer, contentType: string): Promise<boolean> {
  if (!blobConfigured()) {
    try {
      const full = localPath(pathname);
      await fs.mkdir(path.dirname(full), { recursive: true });
      await fs.writeFile(full, bytes);
      return true;
    } catch (error) {
      console.error("local store write failed", error instanceof Error ? error.message : "unknown error");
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
  if (!blobConfigured()) {
    try {
      await fs.access(localPath(pathname));
      return true;
    } catch {
      return false;
    }
  }
  try {
    await head(pathname);
    return true;
  } catch {
    return false;
  }
}

/** The stored file, or null when it is gone. `stream` is always a web stream. */
export async function readOriginal(pathname: string): Promise<{ statusCode: number; stream: ReadableStream } | null> {
  if (!blobConfigured()) {
    const full = localPath(pathname);
    try {
      const stats = await fs.stat(full);
      if (!stats.isFile()) return null;
      return { statusCode: 200, stream: Readable.toWeb(createReadStream(full)) as ReadableStream };
    } catch {
      return null;
    }
  }
  try {
    const result = await get(pathname, { access: "private" });
    if (!result || result.statusCode !== 200) return null;
    return result as { statusCode: number; stream: ReadableStream };
  } catch {
    return null;
  }
}

/** The whole object as bytes, for callers that need it in memory (figures, audio). */
export async function readOriginalBytes(pathname: string): Promise<Buffer | null> {
  const stored = await readOriginal(pathname);
  if (!stored) return null;
  return Buffer.from(await new Response(stored.stream as ReadableStream).arrayBuffer());
}
