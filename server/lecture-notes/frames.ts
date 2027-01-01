/**
 * The pictures out of a recording.
 *
 * A lecture recording is mostly a person talking. The pictures worth keeping are
 * the ones where the board or the slide changes: a new drawing appears, a slide
 * advances, a diagram is put up. There is no honest way to pull a diagram out of
 * a video as anything other than an image, and handwriting on a board cannot be
 * read back reliably (Arabic handwriting least of all), so this file does the
 * narrow, true thing: find the moments the picture changed, keep one frame from
 * each, throw away the ones that are just a face, and hand each kept frame back
 * with the second it came from. The note places it there and captions it.
 *
 * Nothing here needs a model and nothing here needs an image library. ffmpeg
 * decodes the recording once into tiny raw frames, the comparison happens on
 * those bytes, and only the frames that survive are decoded again at full size.
 * That keeps the picture half of a lecture free, local, and off the network.
 */
import { execFile } from "node:child_process";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { ffmpegPaths } from "./ffmpeg.js";

const run = promisify(execFile);

/** The analysis frame size. Small on purpose: it only has to tell "changed" from "same". */
const ANALYSIS_WIDTH = 96;
const ANALYSIS_HEIGHT = 72;

export type FrameCandidate = {
  /** Seconds into the recording. */
  at: number;
  /** The frame as JPEG bytes, at the size it will be shown. */
  image: Buffer;
  width: number;
  height: number;
  /** How much the picture changed here, 0 to 1. Used to rank frames. */
  change: number;
};

export type FrameOptions = {
  /** How often to look at the picture, in seconds. */
  sampleEverySeconds?: number;
  /** Stop after this many seconds of recording. */
  maxSeconds?: number;
  /** Keep at most this many frames; a note reads better with a few good ones. */
  keep?: number;
  /** How much of the frame must change for it to count as a new picture. */
  minChange?: number;
  /** A frame this full of skin tones is the lecturer, not the board. */
  maxSkinRatio?: number;
  /**
   * Ignore the opening of the recording. A lecture recording usually starts with
   * a title card, a logo or a few seconds of black, and none of that belongs in a
   * student's note.
   */
  skipFirstSeconds?: number;
};

const DEFAULTS: Required<FrameOptions> = {
  sampleEverySeconds: 10,
  maxSeconds: 60 * 60 * 3,
  keep: 12,
  minChange: 0.02,
  maxSkinRatio: 0.55,
  skipFirstSeconds: 25,
};

/** Whether ffmpeg exists on this host. The serverless API has no ffmpeg; a worker does. */
export async function ffmpegAvailable(): Promise<boolean> {
  const { ffmpeg: ffmpegBin } = await ffmpegPaths();
  try {
    await run(ffmpegBin, ["-version"], { timeout: 5000 });
    return true;
  } catch {
    return false;
  }
}

/**
 * Samples the recording and picks the frames worth keeping.
 *
 * `input` is a local path or an https URL ffmpeg can read. One decode pass into
 * 96x72 raw frames is cheap enough to run on a three-hour recording, and it is
 * the only pass that touches the whole file.
 */
export async function extractFrames(input: string, options: FrameOptions = {}): Promise<FrameCandidate[]> {
  const settings = { ...DEFAULTS, ...options };
  const { ffmpeg: ffmpegBin } = await ffmpegPaths();
  const { stdout } = await run(
    ffmpegBin,
    [
      "-v", "error",
      "-t", String(settings.maxSeconds),
      "-i", input,
      "-vf", `fps=1/${settings.sampleEverySeconds},scale=${ANALYSIS_WIDTH}:${ANALYSIS_HEIGHT}`,
      "-f", "rawvideo",
      "-pix_fmt", "rgb24",
      "pipe:1",
    ],
    { timeout: 15 * 60 * 1000, maxBuffer: 512 * 1024 * 1024, encoding: "buffer" } as any,
  );

  const frameBytes = ANALYSIS_WIDTH * ANALYSIS_HEIGHT * 3;
  const frames = Math.floor(stdout.length / frameBytes);
  const kept: Array<{ at: number; change: number }> = [];
  let previous: Buffer | null = null;
  let lastKept: Buffer | null = null;

  for (let index = 0; index < frames; index += 1) {
    const frame = stdout.subarray(index * frameBytes, (index + 1) * frameBytes);
    const at = index * settings.sampleEverySeconds;
    if (at < settings.skipFirstSeconds) continue;
    const change = previous ? meanDifference(previous, frame) : 1;
    const skin = skinRatio(frame);
    previous = Buffer.from(frame);

    // A blank frame, a black frame or a title card has almost no detail in it.
    // Keeping one puts a logo in the middle of a student's note.
    if (detail(frame) < 6) continue;
    if (skin > settings.maxSkinRatio) continue;
    if (change < settings.minChange) continue;
    // Two frames that look the same are one picture; the second adds nothing.
    if (lastKept && meanDifference(lastKept, frame) < settings.minChange * 1.5) continue;

    lastKept = Buffer.from(frame);
    kept.push({ at, change });
  }

  // The strongest changes first, then back into the lecture's own order: a note
  // that follows the recording is worth more than one that follows how
  // interesting the pictures were.
  const strongest = [...kept].sort((a, b) => b.change - a.change).slice(0, settings.keep).sort((a, b) => a.at - b.at);

  const output: FrameCandidate[] = [];
  for (const candidate of strongest) {
    const index = Math.round(candidate.at / settings.sampleEverySeconds);
    const analysis = stdout.subarray(index * frameBytes, (index + 1) * frameBytes);
    const crop = contentBox(analysis);
    const box = boxOf(analysis, crop);
    // Inside the box, a frame still full of skin is the lecturer, not the board.
    if (skinRatio(box) > 0.3) continue;
    if (detail(box) < 10) continue;
    /**
     * Writing on a board is a field of short, high-contrast strokes; a person in
     * a room is smooth gradients. Measured on real lectures, board frames score
     * about 0.18-0.22 of pixels on an edge and a talking head about 0.07-0.14, so
     * this is what keeps a note from filling up with the lecturer's face when the
     * lecture has no board at all - which is a real case, since some doctors
     * record themselves talking.
     */
    if (edgeDensity(analysis) < 0.16) continue;
    const image = await frameAt(input, candidate.at, crop);
    if (image) output.push({ ...image, change: candidate.change });
  }
  return output;
}

/** Pulls one frame at an exact second, at display size, optionally cropped. */
export async function frameAt(
  input: string,
  seconds: number,
  crop?: { x: number; y: number; width: number; height: number },
): Promise<FrameCandidate | null> {
  const { ffmpeg: ffmpegBin } = await ffmpegPaths();
  const dir = await mkdtemp(path.join(tmpdir(), "lecture-frame-"));
  try {
    const file = path.join(dir, "one.jpg");
    await run(
      ffmpegBin,
      [
        "-v", "error", "-y", "-ss", String(seconds), "-i", input, "-frames:v", "1", "-update", "1",
        "-vf", crop
          ? `crop=iw*${crop.width}:ih*${crop.height}:iw*${crop.x}:ih*${crop.y},scale=min(960\\,iw):-2`
          : "scale=960:-2",
        "-q:v", "3", file,
      ],
      { timeout: 90_000 },
    );
    const image = await readFile(file);
    if (image.length === 0) return null;
    return { at: seconds, image, width: 960, height: 0, change: 0 };
  } catch {
    return null;
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

/**
 * The part of the frame the content is in.
 *
 * A lecture frame is usually a board on one side and a person on the other, and
 * the person moves. Scoring a grid of cells by how much edge detail they hold and
 * keeping the box around the strongest ones crops to the board: writing and
 * diagrams are dense, a wall and a face are not. Proportions are returned, so the
 * same box applies to the full-resolution frame.
 */
function contentBox(frame: Buffer): { x: number; y: number; width: number; height: number } {
  const cols = 6;
  const rows = 4;
  const cellW = Math.floor(ANALYSIS_WIDTH / cols);
  const cellH = Math.floor(ANALYSIS_HEIGHT / rows);
  const scores: number[] = [];
  for (let row = 0; row < rows; row += 1) {
    for (let col = 0; col < cols; col += 1) {
      let edges = 0;
      for (let y = row * cellH + 1; y < (row + 1) * cellH; y += 1) {
        for (let x = col * cellW + 1; x < (col + 1) * cellW; x += 1) {
          const i = (y * ANALYSIS_WIDTH + x) * 3;
          const left = (y * ANALYSIS_WIDTH + x - 1) * 3;
          const up = ((y - 1) * ANALYSIS_WIDTH + x) * 3;
          const diff = Math.abs(frame[i] - frame[left]) + Math.abs(frame[i] - frame[up]);
          if (diff > 24) edges += 1;
        }
      }
      scores.push(edges / (cellW * cellH));
    }
  }
  const max = Math.max(...scores);
  const threshold = max * 0.55;
  let minCol = cols;
  let maxCol = -1;
  let minRow = rows;
  let maxRow = -1;
  scores.forEach((score, index) => {
    if (score < threshold) return;
    const col = index % cols;
    const row = Math.floor(index / cols);
    minCol = Math.min(minCol, col);
    maxCol = Math.max(maxCol, col);
    minRow = Math.min(minRow, row);
    maxRow = Math.max(maxRow, row);
  });
  if (maxCol < 0) return { x: 0, y: 0, width: 1, height: 1 };
  const margin = 0.02;
  const x = Math.max(0, minCol / cols - margin);
  const y = Math.max(0, minRow / rows - margin);
  const width = Math.min(1 - x, (maxCol + 1) / cols - x + margin);
  const height = Math.min(1 - y, (maxRow + 1) / rows - y + margin);
  // A crop that keeps almost everything is not a crop; the person is then part of the picture.
  return width * height > 0.9 ? { x: 0, y: 0, width: 1, height: 1 } : { x, y, width, height };
}

/** The pixels inside a proportional box, for measuring what is actually in the crop. */
function boxOf(frame: Buffer, box: { x: number; y: number; width: number; height: number }): Buffer {
  const x0 = Math.round(box.x * ANALYSIS_WIDTH);
  const y0 = Math.round(box.y * ANALYSIS_HEIGHT);
  const w = Math.max(1, Math.round(box.width * ANALYSIS_WIDTH));
  const h = Math.max(1, Math.round(box.height * ANALYSIS_HEIGHT));
  const out = Buffer.alloc(w * h * 3);
  for (let y = 0; y < h; y += 1) {
    const from = ((y0 + y) * ANALYSIS_WIDTH + x0) * 3;
    frame.copy(out, y * w * 3, from, from + w * 3);
  }
  return out;
}

/**
 * How much of a frame is edges.
 *
 * Every pixel is compared with the one to its left and the one above it; a pixel
 * whose neighbours differ sharply is on an edge. Handwriting, printed text and
 * diagrams are made of such edges, faces and walls are not.
 */
function edgeDensity(frame: Buffer): number {
  let edges = 0;
  let total = 0;
  for (let y = 1; y < ANALYSIS_HEIGHT; y += 1) {
    for (let x = 1; x < ANALYSIS_WIDTH; x += 1) {
      const i = (y * ANALYSIS_WIDTH + x) * 3;
      const left = (y * ANALYSIS_WIDTH + x - 1) * 3;
      const up = ((y - 1) * ANALYSIS_WIDTH + x) * 3;
      total += 1;
      if (Math.abs(frame[i] - frame[left]) + Math.abs(frame[i] - frame[up]) > 24) edges += 1;
    }
  }
  return total === 0 ? 0 : edges / total;
}

/**
 * How much detail a frame has, as the average distance of its pixels from the
 * frame's own average brightness. A title card or a black frame scores near zero;
 * a board covered in writing scores high.
 */
function detail(frame: Buffer): number {
  let sum = 0;
  let count = 0;
  for (let i = 0; i < frame.length; i += 12) {
    sum += frame[i] + frame[i + 1] + frame[i + 2];
    count += 3;
  }
  if (count === 0) return 0;
  const mean = sum / count;
  let spread = 0;
  for (let i = 0; i < frame.length; i += 12) {
    spread += Math.abs(frame[i] - mean) + Math.abs(frame[i + 1] - mean) + Math.abs(frame[i + 2] - mean);
  }
  return spread / count;
}

/** Mean absolute difference of two frames, 0 to 1. */
function meanDifference(a: Buffer, b: Buffer): number {
  let total = 0;
  let count = 0;
  for (let i = 0; i < a.length; i += 12) {
    total += Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]);
    count += 3;
  }
  return count === 0 ? 0 : total / count / 255;
}

/**
 * How much of a frame looks like skin.
 *
 * This is not face detection and does not claim to be. It is the cheapest honest
 * filter for "this frame is the lecturer standing in front of the board": a
 * talking head fills a large part of the frame with the same warm tones, while a
 * board or a slide is mostly flat and pale. A frame it gets wrong costs one
 * picture in the note, not a wrong sentence.
 */
function skinRatio(frame: Buffer): number {
  let skin = 0;
  let total = 0;
  for (let i = 0; i < frame.length; i += 4 * 4) {
    const r = frame[i];
    const g = frame[i + 1];
    const b = frame[i + 2];
    total += 1;
    const max = Math.max(r, g, b);
    const min = Math.min(r, g, b);
    if (r > 95 && g > 40 && b > 20 && max - min > 15 && Math.abs(r - g) > 15 && r > g && r > b) skin += 1;
  }
  return total === 0 ? 0 : skin / total;
}
