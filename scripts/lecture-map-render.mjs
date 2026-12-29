/**
 * Renders a lecture map: one connected drawing instead of a list.
 *
 * The map is the free tier of a lecture note, so it has to stand on its own: a
 * student who reads nothing else should see how the lecture hangs together, in
 * the order it was taught, with the recording's own second on every part so a
 * doubtful piece can be checked in one tap.
 *
 * Layout is deterministic and needs no graph library: parts are placed in rows by
 * the second they were taught, and in columns by the lane the note assigned them
 * (main line, side branch, clinical corner). Arrows are drawn as curves between
 * the boxes they connect, and every arrow carries the words the doctor used.
 */
import { readFile, writeFile } from "node:fs/promises";

const arg = (name, fallback = "") => {
  const index = process.argv.indexOf(`--${name}`);
  return index === -1 ? fallback : process.argv[index + 1] ?? fallback;
};

const map = JSON.parse(await readFile(arg("map"), "utf8"));
const out = arg("out");

const mmss = (s) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, "0")}`;
const esc = (v = "") => String(v).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** Box geometry. Width and height are fixed so the drawing stays readable on a phone. */
const BOX_W = 250;
const BOX_H = 78;
const LANE_W = 320;
const ROW_GAP = 132;
const PAD = 40;

const lanes = [...new Set(map.nodes.map((node) => node.lane ?? 0))].sort((a, b) => a - b);
const laneIndex = new Map(lanes.map((lane, index) => [lane, index]));
const ordered = [...map.nodes].sort((a, b) => a.at - b.at);
const rows = new Map();
ordered.forEach((node, index) => rows.set(node.id, index));

const width = PAD * 2 + lanes.length * LANE_W;
const height = PAD * 2 + ordered.length * ROW_GAP;

const centre = (node) => ({
  x: PAD + (laneIndex.get(node.lane ?? 0) + 0.5) * LANE_W,
  y: PAD + (rows.get(node.id) + 0.5) * ROW_GAP,
});

const palette = {
  organ: ["#0f6b62", "#e8f3f1"],
  hormone: ["#1d4ed8", "#eaf0fe"],
  receptor: ["#7c3aed", "#f3edfe"],
  process: ["#0e7490", "#e6f6fa"],
  stimulus: ["#b45309", "#fdf3e7"],
  clinical: ["#b91c1c", "#fdeeee"],
  fact: ["#4b5563", "#f1f3f5"],
  concept: ["#334155", "#eef1f5"],
};

const nodeSvg = ordered
  .map((node) => {
    const { x, y } = centre(node);
    const [ink, fill] = palette[node.kind] ?? palette.concept;
    return `<g class="node">
      <rect x="${x - BOX_W / 2}" y="${y - BOX_H / 2}" width="${BOX_W}" height="${BOX_H}" rx="14" fill="${fill}" stroke="${ink}" stroke-width="1.6"/>
      <text x="${x}" y="${y - 12}" text-anchor="middle" class="ar" fill="${ink}">${esc(node.arabic)}</text>
      <text x="${x}" y="${y + 10}" text-anchor="middle" class="en" fill="#5b6b76">${esc(node.english)}</text>
      <text x="${x}" y="${y + 29}" text-anchor="middle" class="t" fill="${ink}">${mmss(node.at)}</text>
    </g>`;
  })
  .join("\n");

// Backward links each get their own corridor on the outer margin, so three of
// them do not draw on top of each other.
let corridorIndex = 0;
const edgeSvg = (map.edges ?? [])
  .map((edge) => {
    const from = map.nodes.find((node) => node.id === edge.from);
    const to = map.nodes.find((node) => node.id === edge.to);
    if (!from || !to) return "";
    const a = centre(from);
    const b = centre(to);
    const downward = b.y > a.y;
    const backwards = to.at < from.at;

    /**
     * Right-angled routing: leave the box from its bottom, drop to a lane between
     * the two rows, cross to the target's column, then come down into it. Straight
     * diagonals across the page read as a web; a line that turns once is easy to
     * follow with a finger on a phone.
     */
    let d;
    let labelX;
    let labelY;
    if (backwards) {
      /**
       * A link that points back up the page is a "because of" link, not a
       * sequence: a stimulus taught late still explains something taught early.
       * Those are routed along the outer margin instead of cutting across the
       * drawing, so the eye can tell the two kinds of arrow apart at a glance.
       */
      corridorIndex += 1;
      const corridor = width - 12 - corridorIndex * 16;
      d = `M ${a.x + BOX_W / 2} ${a.y} L ${corridor} ${a.y} L ${corridor} ${b.y} L ${b.x + BOX_W / 2} ${b.y}`;
      labelX = corridor - 6;
      labelY = b.y - 10;
      return `<g class="edge">
        <path d="${d}" fill="none" stroke="#c9a06a" stroke-width="1.8" stroke-dasharray="5 4" marker-end="url(#arrow)"/>
        ${edge.label ? `<text x="${labelX}" y="${labelY}" text-anchor="end" class="label">${esc(edge.label)}</text>` : ""}
      </g>`;
    }
    if (Math.abs(a.x - b.x) < 4) {
      d = `M ${a.x} ${a.y + BOX_H / 2} L ${b.x} ${b.y - BOX_H / 2}`;
      labelX = a.x + 56;
      labelY = (a.y + b.y) / 2;
    } else {
      const midY = downward ? a.y + (b.y - a.y) * 0.45 : a.y + BOX_H / 2 + 26;
      const entryY = b.y - BOX_H / 2;
      d = `M ${a.x} ${a.y + BOX_H / 2} L ${a.x} ${midY} L ${b.x} ${midY} L ${b.x} ${entryY}`;
      labelX = (a.x + b.x) / 2;
      labelY = midY - 6;
    }
    return `<g class="edge">
      <path d="${d}" fill="none" stroke="${backwards ? "#c9a06a" : "#9fb3b0"}" stroke-width="1.8"
        ${backwards ? 'stroke-dasharray="5 4"' : ""} marker-end="url(#arrow)"/>
      ${edge.label ? `<text x="${labelX}" y="${labelY}" text-anchor="middle" class="label">${esc(edge.label)}</text>` : ""}
    </g>`;
  })
  .join("\n");

const html = `<!doctype html>
<html lang="ar" dir="rtl">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(map.arabicTitle || map.title)} — RecallDose</title>
<style>
  body { margin:0; background:#eef2f3; font-family:"Noto Sans Arabic",system-ui,sans-serif; color:#12212b; }
  .sheet { max-width:1180px; margin:0 auto; background:#fff; padding:28px 30px 36px; }
  .brand { display:flex; align-items:center; gap:9px; color:#0f6b62; font-weight:700; font-size:14px; }
  .brand .dot { width:9px; height:9px; border-radius:50%; background:#0f6b62; }
  h1 { font-size:26px; margin:10px 0 4px; }
  .sub { color:#5b6b76; font-size:13px; border-bottom:2px solid #0f6b62; padding-bottom:12px; }
  svg { width:100%; height:auto; display:block; margin-top:8px; }
  text.ar { font-size:15.5px; font-weight:600; }
  text.en { font-size:11.5px; direction:ltr; }
  text.t { font-size:11px; font-weight:600; }
  text.label { font-size:11.5px; fill:#5b6b76; paint-order:stroke; stroke:#fff; stroke-width:4px; }
  .legend { display:flex; gap:16px; flex-wrap:wrap; margin-top:6px; font-size:12px; color:#5b6b76; }
  .legend i { display:inline-block; width:10px; height:10px; border-radius:3px; margin-inline-end:5px; }
  footer { margin-top:18px; padding-top:12px; border-top:1px solid #e2e9e8; color:#6b7b84; font-size:12px; line-height:1.8; }
  /* Print: A4 portrait, white, and the drawing scaled to the page width. */
  @page { size:A4; margin:12mm 10mm 16mm; }
  @media print {
    body { background:#fff; }
    .sheet { max-width:none; padding:0; box-shadow:none; }
    /* The map is one drawing: it is scaled to the page, never split across two. */
    /* The map is one drawing: fitted to the page, never split across two. */
    /* Fitted by height so the whole drawing lands on one page: the map is wide and
       tall, and splitting it across two pages destroys the point of it. */
    svg { width:108mm; height:183mm; display:block; margin:0 auto; }
    footer { display:none; }
    .sheet { padding:0; }
    .legend, footer { break-inside:avoid; }
    h1 { font-size:20px; }
  }
</style>
</head>
<body>
<div class="sheet">
  <div class="brand"><span class="dot"></span>RecallDose <span style="color:#5b6b76;font-weight:500">— خريطة محاضرة</span></div>
  <h1>${esc(map.arabicTitle || map.title)}</h1>
  <div class="sub">${map.nodes.length} فكرة · ${(map.edges ?? []).length} رابط · ${mmss(map.durationSeconds ?? 0)} من المحاضرة · الترتيب من فوق لتحت زي ما الدكتور شرح</div>
  <svg viewBox="0 0 ${width} ${height}" role="img" aria-label="${esc(map.arabicTitle || map.title)}">
    <defs>
      <marker id="arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
        <path d="M 0 0 L 10 5 L 0 10 z" fill="#9fb3b0"/>
      </marker>
    </defs>
    ${edgeSvg}
    ${nodeSvg}
  </svg>
  <div class="legend">
    <span><i style="background:#0f6b62"></i>عضو/غدة</span>
    <span><i style="background:#1d4ed8"></i>هرمون</span>
    <span><i style="background:#7c3aed"></i>مستقبل</span>
    <span><i style="background:#0e7490"></i>عملية</span>
    <span><i style="background:#b45309"></i>محفّز</span>
    <span><i style="background:#b91c1c"></i>حالة/علاج</span>
  </div>
  <footer>الخريطة دي متولدة من المحاضرة نفسها: كل فكرة جنبها الدقيقة اللي اتقالت فيها، وكل سهم مكتوب عليه اللي بيربط الفكرتين. الخريطة مجانية، والمذكرة الكاملة بالتفاصيل والأسئلة والمصطلحات في الخطة المدفوعة.</footer>
</div>
</body>
</html>`;

await writeFile(out, html, "utf8");
console.log(`map rendered: ${map.nodes.length} nodes, ${(map.edges ?? []).length} edges -> ${out}`);
