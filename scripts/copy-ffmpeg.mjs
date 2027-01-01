/**
 * Puts the two media binaries where the compiled API can see them.
 *
 * A Vercel function only has the files that travelled with it, and a binary that
 * is reached through a package path is invisible to the bundler's dependency
 * trace. So the build copies both binaries next to the compiled lecture-notes
 * modules, which do travel, and `server/lecture-notes/ffmpeg.ts` looks there
 * first. A host that has ffmpeg on the PATH is unaffected: this only writes into
 * the build output.
 */
import { chmodSync, copyFileSync, existsSync, mkdirSync } from "node:fs";
import path from "node:path";

const target = path.join("api", "_server", "server", "lecture-notes", "bin");
mkdirSync(target, { recursive: true });

const pairs = [
  [path.join("node_modules", "ffmpeg-static", "ffmpeg"), path.join(target, "ffmpeg")],
  [path.join("node_modules", "ffprobe-static", "bin", process.platform, process.arch, "ffprobe"), path.join(target, "ffprobe")],
];

let copied = 0;
for (const [from, to] of pairs) {
  if (!existsSync(from)) {
    console.warn(`copy-ffmpeg: ${from} is not there`);
    continue;
  }
  copyFileSync(from, to);
  chmodSync(to, 0o755);
  copied += 1;
}
console.log(`copy-ffmpeg: ${copied} of ${pairs.length} binaries placed in ${target}`);
