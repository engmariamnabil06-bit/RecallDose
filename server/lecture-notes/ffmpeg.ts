/**
 * Where ffmpeg comes from.
 *
 * Two hosts run this code and they could not be more different: a worker or a
 * laptop has ffmpeg on the PATH, and a Vercel function has nothing but the files
 * that were bundled with it. Both are handled here, in one place, so no other
 * file has to care:
 *
 *   1. FFMPEG_PATH / FFPROBE_PATH, when a deployment wants a specific binary;
 *   2. the copy the build places next to this file (`./bin`), which travels with
 *      the function because it sits inside the compiled API tree;
 *   3. the `ffmpeg-static` / `ffprobe-static` packages, wherever the deployment
 *      happens to have put them;
 *   4. plain `ffmpeg` / `ffprobe` on the PATH.
 *
 * Every candidate is checked with existsSync before it is used, and the reason
 * the check failed is kept, so a job that dies on a missing binary says which
 * paths it looked at instead of only `ENOENT`.
 */
import { existsSync, readdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

type Kind = "ffmpeg" | "ffprobe";

let cached: { ffmpeg: string; ffprobe: string } | null = null;
const notes: string[] = [];

const here = (() => {
  try {
    return path.dirname(fileURLToPath(import.meta.url));
  } catch {
    return process.cwd();
  }
})();

/** Where a binary of this kind could be, most specific first. */
function candidates(kind: Kind): string[] {
  const env = kind === "ffmpeg" ? process.env.FFMPEG_PATH?.trim() : process.env.FFPROBE_PATH?.trim();
  const bundled = kind === "ffmpeg" ? "ffmpeg" : "ffprobe";
  const list = [
    env || "",
    path.join(here, "bin", bundled),
    path.join(here, "..", "..", "..", "bin", bundled),
    path.join(process.cwd(), "node_modules", "ffmpeg-static", "ffmpeg"),
    path.join(process.cwd(), "node_modules", "ffprobe-static", "bin", process.platform, process.arch, "ffprobe"),
    path.join("/var/task", "node_modules", "ffmpeg-static", "ffmpeg"),
    path.join("/var/task", "node_modules", "ffprobe-static", "bin", process.platform, process.arch, "ffprobe"),
  ];
  return list.filter(Boolean);
}

async function fromPackage(kind: Kind): Promise<string | null> {
  const packageName = kind === "ffmpeg" ? "ffmpeg-static" : "ffprobe-static";
  try {
    const loaded: any = await import(/* @vite-ignore */ packageName);
    const value = loaded?.default ?? loaded?.path ?? loaded;
    if (typeof value === "string" && existsSync(value)) return value;
    notes.push(`${packageName}: resolved ${typeof value === "string" ? value : "no path"} (missing)`);
    return null;
  } catch (error: any) {
    notes.push(`${packageName}: ${String(error?.code || error?.message || error).slice(0, 80)}`);
    return null;
  }
}

async function resolve(kind: Kind): Promise<string> {
  for (const candidate of candidates(kind)) {
    if (existsSync(candidate)) return candidate;
  }
  const fromModule = await fromPackage(kind);
  if (fromModule) return fromModule;
  return kind;
}

/** The ffmpeg and ffprobe this host should use. Resolved once and reused. */
export async function ffmpegPaths(): Promise<{ ffmpeg: string; ffprobe: string }> {
  if (cached) return cached;
  cached = { ffmpeg: await resolve("ffmpeg"), ffprobe: await resolve("ffprobe") };
  return cached;
}

/** What was looked for and what was there. Used when a job fails on a missing binary. */
export async function ffmpegDiagnostics(): Promise<string> {
  const resolved = await ffmpegPaths();
  const parts = [
    `cwd=${process.cwd()}`,
    `here=${here}`,
    `ffmpeg=${resolved.ffmpeg}(${existsSync(resolved.ffmpeg) ? "yes" : "no"})`,
    `ffprobe=${resolved.ffprobe}(${existsSync(resolved.ffprobe) ? "yes" : "no"})`,
  ];
  if (notes.length) parts.push(notes.join("; "));
  try {
    parts.push(`here/bin=[${readdirSync(path.join(here, "bin")).join(",")}]`);
  } catch {
    parts.push("here/bin=missing");
  }
  return parts.join(" | ").slice(0, 600);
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
