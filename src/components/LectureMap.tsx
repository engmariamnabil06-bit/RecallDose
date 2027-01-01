import { useMemo } from "react";

/**
 * The lecture as one connected drawing.
 *
 * This is the free layer, so it is the first thing a student sees and it has to
 * work on a phone: boxes down the page in the order the lecture was taught, lanes
 * for causes and side branches, arrows carrying the doctor's own words. Backward
 * links (a stimulus taught late that explains something taught early) run down the
 * margin as dashed lines, because they are "because of" links, not sequence.
 */

export type MapNode = { id: string; arabic: string; english: string; at: number; lane: number; kind: string };
export type MapEdge = { from: string; to: string; label: string; at: number };
export type LectureMap = { title: string; arabicTitle: string; durationSeconds: number; nodes: MapNode[]; edges: MapEdge[] };

const BOX_W = 210;
const BOX_H = 66;
const LANE_W = 236;
const ROW_GAP = 112;
const PAD = 24;

const palette: Record<string, [string, string]> = {
  organ: ["#0f6b62", "#e8f3f1"],
  hormone: ["#1d4ed8", "#eaf0fe"],
  receptor: ["#7c3aed", "#f3edfe"],
  process: ["#0e7490", "#e6f6fa"],
  stimulus: ["#b45309", "#fdf3e7"],
  clinical: ["#b91c1c", "#fdeeee"],
  fact: ["#4b5563", "#f1f3f5"],
  concept: ["#334155", "#eef1f5"],
};

const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(Math.round(seconds % 60)).padStart(2, "0")}`;

export default function LectureMap({ map }: { map: LectureMap }) {
  const layout = useMemo(() => {
    const lanes = [...new Set(map.nodes.map((node) => node.lane ?? 0))].sort((a, b) => a - b);
    const laneIndex = new Map(lanes.map((lane, index) => [lane, index]));
    const ordered = [...map.nodes].sort((a, b) => a.at - b.at);
    const rowOf = new Map(ordered.map((node, index) => [node.id, index]));
    const width = PAD * 2 + lanes.length * LANE_W;
    const height = PAD * 2 + ordered.length * ROW_GAP;
    const centre = (node: MapNode) => ({
      x: PAD + ((laneIndex.get(node.lane ?? 0) ?? 0) + 0.5) * LANE_W,
      y: PAD + ((rowOf.get(node.id) ?? 0) + 0.5) * ROW_GAP,
    });
    return { ordered, centre, width, height };
  }, [map]);

  const { ordered, centre, width, height } = layout;

  return (
    <div className="lm-wrap">
      <svg viewBox={`0 0 ${width} ${height}`} className="lm-svg" role="img" aria-label={map.arabicTitle}>
        <defs>
          <marker id="lm-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
            <path d="M 0 0 L 10 5 L 0 10 z" fill="#9fb3b0" />
          </marker>
        </defs>

        {map.edges.map((edge, index) => {
          const from = map.nodes.find((node) => node.id === edge.from);
          const to = map.nodes.find((node) => node.id === edge.to);
          if (!from || !to) return null;
          const a = centre(from);
          const b = centre(to);
          const backwards = to.at < from.at;
          if (backwards) {
            const corridor = width - 8 - index * 12;
            const d = `M ${a.x + BOX_W / 2} ${a.y} L ${corridor} ${a.y} L ${corridor} ${b.y} L ${b.x + BOX_W / 2} ${b.y}`;
            return (
              <g key={`${edge.from}-${edge.to}`}>
                <path d={d} fill="none" stroke="#c9a06a" strokeWidth={1.6} strokeDasharray="5 4" markerEnd="url(#lm-arrow)" />
                {edge.label ? (
                  <text x={corridor - 4} y={b.y - 8} textAnchor="end" className="lm-label">
                    {edge.label}
                  </text>
                ) : null}
              </g>
            );
          }
          const midY = a.y + (b.y - a.y) * 0.45;
          const d =
            Math.abs(a.x - b.x) < 4
              ? `M ${a.x} ${a.y + BOX_H / 2} L ${b.x} ${b.y - BOX_H / 2}`
              : `M ${a.x} ${a.y + BOX_H / 2} L ${a.x} ${midY} L ${b.x} ${midY} L ${b.x} ${b.y - BOX_H / 2}`;
          return (
            <g key={`${edge.from}-${edge.to}`}>
              <path d={d} fill="none" stroke="#9fb3b0" strokeWidth={1.6} markerEnd="url(#lm-arrow)" />
              {edge.label ? (
                <text x={(a.x + b.x) / 2} y={midY - 6} textAnchor="middle" className="lm-label">
                  {edge.label}
                </text>
              ) : null}
            </g>
          );
        })}

        {ordered.map((node) => {
          const { x, y } = centre(node);
          const [ink, fill] = palette[node.kind] ?? palette.concept;
          return (
            <g key={node.id}>
              <rect x={x - BOX_W / 2} y={y - BOX_H / 2} width={BOX_W} height={BOX_H} rx={12} fill={fill} stroke={ink} strokeWidth={1.4} />
              <text x={x} y={y - 9} textAnchor="middle" className="lm-ar" fill={ink}>
                {node.arabic}
              </text>
              <text x={x} y={y + 9} textAnchor="middle" className="lm-en">
                {node.english}
              </text>
              <text x={x} y={y + 25} textAnchor="middle" className="lm-t" fill={ink}>
                {clock(node.at)}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}
