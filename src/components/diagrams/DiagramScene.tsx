/**
 * The drawing a scene shows.
 *
 * A video is supposed to show the thing, not describe it. But a medical drawing
 * that is wrong is worse than no drawing, so nothing here is invented at
 * generation time: every structure is a checked, open-licensed file with named
 * parts, and the model only chooses which one fits the lecture, what each part
 * is called in Arabic, which parts to light up, and where the flow goes. That is
 * the whole split - the shape is the library's, the meaning is the lecture's.
 *
 * The names live in their own column beside the drawing, never on top of it. A
 * label printed across an anatomy plate is the difference between a diagram and
 * a smudge, and the model's own words are what the column shows.
 */
import { ASSETS, ASSET_FOR_TYPE, type Asset } from "./catalogue";

export type DiagramSpec = {
  /** Which structure to draw. */
  type: string;
  /** Part ids to light up, in the order the narration reaches them. */
  focus: string[];
  /** Arabic name for a part, as the lecture names it. */
  labels: { part: string; text: string }[];
  /** Where something travels, and what it is. */
  flow: { from: string; to: string; kind: "blood" | "filtrate" | "reabsorb" | "secrete" }[];
  /** One line under the drawing, when the lecture gives a number worth stating. */
  caption?: string;
};

export const FLOW_COLORS: Record<string, string> = {
  blood: "#E0576B",
  filtrate: "#8FD0FF",
  reabsorb: "#5BE49B",
  secrete: "#FFB84D",
};

/** The drawing a diagram type uses, or null when the library has none. */
export function assetFor(type: string): Asset | null {
  return ASSETS[ASSET_FOR_TYPE[type] ?? ""] ?? null;
}

/**
 * One scene's drawing. `active` is the part the narration has reached; a scene
 * whose type is not in the library gets nothing rather than a wrong picture.
 */
export default function DiagramScene({ spec, active }: { spec: DiagramSpec; active: string | null }) {
  const asset = assetFor(spec.type);
  if (!asset) return null;

  const width = 800;
  const height = Math.round((asset.height / asset.width) * width);
  const on = (id: string) => active === id;
  const px = (x: number) => x * width;
  const py = (y: number) => y * height;

  // A wide plate has less vertical room than a tall one, so it is framed
  // inside the card instead of floating in the middle of it.
  const wide = height < width * 0.45;

  const shown = spec.labels.some((item) => spec.focus.includes(item.part))
    ? spec.labels.filter((item) => spec.focus.includes(item.part))
    : spec.labels;

  return (
    <div className="dg-wrap">
      <div className={`dg-plate${wide ? " is-wide" : ""}`}>
        <svg viewBox={`0 0 ${width} ${height}`} className="dg-svg" role="img" aria-label={asset.title}>
          <image href={asset.file} x={0} y={0} width={width} height={height} />

          {/* the part the narration has reached */}
          {Object.entries(asset.parts).map(([id, spot]) => (
            <circle
              key={id}
              cx={px(spot.x)}
              cy={py(spot.y)}
              r={spot.r * width}
              fill={on(id) ? "rgba(179,166,217,0.20)" : "transparent"}
              stroke={on(id) ? "#F5F5F7" : "transparent"}
              strokeWidth={3}
              strokeDasharray={on(id) ? "10 8" : undefined}
            />
          ))}

          {/* flow: only the journeys the lecture names */}
          {spec.flow.map((item, index) => {
            const points = asset.paths[`${item.from}>${item.to}`];
            if (!points) return null;
            const d = points.map((point, position) => `${position === 0 ? "M" : "L"} ${px(point.x)} ${py(point.y)}`).join(" ");
            const color = FLOW_COLORS[item.kind] ?? FLOW_COLORS.blood;
            return (
              <g key={`${item.from}-${item.to}-${index}`}>
                <path d={d} fill="none" stroke={color} strokeWidth={4} strokeOpacity={0.45} strokeLinecap="round" />
                {[0, 1, 2].map((dot) => (
                  <circle key={dot} r={9} fill={color}>
                    <animateMotion dur="2.6s" repeatCount="indefinite" begin={`${dot * 0.85}s`} path={d} />
                  </circle>
                ))}
              </g>
            );
          })}
        </svg>
      </div>

      {/* The names, in their own column: the model's wording, clean type, and the
          one being spoken lit up. */}
      <ul className="dg-labels">
        {shown.map((item) => (
          <li key={item.part} className={on(item.part) ? "is-on" : ""}>
            <span className="dg-dot" aria-hidden="true" />
            {item.text}
          </li>
        ))}
      </ul>
    </div>
  );
}
