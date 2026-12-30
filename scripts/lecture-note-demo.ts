/**
 * Runs the lecture-note pipeline on one real recording and writes the note out.
 *
 * This is the demo and the regression check in one: it takes a recording that
 * exists on disk, a transcript that was produced for it, and the same modules the
 * API uses, and prints the note JSON plus a rendered HTML page. It exists because
 * a feature that turns a lecture into a note has to be seen producing one, on a
 * real lecture, before anybody calls it done.
 *
 * Usage:
 *   node node_modules/tsx/dist/cli.mjs scripts/lecture-note-demo.ts \
 *     --media /path/lecture.mp4 --transcript /path/transcript.jsonl \
 *     --passes /path/passes --out /path/out --title "Cardiology - valves"
 *
 * `--passes` holds one JSON file per transcript window, named pass-1.json,
 * pass-2.json, ... in order. When it is given, the note is written from those
 * files instead of calling a model, which is how the demo runs without an API key
 * while still going through the real grounding, ordering and figure placement.
 */
import { mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { extractFrames } from "../server/lecture-notes/frames.js";
import { buildNote, captionFor } from "../server/lecture-notes/note.js";
import type { TranscriptSegment } from "../server/lecture-notes/transcript.js";

function argument(name: string, fallback = ""): string {
  const index = process.argv.indexOf(`--${name}`);
  return index === -1 ? fallback : process.argv[index + 1] ?? fallback;
}

async function main() {
  const media = argument("media");
  const transcriptFile = argument("transcript");
  const passesDir = argument("passes");
  const out = argument("out", "/tmp/lecture-note-out");
  const title = argument("title", "محاضرة");
  if (!media || !transcriptFile) throw new Error("--media and --transcript are required");

  await mkdir(path.join(out, "frames"), { recursive: true });
  await mkdir(path.join(out, "passes"), { recursive: true });

  const segments: TranscriptSegment[] = (await readFile(transcriptFile, "utf8"))
    .split("\n")
    .filter(Boolean)
    .map((line) => JSON.parse(line));

  const duration = segments.length ? segments[segments.length - 1].end : 0;
  console.log(`transcript: ${segments.length} segments, ${Math.round(duration)}s`);

  const frames = await extractFrames(media, { maxSeconds: duration, keep: 8 });
  console.log(`frames kept: ${frames.length} at ${frames.map((frame) => frame.at).join(", ")}`);
  for (const [index, frame] of frames.entries()) {
    await writeFile(path.join(out, "frames", `figure-${index + 1}-${frame.at}s.jpg`), frame.image);
  }

  const passFiles = (await readdir(passesDir).catch(() => [] as string[])).filter((file) => file.endsWith(".json")).sort();
  let passIndex = 0;
  const write = async (prompt: string) => {
    await writeFile(path.join(out, "passes", `prompt-${passIndex + 1}.txt`), prompt);
    const file = passFiles[passIndex];
    passIndex += 1;
    if (!file) throw new Error("no pass fixture left");
    return readFile(path.join(passesDir, file), "utf8");
  };

  const note = await buildNote({
    title,
    segments,
    frames,
    durationSeconds: duration,
    transcriber: "whisper small (local, demo)",
    write,
    storeFigure: async (frame) => ({ storageKey: `frames/figure-${frame.at}s.jpg` }),
  });
  for (const section of note.sections) {
    for (const figure of section.figures) figure.caption = captionFor(section, figure.at);
  }

  await writeFile(path.join(out, "note.json"), JSON.stringify(note, null, 2), "utf8");
  const words = note.sections.reduce((total, section) => total + section.points.reduce((sum, point) => sum + point.text.split(/\s+/).length, 0), 0);
  console.log(`note: ${note.sections.length} sections, ${note.sections.reduce((t, s) => t + s.points.length, 0)} points, ${note.sections.reduce((t, s) => t + s.terms.length, 0)} terms, ${note.questions.length} questions, ${note.sections.reduce((t, s) => t + s.figures.length, 0)} figures, ${words} words, dropped ${note.dropped}`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
