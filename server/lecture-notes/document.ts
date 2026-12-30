/**
 * A note from a document instead of a recording.
 *
 * Most lectures arrive twice: once spoken in the hall, once as the doctor's PDF
 * or slide deck. The second form needs no transcription at all - the text is
 * already there - so it costs nothing per minute, works when the audio is
 * unusable, and is the path that should always be tried first when a student has
 * the material.
 *
 * The note keeps the same shape as a recording's note, with one difference: the
 * reference on each point is a page instead of a second, because that is how the
 * student finds it again.
 */
import { buildNote, captionFor } from "./note.js";
import type { LectureNote } from "./types.js";
import type { TranscriptSegment } from "./transcript.js";

export type DocumentPage = { page: number; text: string };

/** Turns extracted pages into the segments the note builder works on. */
export function pagesToSegments(pages: DocumentPage[]): TranscriptSegment[] {
  return pages
    .filter((page) => page.text.trim().length > 0)
    .map((page) => ({ start: page.page, end: page.page, text: page.text.replace(/\s+/g, " ").trim() }));
}

export async function buildDocumentNote(input: {
  title: string;
  pages: DocumentPage[];
  write: (prompt: string) => Promise<string>;
}): Promise<LectureNote> {
  const segments = pagesToSegments(input.pages);
  const lastPage = segments.length ? segments[segments.length - 1].end : 0;
  const note = await buildNote({
    title: input.title,
    segments,
    frames: [],
    durationSeconds: lastPage,
    transcriber: "document text",
    write: input.write,
    storeFigure: async () => null,
  });
  for (const section of note.sections) {
    for (const figure of section.figures) figure.caption = captionFor(section, figure.at);
  }
  return { ...note, unit: "page" };
}
