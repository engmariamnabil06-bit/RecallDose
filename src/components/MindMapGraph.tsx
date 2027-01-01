import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";

/**
 * The lecture as a picture, not a page of cards.
 *
 * A student comparing this to a real mind map sees a centre, branches leaving it
 * and smaller ideas hanging off each branch, joined by lines. That is what this
 * draws: pure SVG, laid out here rather than by a charting library, so the same
 * element can be saved as a picture and so nothing new has to load on a phone.
 *
 * Two shapes, one idea: wide screens put the centre in the middle with branches
 * left and right, a phone puts the centre at the top and the branches under it.
 * Arabic mirrors the wide shape, so the first branch is the one on the right.
 */

export type MapBranch = {
  heading: string;
  body: string;
  tags?: string[];
  drugs?: string[];
  nodes?: string[];
  page?: number;
  lines?: [number, number];
};
export type MapSpec = { title: string; center: string; centerEn?: string; branches: MapBranch[] };

const FONT_STACK = '"Noto Sans Arabic", "Segoe UI", system-ui, -apple-system, Roboto, "Helvetica Neue", Arial, sans-serif';
const CENTER_FONT = `700 19px ${FONT_STACK}`;
const BRANCH_FONT = `600 15px ${FONT_STACK}`;
const CHILD_FONT = `500 13px ${FONT_STACK}`;

type Palette = { bg: string; panel: string; panel2: string; border: string; text: string; muted: string; accent: string };

function readPalette(): Palette {
  if (typeof window === "undefined") {
    return { bg: "#14101F", panel: "#1D1830", panel2: "#2B2140", border: "rgba(132,124,153,.23)", text: "#F2EFF8", muted: "#948CAB", accent: "#B3A6D9" };
  }
  const styles = getComputedStyle(document.documentElement);
  const pick = (name: string, fallback: string) => (styles.getPropertyValue(name) || "").trim() || fallback;
  return {
    bg: pick("--rd-bg", "#14101F"),
    panel: pick("--rd-panel", "#1D1830"),
    panel2: pick("--rd-panel-strong", "#2B2140"),
    border: pick("--rd-border", "rgba(132,124,153,.23)"),
    text: pick("--rd-text", "#F2EFF8"),
    muted: pick("--rd-muted", "#948CAB"),
    accent: pick("--rd-accent", "#B3A6D9"),
  };
}

/* ------------------------------------------------------------------ text -- */

let measureContext: CanvasRenderingContext2D | null = null;
function measure(text: string, font: string): number {
  if (typeof document === "undefined") return text.length * 7;
  if (!measureContext) measureContext = document.createElement("canvas").getContext("2d");
  if (!measureContext) return text.length * 7;
  measureContext.font = font;
  return measureContext.measureText(text).width;
}

/**
 * Wrap a label to the width of its box.
 *
 * SVG text does not wrap by itself, so the lines are decided here, measured with
 * the same font the browser will draw. A label that still runs past its box on
 * the last line is trimmed rather than spilling into the branch beside it.
 */
export function wrapLabel(text: string, maxWidth: number, font: string, maxLines: number): string[] {
  const words = String(text ?? "").split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  const lines: string[] = [];
  let current = "";
  for (let index = 0; index < words.length; index += 1) {
    const word = words[index];
    const candidate = current ? `${current} ${word}` : word;
    if (!current || measure(candidate, font) <= maxWidth) { current = candidate; continue; }
    lines.push(current);
    if (lines.length === maxLines - 1) { current = words.slice(index).join(" "); break; }
    current = word;
  }
  if (current) lines.push(current);
  const kept = lines.slice(0, maxLines);
  const last = kept[kept.length - 1] ?? "";
  if (measure(last, font) > maxWidth) {
    let trimmed = last;
    while (trimmed.length > 1 && measure(`${trimmed}…`, font) > maxWidth) trimmed = trimmed.slice(0, -1);
    kept[kept.length - 1] = `${trimmed.trim()}…`;
  }
  return kept;
}

/* ---------------------------------------------------------------- layout -- */

type Placed = {
  key: string;
  kind: "center" | "branch" | "child";
  branch: number;
  x: number; y: number; w: number; h: number;
  lines: string[];
  sub?: string;
  font: string;
  lineHeight: number;
  fill: string;
  fillOpacity: number;
  stroke: string;
  strokeWidth: number;
  textFill: string;
  rx: number;
};

type Edge = { branch: number; kind: "trunk" | "child"; x1: number; y1: number; x2: number; y2: number; vertical: boolean; path?: string };

type Layout = { w: number; h: number; nodes: Placed[]; edges: Edge[]; narrow: boolean };

const WIDE_W = 1136;
const NARROW_W = 420;

/** The children a branch actually shows: the model's own labels, else its tags. */
export function branchChildren(branch: MapBranch): string[] {
  const nodes = (branch.nodes ?? []).map((node) => String(node ?? "").trim()).filter(Boolean);
  if (nodes.length) return nodes.slice(0, 4);
  const tags = (branch.tags ?? []).map((tag) => String(tag ?? "").trim()).filter(Boolean);
  return tags.slice(0, 3);
}

function buildWide(spec: MapSpec, palette: Palette, mirrored: boolean): Layout {
  const centerW = 210;
  const branchW = 200;
  const childW = 200;
  const gapCenterBranch = 24;
  const gapBranchChild = 24;
  const sideGap = 30;
  const cx = WIDE_W / 2;

  const centerLines = wrapLabel(spec.center, centerW - 28, CENTER_FONT, 2);
  const centerH = Math.max(58, centerLines.length * 24 + 26);
  const nodes: Placed[] = [];
  const edges: Edge[] = [];

  const blocks = spec.branches.map((branch, index) => {
    const lines = wrapLabel(branch.heading, branchW - 28, BRANCH_FONT, 3);
    const branchH = Math.max(46, lines.length * 20 + 24);
    const children = branchChildren(branch).map((label) => {
      const childLines = wrapLabel(label, childW - 26, CHILD_FONT, 2);
      const childH = Math.max(40, childLines.length * 17 + 20);
      return { label, lines: childLines, h: childH };
    });
    const childrenH = children.reduce((total, child) => total + child.h, 0) + Math.max(0, children.length - 1) * 10;
    return { index, branch, lines, branchH, children, height: Math.max(branchH, childrenH) };
  });

  const right = blocks.filter((_, index) => index % 2 === 0);
  const left = blocks.filter((_, index) => index % 2 === 1);
  const stackHeight = (list: typeof blocks) => list.reduce((total, block) => total + block.height, 0) + Math.max(0, list.length - 1) * sideGap;
  const totalH = Math.max(stackHeight(right), stackHeight(left), centerH + 80) + 80;
  const centerY = totalH / 2;

  const place = (list: typeof blocks, direction: "left" | "right") => {
    let y = centerY - stackHeight(list) / 2;
    const branchX = direction === "right" ? cx + 105 + gapCenterBranch : cx - 105 - gapCenterBranch - branchW;
    const childX = direction === "right" ? branchX + branchW + gapBranchChild : branchX - gapBranchChild - childW;
    for (const block of list) {
      const branchY = y + block.height / 2 - block.branchH / 2;
      const branchCenterY = branchY + block.branchH / 2;
      nodes.push({
        key: `branch-${block.index}`,
        kind: "branch",
        branch: block.index,
        x: branchX, y: branchY, w: branchW, h: block.branchH,
        lines: block.lines,
        font: BRANCH_FONT,
        lineHeight: 20,
        fill: palette.panel2,
        fillOpacity: 1,
        stroke: palette.border,
        strokeWidth: 1,
        textFill: palette.text,
        rx: 14,
      });
      const childrenH = block.children.reduce((total, child) => total + child.h, 0) + Math.max(0, block.children.length - 1) * 10;
      let childY = y + block.height / 2 - childrenH / 2;
      for (const child of block.children) {
        nodes.push({
          key: `child-${block.index}-${child.label}`,
          kind: "child",
          branch: block.index,
          x: childX, y: childY, w: childW, h: child.h,
          lines: child.lines,
          font: CHILD_FONT,
          lineHeight: 17,
          fill: palette.panel,
          fillOpacity: 0.92,
          stroke: palette.border,
          strokeWidth: 1,
          textFill: palette.muted,
          rx: 11,
        });
        edges.push({
          branch: block.index,
          kind: "child",
          x1: direction === "right" ? branchX + branchW : branchX,
          y1: branchCenterY,
          x2: direction === "right" ? childX : childX + childW,
          y2: childY + child.h / 2,
          vertical: false,
        });
        childY += child.h + 10;
      }
      edges.push({
        branch: block.index,
        kind: "trunk",
        x1: direction === "right" ? cx + 105 : cx - 105,
        y1: centerY,
        x2: direction === "right" ? branchX : branchX + branchW,
        y2: branchCenterY,
        vertical: false,
      });
      y += block.height + sideGap;
    }
  };
  place(right, "right");
  place(left, "left");

  nodes.push({
    key: "center",
    kind: "center",
    branch: -1,
    x: cx - 105, y: centerY - centerH / 2, w: centerW, h: centerH,
    lines: centerLines,
    sub: spec.centerEn && spec.centerEn.trim() && spec.centerEn.trim() !== spec.center.trim() ? spec.centerEn.trim() : undefined,
    font: CENTER_FONT,
    lineHeight: 24,
    fill: palette.accent,
    fillOpacity: 0.16,
    stroke: palette.accent,
    strokeWidth: 1.6,
    textFill: palette.text,
    rx: 18,
  });

  return mirrored ? mirror({ w: WIDE_W, h: totalH, nodes, edges, narrow: false }) : { w: WIDE_W, h: totalH, nodes, edges, narrow: false };
}

/** Arabic reads right to left, so the whole drawing is flipped, not just the words. */
function mirror(layout: Layout): Layout {
  const flip = (x: number) => layout.w - x;
  return {
    ...layout,
    nodes: layout.nodes.map((node) => ({ ...node, x: flip(node.x + node.w) })),
    edges: layout.edges.map((edge) => ({ ...edge, x1: flip(edge.x1), x2: flip(edge.x2) })),
  };
}

function buildNarrow(spec: MapSpec, palette: Palette): Layout {
  // A phone gets a tree rather than a wheel: the centre at the top, one spine
  // down the left, every branch hung off it, and each branch's ideas dropped
  // from its own short elbow. Nothing is squeezed to fit; the page scrolls.
  const pad = 16;
  const spineX = 24;
  const dropX = 64;
  const centerW = NARROW_W - pad * 2;
  const branchX = 56;
  const branchW = NARROW_W - branchX - pad;
  const childX = 92;
  const childW = NARROW_W - childX - pad;
  const nodes: Placed[] = [];
  const edges: Edge[] = [];

  const centerLines = wrapLabel(spec.center, centerW - 28, CENTER_FONT, 2);
  const centerH = Math.max(58, centerLines.length * 24 + 26);
  nodes.push({
    key: "center",
    kind: "center",
    branch: -1,
    x: pad, y: pad, w: centerW, h: centerH,
    lines: centerLines,
    sub: spec.centerEn && spec.centerEn.trim() && spec.centerEn.trim() !== spec.center.trim() ? spec.centerEn.trim() : undefined,
    font: CENTER_FONT,
    lineHeight: 24,
    fill: palette.accent,
    fillOpacity: 0.16,
    stroke: palette.accent,
    strokeWidth: 1.6,
    textFill: palette.text,
    rx: 18,
  });
  const centerBottom = pad + centerH;
  let y = centerBottom + 28;
  let lastBranchCenter = centerBottom;

  spec.branches.forEach((branch, index) => {
    const lines = wrapLabel(branch.heading, branchW - 28, BRANCH_FONT, 3);
    const branchH = Math.max(50, lines.length * 20 + 26);
    const branchY = y;
    const branchCenter = branchY + branchH / 2;
    lastBranchCenter = branchCenter;
    nodes.push({
      key: `branch-${index}`,
      kind: "branch",
      branch: index,
      x: branchX, y: branchY, w: branchW, h: branchH,
      lines,
      font: BRANCH_FONT,
      lineHeight: 20,
      fill: palette.panel2,
      fillOpacity: 1,
      stroke: palette.border,
      strokeWidth: 1,
      textFill: palette.text,
      rx: 14,
    });
    edges.push({
      branch: index,
      kind: "trunk",
      x1: spineX, y1: branchCenter, x2: branchX, y2: branchCenter,
      vertical: false,
      path: `M ${spineX} ${branchCenter} L ${branchX} ${branchCenter}`,
    });
    y = branchY + branchH;
    for (const label of branchChildren(branch)) {
      const childLines = wrapLabel(label, childW - 26, CHILD_FONT, 2);
      const childH = Math.max(40, childLines.length * 17 + 20);
      y += 8;
      const childCenter = y + childH / 2;
      nodes.push({
        key: `child-${index}-${label}`,
        kind: "child",
        branch: index,
        x: childX, y, w: childW, h: childH,
        lines: childLines,
        font: CHILD_FONT,
        lineHeight: 17,
        fill: palette.panel,
        fillOpacity: 0.92,
        stroke: palette.border,
        strokeWidth: 1,
        textFill: palette.muted,
        rx: 11,
      });
      edges.push({
        branch: index,
        kind: "child",
        x1: dropX, y1: branchY + branchH, x2: childX, y2: childCenter,
        vertical: true,
        path: `M ${dropX} ${branchY + branchH} L ${dropX} ${childCenter} L ${childX} ${childCenter}`,
      });
      y += childH;
    }
    y += 20;
  });

  if (spec.branches.length) {
    edges.unshift({
      branch: 0,
      kind: "trunk",
      x1: spineX, y1: centerBottom, x2: spineX, y2: lastBranchCenter,
      vertical: true,
      path: `M ${spineX} ${centerBottom} L ${spineX} ${lastBranchCenter}`,
    });
  }

  return { w: NARROW_W, h: y - 20 + pad, nodes, edges, narrow: true };
}

export function buildLayout(spec: MapSpec, palette: Palette, width: number, mirrored: boolean): Layout {
  return width >= 900 ? buildWide(spec, palette, mirrored) : buildNarrow(spec, palette);
}

function edgePath(edge: Edge): string {
  if (edge.path) return edge.path;
  if (edge.vertical) {
    const dy = edge.y2 - edge.y1;
    return `M ${edge.x1} ${edge.y1} C ${edge.x1} ${edge.y1 + dy * 0.45} ${edge.x2} ${edge.y2 - dy * 0.45} ${edge.x2} ${edge.y2}`;
  }
  const dx = edge.x2 - edge.x1;
  return `M ${edge.x1} ${edge.y1} C ${edge.x1 + dx * 0.5} ${edge.y1} ${edge.x2 - dx * 0.5} ${edge.y2} ${edge.x2} ${edge.y2}`;
}

/* ------------------------------------------------------------- component -- */

type Props = {
  spec: MapSpec;
  isArabic: boolean;
  selected: number | null;
  onSelect: (index: number | null) => void;
  labels: { png: string; svg: string; hint: string };
};

export default function MindMapGraph({ spec, isArabic, selected, onSelect, labels }: Props) {
  const holder = useRef<HTMLDivElement | null>(null);
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [width, setWidth] = useState(0);
  const [palette, setPalette] = useState<Palette>(() => readPalette());

  useLayoutEffect(() => {
    const node = holder.current;
    if (!node) return;
    const read = () => setWidth(node.clientWidth);
    read();
    const observer = new ResizeObserver(read);
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const target = document.documentElement;
    const observer = new MutationObserver(() => setPalette(readPalette()));
    observer.observe(target, { attributes: true, attributeFilter: ["data-theme", "class", "style"] });
    return () => observer.disconnect();
  }, []);

  const layout = useMemo(
    () => buildLayout(spec, palette, width || WIDE_W, isArabic),
    [spec, palette, width, isArabic],
  );

  const download = useCallback(async (format: "svg" | "png") => {
    const svg = svgRef.current;
    if (!svg) return;
    const clone = svg.cloneNode(true) as SVGSVGElement;
    clone.setAttribute("xmlns", "http://www.w3.org/2000/svg");
    clone.setAttribute("width", String(layout.w));
    clone.setAttribute("height", String(layout.h));
    const backdrop = document.createElementNS("http://www.w3.org/2000/svg", "rect");
    backdrop.setAttribute("x", "0");
    backdrop.setAttribute("y", "0");
    backdrop.setAttribute("width", String(layout.w));
    backdrop.setAttribute("height", String(layout.h));
    backdrop.setAttribute("fill", palette.bg);
    clone.insertBefore(backdrop, clone.firstChild);
    const markup = new XMLSerializer().serializeToString(clone);
    const name = `${(spec.title || "mind-map").replace(/[^\p{L}\p{N} _-]+/gu, "").trim().slice(0, 60) || "mind-map"}`;
    if (format === "svg") {
      save(new Blob([markup], { type: "image/svg+xml;charset=utf-8" }), `${name}.svg`);
      return;
    }
    const url = URL.createObjectURL(new Blob([markup], { type: "image/svg+xml;charset=utf-8" }));
    try {
      const image = new Image();
      image.decoding = "sync";
      await new Promise<void>((resolve, reject) => {
        image.onload = () => resolve();
        image.onerror = () => reject(new Error("the map could not be drawn"));
        image.src = url;
      });
      const scale = 2;
      const canvas = document.createElement("canvas");
      canvas.width = layout.w * scale;
      canvas.height = layout.h * scale;
      const context = canvas.getContext("2d");
      if (!context) return;
      context.scale(scale, scale);
      context.drawImage(image, 0, 0, layout.w, layout.h);
      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob((result) => resolve(result), "image/png"));
      if (blob) save(blob, `${name}.png`);
    } finally {
      URL.revokeObjectURL(url);
    }
  }, [layout.h, layout.w, palette.bg, spec.title]);

  const activeBranch = selected;

  return (
    <div className="mm-graph" ref={holder}>
      <div className="mm-graph-bar">
        <span>{labels.hint}</span>
        <div className="mm-graph-actions">
          <button type="button" onClick={() => void download("png")}>{labels.png}</button>
          <button type="button" onClick={() => void download("svg")}>{labels.svg}</button>
        </div>
      </div>
      <div className="mm-graph-scroll">
        <svg
          ref={svgRef}
          viewBox={`0 0 ${layout.w} ${layout.h}`}
          width="100%"
          className={layout.narrow ? "mm-svg mm-svg--narrow" : "mm-svg"}
          style={{ display: "block", minWidth: layout.narrow ? 0 : 820 }}
          role="img"
          aria-label={spec.title}
        >
          {layout.edges.map((edge, index) => {
            const lit = activeBranch === null || activeBranch === edge.branch;
            return (
              <path
                key={`edge-${index}`}
                d={edgePath(edge)}
                fill="none"
                stroke={lit && activeBranch !== null ? palette.accent : palette.border}
                strokeWidth={edge.kind === "trunk" ? 2 : 1.5}
                strokeOpacity={lit ? (activeBranch !== null ? 0.95 : 0.75) : 0.35}
                strokeLinecap="round"
              />
            );
          })}
          {layout.nodes.map((node) => {
            const isSelected = node.kind !== "center" && node.branch === activeBranch;
            const dim = activeBranch !== null && node.kind !== "center" && node.branch !== activeBranch;
            const stroke = isSelected ? palette.accent : node.stroke;
            const firstBaseline = node.y + node.h / 2 - ((node.lines.length - 1) * node.lineHeight) / 2 + (node.sub ? -6 : 0);
            return (
              <g
                key={node.key}
                onClick={() => { if (node.kind !== "center") onSelect(isSelected ? null : node.branch); }}
                style={{ cursor: node.kind === "center" ? "default" : "pointer" }}
              >
                <rect
                  x={node.x} y={node.y} width={node.w} height={node.h} rx={node.rx}
                  fill={node.fill} fillOpacity={dim ? node.fillOpacity * 0.5 : node.fillOpacity}
                  stroke={stroke} strokeWidth={isSelected ? 2 : node.strokeWidth}
                  strokeOpacity={dim ? 0.4 : 1}
                />
                {node.lines.map((line, index) => (
                  <text
                    key={index}
                    x={node.x + node.w / 2}
                    y={firstBaseline + index * node.lineHeight}
                    textAnchor="middle"
                    fontFamily={FONT_STACK}
                    fontSize={node.kind === "center" ? 19 : node.kind === "branch" ? 15 : 13}
                    fontWeight={node.kind === "center" ? 700 : node.kind === "branch" ? 600 : 500}
                    fill={isSelected ? palette.accent : node.textFill}
                    fillOpacity={dim ? 0.55 : 1}
                    style={{ unicodeBidi: "plaintext" }}
                  >
                    {line}
                  </text>
                ))}
                {node.sub ? (
                  <text
                    x={node.x + node.w / 2}
                    y={firstBaseline + node.lines.length * node.lineHeight - 4}
                    textAnchor="middle"
                    fontFamily={FONT_STACK}
                    fontSize={11}
                    fill={palette.muted}
                  >
                    {node.sub}
                  </text>
                ) : null}
              </g>
            );
          })}
        </svg>
      </div>
    </div>
  );
}

function save(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}
