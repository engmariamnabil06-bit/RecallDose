/**
 * The lecture as one connected drawing.
 *
 * This is the free layer, and it has to be worth having on its own: a student who
 * reads nothing else should see how the lecture hangs together - which idea led
 * to which, what the doctor kept coming back to, and where in the recording each
 * part lives.
 *
 * So it is built from relations, not from a summary. The model is asked for the
 * lecture's own ideas as nodes, the links it actually stated as edges with the
 * words it used on them, and the second each was taught. A node whose quote is not
 * in the transcript is dropped, the same rule the note follows, because a map
 * with an invented arrow is worse than a map with fewer arrows: it teaches
 * something the doctor never said.
 */
import { quoteAppearsIn } from "../study-tools/grounding.js";
import type { LectureMap, MapEdge, MapNode } from "./types.js";
import type { TranscriptSegment } from "./transcript.js";
import { formatTime } from "./transcript.js";

/** How much transcript one map pass sees. A map of a whole lecture fits one pass. */
const WINDOW_CHARS = 9000;

/** A map with more parts than this stops being a picture and becomes a page of text. */
const MAX_NODES = 22;

export type BuildMapOptions = {
  title: string;
  segments: TranscriptSegment[];
  durationSeconds: number;
  write: (prompt: string) => Promise<string>;
};

export async function buildMap(options: BuildMapOptions): Promise<LectureMap> {
  const transcript = options.segments.map((segment) => segment.text).join(" ");
  const windows = windowSegments(options.segments);
  const nodes: MapNode[] = [];
  const edges: MapEdge[] = [];
  let dropped = 0;

  for (const window of windows) {
    let parsed: { nodes?: any[]; edges?: any[] };
    try {
      parsed = parseMap(await options.write(mapPrompt(window, options.title)));
    } catch {
      continue;
    }

    for (const node of parsed.nodes ?? []) {
      if (nodes.length >= MAX_NODES) break;
      if (!node?.arabic || !node?.quote) continue;
      if (!quoteAppearsIn(transcript, String(node.quote))) {
        dropped += 1;
        continue;
      }
      const id = String(node.id ?? "").trim();
      if (!id || nodes.some((existing) => existing.id === id)) continue;
      nodes.push({
        id,
        arabic: String(node.arabic).trim(),
        english: String(node.english ?? "").trim(),
        at: clampTime(node.at, options.durationSeconds),
        lane: Number.isFinite(Number(node.lane)) ? Math.max(-1, Math.min(2, Math.round(Number(node.lane)))) : 0,
        kind: String(node.kind ?? "concept"),
      });
    }

    for (const edge of parsed.edges ?? []) {
      const from = String(edge?.from ?? "");
      const to = String(edge?.to ?? "");
      if (!nodes.some((node) => node.id === from) || !nodes.some((node) => node.id === to)) continue;
      if (edges.some((existing) => existing.from === from && existing.to === to)) continue;
      edges.push({
        from,
        to,
        label: String(edge.label ?? "").trim(),
        at: clampTime(edge.at, options.durationSeconds),
      });
    }
  }

  // The drawing is read top to bottom in the lecture's own order, so the parts
  // are stored in that order whatever order the passes returned them in.
  nodes.sort((a, b) => a.at - b.at);
  return {
    title: options.title,
    arabicTitle: `خريطة المحاضرة — ${options.title}`,
    durationSeconds: Math.round(options.durationSeconds),
    nodes,
    edges,
    dropped,
  };
}

function windowSegments(segments: TranscriptSegment[]): TranscriptSegment[][] {
  const windows: TranscriptSegment[][] = [];
  let current: TranscriptSegment[] = [];
  let size = 0;
  for (const segment of segments) {
    current.push(segment);
    size += segment.text.length + 8;
    if (size >= WINDOW_CHARS) {
      windows.push(current);
      current = [];
      size = 0;
    }
  }
  if (current.length) windows.push(current);
  return windows.length ? windows : [[]];
}

function mapPrompt(window: TranscriptSegment[], title: string): string {
  const lines = window.map((segment) => `[${formatTime(segment.start)}] ${segment.text}`).join("\n");
  return `You are drawing one map of a medical lecture for an Egyptian medical student. The map is a single connected drawing, not a list.

LECTURE: ${title}

TRANSCRIPT (the number in brackets is the second in the recording):
"""
${lines}
"""

Write JSON only:
{"nodes":[{"id":"short-id","arabic":"الفكرة بالمصري","english":"English term","at":0,"lane":0,"kind":"organ|hormone|receptor|process|stimulus|clinical|fact","quote":"..."}],
 "edges":[{"from":"id","to":"id","label":"اللي بيربطهم بكلام الدكتور","at":0}]}

Rules:
- 8 to 18 nodes for this part. Each node is one idea the doctor actually taught, not a sentence from the transcript.
- "arabic" is how the doctor says it (مصري قصير)، و"english" هو المصطلح الطبي بالإنجليزي.
- "quote" must be words copied from the transcript that support the node. A node without a real quote is deleted.
- "at" is the second where it is taught.
- "lane" places the node sideways: 0 = the main line of the lecture, -1 = a stimulus or cause that feeds the main line, 1 = a side branch (receptor types, comparisons), 2 = a clinical corner (a case, a treatment).
- "edges" are relations the doctor actually stated: "بتفرز", "بيقلل", "محفّز لـ", "مقارنة مع". No edge without a reason in the transcript.
- Never invent a relation to make the picture look complete. An incomplete map that is true is the point.`;
}

function parseMap(text: string): { nodes?: any[]; edges?: any[] } {
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start === -1 || end === -1) throw new Error("NO_JSON");
  return JSON.parse(text.slice(start, end + 1));
}

function clampTime(value: unknown, duration: number): number {
  const seconds = Number(value);
  if (!Number.isFinite(seconds) || seconds < 0) return 0;
  return Math.min(Math.round(seconds), Math.max(0, Math.round(duration)));
}
