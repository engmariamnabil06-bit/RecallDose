/**
 * What a lecture note is, as data.
 *
 * The note is not a transcript with headings on top: every point in it is tied
 * to the span of the recording it came from, so the student can jump back and
 * hear the doctor say it, and so the code can throw away anything the
 * transcript does not actually contain. That is the same trust rule the rest of
 * the product already uses for summaries and questions (study-tools/lecture.ts),
 * carried over to a recording.
 */

/** One point the doctor made, in the order it was made. */
export type NotePoint = {
  /** The point as the note states it, written to be read, not a raw transcript line. */
  text: string;
  /** Seconds into the recording where the doctor says this. */
  at: number;
  /**
   * The words from the transcript that support the point. Checked against the
   * transcript before the point is shown; a point whose quote is not there is
   * dropped rather than shown with a warning.
   */
  quote: string;
};

/** A term worth memorising, kept in the language of the lecture with an Arabic gloss. */
export type NoteTerm = {
  /** The term as the lecture says it, in English, e.g. "interventricular septum". */
  term: string;
  /** One line saying what it is, in the language of the lecture. */
  meaning: string;
  /** The same in Arabic, because that is how the material is actually revised. */
  arabic: string;
  at: number;
};

/** A frame captured from the recording, placed where it belongs in the flow. */
export type NoteFigure = {
  /** Seconds into the recording where the picture is worth keeping. */
  at: number;
  /** One line saying what the picture shows. */
  caption: string;
  /** Storage key for the captured image. */
  storageKey: string;
  width: number;
  height: number;
};

export type NoteSection = {
  /** Heading taken from the lecture's own order and subject, not a generic template. */
  heading: string;
  /** The heading in Arabic, for the Arabic reading of the same note. */
  arabicHeading: string;
  at: number;
  points: NotePoint[];
  /** Terms introduced in this section. */
  terms: NoteTerm[];
  /** Pictures that belong to this section. */
  figures: NoteFigure[];
};

/** One practice question drawn from this lecture, for the end of the note. */
export type NoteQuestion = {
  stem: string;
  answer: string;
  /** Where in the recording the answer comes from. */
  at: number;
  quote: string;
};

/**
 * A question the doctor would ask in the practical, drawn from this lecture.
 *
 * The practical is the part of the exam students fear most, and the lecture is
 * where its questions come from: what is this structure, what happens if it is
 * low, why does this patient get tetany. Each one keeps the second it came from
 * so a student can hear the answer in the doctor's own voice.
 */
export type PracticalQuestion = {
  prompt: string;
  answer: string;
  at: number;
  quote: string;
};

/** A stretch of the recording the note could not use, said out loud instead of filled in. */
export type NoteGap = {
  from: number;
  to: number;
  /** What is wrong with it, in the language of the note. */
  reason: string;
};

/** One part of the lecture, as a box on the map. */
export type MapNode = {
  id: string;
  /** How the doctor says it, in Arabic. */
  arabic: string;
  /** The medical term in English. */
  english: string;
  /** The second it is taught. */
  at: number;
  /** Sideways placement: 0 main line, -1 cause, 1 side branch, 2 clinical corner. */
  lane: number;
  kind: string;
};

/** A relation the doctor actually stated, drawn as an arrow with his own words. */
export type MapEdge = { from: string; to: string; label: string; at: number };

/** The free layer: the lecture as one connected drawing. */
export type LectureMap = {
  title: string;
  arabicTitle: string;
  durationSeconds: number;
  nodes: MapNode[];
  edges: MapEdge[];
  /** Parts dropped because their quote was not in the transcript. */
  dropped: number;
};

export type LectureNote = {
  title: string;
  /** The lecture's own order: sections appear in the order they were taught. */
  sections: NoteSection[];
  questions: NoteQuestion[];
  /** Questions in the shape the practical takes them. */
  practical: PracticalQuestion[];
  gaps: NoteGap[];
  /** Seconds of recording the note covers, or the last page of a document. */
  durationSeconds: number;
  /** What a point's reference means: a second in the recording, or a page. */
  unit: "second" | "page";
  /** Which transcriber produced the transcript, so a bad note can be traced. */
  transcriber: string;
  /** How many points and questions the grounding check removed. */
  dropped: number;
  /** Seconds of new audio this note cost the student; 0 when it came from the cache. */
  countedSeconds?: number;
  /** The free layer that always comes with the lecture. */
  map?: LectureMap;
  createdAt: string;
};

/** What the source of a lecture is: a file the student uploaded, or a link they pasted. */
export type LectureSource =
  | { kind: "upload"; fileName: string; mimeType: string; bytes: number; path: string }
  | { kind: "link"; url: string; host: string };

/** Where the note is in its life. A lecture takes minutes, so it is a job, not a request. */
export type LectureNoteStatus = "queued" | "transcribing" | "structuring" | "ready" | "failed";
