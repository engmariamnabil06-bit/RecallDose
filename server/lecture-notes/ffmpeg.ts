/**
 * Where ffmpeg comes from.
 *
 * Two hosts run this code and they could not be more different: a worker or a
 * laptop has ffmpeg on the PATH, and a Vercel function has nothing but the files
 * that were bundled with it. Both are handled here, in one place, so no other
 * file has to care:
 *
 *   1. FFMPEG_PATH / FFPROBE_PATH, when a deployment wants a specific binary;
 *   2. the `ffmpeg-static` / `ffprobe-static` packages, whose binaries are copied
 *      into the function bundle by vercel.json's includeFiles;
 *   3. plain `ffmpeg` / `ffprobe` on the PATH.
 *
 * The import is dynamic on purpose: a host that has the system binary does not
 * need the package installed, and a deployment that installs the package does not
 * need the system one. Whichever is missing simply falls through to the next.
 */
import { existsSync } from "node:fs";

let cached: { ffmpeg: string; ffprobe: string } | null = null;

async function staticBinary(packageName: string): Promise<string | null> {
  try {
    const loaded: any = await import(/* @vite-ignore */ packageName);
    const value = loaded?.default ?? loaded?.path ?? loaded;
    return typeof value === "string" && existsSync(value) ? value : null;
  } catch {
    return null;
  }
}

/** The ffmpeg and ffprobe this host should use. Resolved once and reused. */
export async function ffmpegPaths(): Promise<{ ffmpeg: string; ffprobe: string }> {
  if (cached) return cached;
  const ffmpeg = process.env.FFMPEG_PATH?.trim() || (await staticBinary("ffmpeg-static")) || "ffmpeg";
  const ffprobe = process.env.FFPROBE_PATH?.trim() || (await staticBinary("ffprobe-static")) || "ffprobe";
  cached = { ffmpeg, ffprobe };
  return cached;
}

/** Whether a binary the pipeline needs is actually there, before a job is accepted. */
export async function ffmpegReady(): Promise<boolean> {
  const { ffmpeg, ffprobe } = await ffmpegPaths();
  if (ffmpeg !== "ffmpeg" && !existsSync(ffmpeg)) return false;
  if (ffprobe !== "ffprobe" && !existsSync(ffprobe)) return false;
  try {
    const { execFile } = await import("node:child_process");
    const { promisify } = await import("node:util");
    const run = promisify(execFile);
    await run(ffmpeg, ["-version"], { timeout: 5000 });
    await run(ffprobe, ["-version"], { timeout: 5000 });
    return true;
  } catch {
    return false;
  }
}
