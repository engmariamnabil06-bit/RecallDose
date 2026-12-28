/**
 * Central API URL resolver.
 * - Development defaults to the local Express server on port 5000.
 * - Production uses VITE_API_BASE_URL when configured, or same-origin routes when empty.
 * Keep credentials on authenticated fetch calls; never put server secrets in VITE_* variables.
 */
const configuredBase = import.meta.env.VITE_API_BASE_URL?.trim();
const defaultBase = import.meta.env.DEV ? "http://localhost:5000" : "";
const API_BASE_URL = (configuredBase || defaultBase).replace(/\/+$/, "");

export function apiUrl(path: string): string {
  const normalizedPath = path.replace(/^\/+/, "");
  return API_BASE_URL ? `${API_BASE_URL}/${normalizedPath}` : `/${normalizedPath}`;
}

/**
 * Reads the text of a file that has just been uploaded.
 *
 * The upload itself only stores the file now, because a long PDF used to spend
 * the whole serverless budget inside that request: the lecture was saved and the
 * student still saw a failure. Reading happens here, in its own request, and is
 * safe to repeat - a file that is already read answers with its text.
 */
export type UploadResult = {
  id: string;
  originalName: string;
  status: string;
  sizeBytes: number;
  extractedText: string;
  extractionMethod: string;
  extractionPending?: boolean;
  hasText: boolean;
  figuresPending?: boolean;
  originalKept: boolean;
  originalNoteCode?: string;
  originalNote?: string;
  note?: string;
};

export async function extractUpload(id: string, ocrLanguage?: string): Promise<{ upload?: UploadResult; message?: string; retryable?: boolean }> {
  let last: { upload?: UploadResult; message?: string; retryable?: boolean } = {
    message: "Reading this file did not finish. Your file is saved; try again in a moment.",
  };
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const response = await fetch(apiUrl(`/api/study-tools/uploads/${id}/extract`), {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(ocrLanguage ? { ocrLanguage } : {}),
      });
      const data = await response.json().catch(() => ({}));
      if (response.ok) return data as { upload?: UploadResult };
      last = { message: typeof data.message === "string" ? data.message : last.message, retryable: Boolean(data.retryable) };
      if (!last.retryable) return last;
    } catch {
      last = { message: "Reading this file did not finish. Your file is saved; try again in a moment.", retryable: true };
    }
  }
  return last;
}

/**
 * Sends a lecture file, the short way round when it is large.
 *
 * The host refuses request bodies over about 4.5 MB, so anything bigger used to
 * be refused with a 4 MB ceiling that the product could not honestly raise. A
 * file now goes straight from the browser to the store: this asks the server for
 * one path, uploads there, and hands the pathname back. Small files, and any
 * deployment without a store, still take the ordinary multipart route.
 */
export async function postLectureFile(
  file: File,
  ocrLanguage?: string,
): Promise<{ ok: boolean; status: number; data: Record<string, any> }> {
  const ext = "." + (file.name.split(".").pop() || "").toLowerCase();
  let pathname: string | null = null;
  try {
    const pathRes = await fetch(apiUrl(`/api/study-tools/uploads/direct-path?ext=${encodeURIComponent(ext)}`), { credentials: "include" });
    if (pathRes.ok) pathname = String((await pathRes.json()).pathname || "") || null;
  } catch { pathname = null; }

  if (pathname) {
    try {
      const { upload } = await import("@vercel/blob/client");
      // A store that cannot be reached must fail in seconds, not leave the
      // button spinning while the client retries: the ordinary route below is
      // the fallback, and it can only run once this gives up.
      await Promise.race([
        upload(pathname, file, {
          access: "private",
          handleUploadUrl: new URL(apiUrl("/api/study-tools/uploads/direct"), window.location.origin).toString(),
          clientPayload: JSON.stringify({ ocrLanguage: ocrLanguage ?? "" }),
        }),
        new Promise((_, reject) => window.setTimeout(() => reject(new Error("Direct upload timed out")), 30000)),
      ]);
      const res = await fetch(apiUrl("/api/study-tools/uploads/from-blob"), {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pathname, originalName: file.name, ocrLanguage: ocrLanguage ?? "" }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) return { ok: true, status: res.status, data };
      // A refused direct upload falls through to the ordinary route only when the
      // refusal was about the route itself, not about this file.
      if (res.status !== 503) return { ok: false, status: res.status, data };
    } catch (cause) {
      // The store refused or the network dropped: try the ordinary route once.
      console.warn("direct upload failed, falling back", cause instanceof Error ? cause.message : "unknown");
    }
  }

  const body = new FormData();
  body.append("file", file);
  if (ocrLanguage) body.append("ocrLanguage", ocrLanguage);
  const res = await fetch(apiUrl("/api/study-tools/upload"), { method: "POST", credentials: "include", body });
  const data = await res.json().catch(() => ({}));
  return { ok: res.ok, status: res.status, data };
}
