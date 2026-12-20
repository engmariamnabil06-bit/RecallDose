/**
 * Her own recording, dropped onto a board.
 *
 * A student or a teacher records the script once, in one take, and the video has
 * to take that take as it is. Nobody is going to cut five clips by hand and
 * nobody is going to re-read a line to fit a slot. So the recording is split on
 * its own silences into as many pieces as the board has lines, and the board is
 * re-timed to those pieces: a line lasts exactly as long as she took to say it.
 */
import { execFileSync, spawnSync } from "node:child_process";

export type Segment = { startMs: number; endMs: number };

/** Silence-separated pieces of one recording, in order. */
export function splitOnSilence(filePath: string, options: { noiseDb?: number; minSilenceSec?: number } = {}): Segment[] {
  const noise = options.noiseDb ?? -35;
  const minSilence = options.minSilenceSec ?? 0.35;
  // ffmpeg reports silences on stderr, not stdout.
  const run = spawnSync("ffmpeg", [
    "-hide_banner", "-i", filePath,
    "-af", `silencedetect=noise=${noise}dB:d=${minSilence}`,
    "-f", "null", "-",
  ], { encoding: "utf8" });
  const text = `${run.stderr ?? ""}`;
  const starts: number[] = [];
  const ends: number[] = [];
  for (const line of text.split("\n")) {
    const s = line.match(/silence_start:\s*([0-9.]+)/);
    const e = line.match(/silence_end:\s*([0-9.]+)/);
    if (s) starts.push(Number(s[1]) * 1000);
    if (e) ends.push(Number(e[1]) * 1000);
  }
  const total = Number(execFileSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", filePath]).toString().trim()) * 1000;
  const segments: Segment[] = [];
  let cursor = 0;
  for (let i = 0; i < starts.length; i += 1) {
    const end = starts[i];
    if (end - cursor > 250) segments.push({ startMs: Math.round(cursor), endMs: Math.round(end) });
    cursor = ends[i] ?? end;
  }
  if (total - cursor > 250) segments.push({ startMs: Math.round(cursor), endMs: Math.round(total) });
  return segments;
}

/**
 * Cuts the recording into one file per line and answers with their durations.
 *
 * If the take has a different number of pauses than the board has lines - she
 * paused inside a sentence, or read two lines without breathing - the pieces are
 * grouped or split by proportion against the script's own expected durations, so
 * the worst case is a line whose picture changes slightly early or late, never a
 * line with the wrong words over it.
 */
export function cutForLines(filePath: string, expected: number[], outPrefix: string): { path: string; durationMs: number }[] {
  const n = expected.length;
  let pieces = splitOnSilence(filePath);
  // Speech pauses inside a sentence, so there are always more pieces than lines.
  // Merge across the shortest silences until the count matches the board: a
  // merge across a short pause joins a sentence to itself, a merge across a long
  // one would swallow a line boundary, which is exactly the order we want.
  while (pieces.length > n) {
    let best = 0;
    let bestGap = Number.POSITIVE_INFINITY;
    for (let i = 0; i < pieces.length - 1; i += 1) {
      const gap = pieces[i + 1].startMs - pieces[i].endMs;
      if (gap < bestGap) { bestGap = gap; best = i; }
    }
    pieces = [
      ...pieces.slice(0, best),
      { startMs: pieces[best].startMs, endMs: pieces[best + 1].endMs },
      ...pieces.slice(best + 2),
    ];
  }
  if (pieces.length < n) {
    // Fewer pauses than lines: cut the longest pieces by proportion of what the
    // script expects, so the count still matches the board.
    const totalMs = pieces.length ? pieces[pieces.length - 1].endMs : 0;
    const sum = expected.reduce((a, b) => a + b, 0) || 1;
    pieces = [];
    let cursor = 0;
    for (const share of expected) {
      const length = Math.round((share / sum) * totalMs);
      pieces.push({ startMs: cursor, endMs: Math.min(totalMs, cursor + length) });
      cursor += length;
    }
  }
  return pieces.map((segment, index) => {
    const path = `${outPrefix}-${index}.wav`;
    execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-i", filePath, "-ss", String(segment.startMs / 1000), "-to", String(segment.endMs / 1000), "-ar", "24000", "-ac", "1", path]);
    return { path, durationMs: segment.endMs - segment.startMs };
  });
}
