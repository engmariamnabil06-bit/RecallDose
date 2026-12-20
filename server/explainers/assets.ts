/**
 * Where a board's audio and pictures live.
 *
 * The object store is the right home, but a deployment that has no
 * BLOB_READ_WRITE_TOKEN cannot serve a single line of narration from it, and a
 * video whose voice is missing is not a video. So an asset goes to the blob
 * store when one is configured, and into the database when it is not: a board's
 * narration is a few hundred kilobytes, which the database carries comfortably
 * and serves in one read. The pathname stays the key either way, so switching
 * the store later is a migration, not a rewrite.
 */
import { db } from "../db.js";
import { blobConfigured, keepOriginal, readOriginalBytes } from "../study-tools/file-store.js";

export async function putAsset(pathname: string, bytes: Buffer, mime: string): Promise<boolean> {
  if (blobConfigured()) return keepOriginal(pathname, bytes, mime);
  try {
    const existing = await db.orm.public.ExplainerAsset.where({ pathname }).first();
    if (existing) {
      await db.orm.public.ExplainerAsset.where({ id: existing.id }).update({ bytes, mime, byteSize: bytes.length });
      return true;
    }
    await db.orm.public.ExplainerAsset.create({
      pathname,
      mime,
      bytes,
      byteSize: bytes.length,
    });
    return true;
  } catch (error) {
    console.error("explainer asset write failed", error instanceof Error ? error.message : "unknown error");
    return false;
  }
}

export async function getAsset(pathname: string): Promise<Buffer | null> {
  if (blobConfigured()) {
    const stored = await readOriginalBytes(pathname);
    if (stored) return stored;
  }
  try {
    const row = await db.orm.public.ExplainerAsset.where({ pathname }).first();
    if (!row) return null;
    const value = (row as { bytes?: unknown }).bytes;
    if (Buffer.isBuffer(value)) return value;
    if (value instanceof Uint8Array) return Buffer.from(value);
    if (typeof value === "string") return Buffer.from(value, "base64");
    return null;
  } catch (error) {
    console.error("explainer asset read failed", error instanceof Error ? error.message : "unknown error");
    return null;
  }
}

export async function assetExists(pathname: string): Promise<boolean> {
  const found = await getAsset(pathname);
  return Boolean(found && found.length > 0);
}
