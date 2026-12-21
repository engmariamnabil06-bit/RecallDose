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
