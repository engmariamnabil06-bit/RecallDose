/**
 * The vocabulary a scene's drawing may use.
 *
 * This is the contract between the model and the drawings: the model may only
 * name a structure and its parts from this list. Anything else is dropped
 * before it reaches the page, so a hallucinated part cannot become a label on
 * an anatomy drawing.
 *
 * The drawing components in src/components/diagrams/DiagramScene.tsx implement
 * exactly these ids. Adding a drawing means adding it in both places, which is
 * the point: the shape is reviewed once, by a person, and the model only fills
 * it in.
 */

export type FlowKind = "blood" | "filtrate" | "reabsorb" | "secrete";

export type Diagram = {
  type: string;
  focus: string[];
  labels: { part: string; text: string }[];
  flow: { from: string; to: string; kind: FlowKind }[];
  caption?: string;
};

/**
 * The parts of each structure, and the structures that exist.
 *
 * There is no "tube": nothing in the licensed libraries is a correctly drawn
 * tubule, and a wrong one is worse than a scene without a drawing. A type
 * appears here only when a checked file exists for it in the catalogue.
 */
export const DIAGRAM_PARTS: Record<string, string[]> = {
  nephron: ["afferent", "glomerulus", "bowman", "efferent", "pct", "loop", "dct", "collecting"],
  membrane: ["apical", "basolateral", "channel"],
  cell: ["membrane", "cytoplasm"],
};

export const DIAGRAM_TYPES = Object.keys(DIAGRAM_PARTS);

/**
 * The Arabic name we fall back to when the model does not supply one.
 *
 * A drawing with no names on it teaches nothing, so a scene never ships blank:
 * the model's own wording wins when it gives one, and this is what stands in
 * when it does not. It is a fallback, not the design.
 */
export const PART_NAMES: Record<string, string> = {
  afferent: "الشريان الوارد",
  glomerulus: "الكبيبة",
  bowman: "كبسولة بومان",
  efferent: "الشريان الصادر",
  pct: "الأنبوبة الملتوية القريبة",
  loop: "التواء هينلي",
  dct: "الأنبوبة الملتوية البعيدة",
  collecting: "القناة الجامعة",
  apical: "السطح العلوي",
  basolateral: "السطح السفلي",
  channel: "قناة",
  membrane: "الغشاء",
  cytoplasm: "السيتوبلازم",
};

const FLOW_KINDS: FlowKind[] = ["blood", "filtrate", "reabsorb", "secrete"];

const asText = (value: unknown, limit: number) => (typeof value === "string" ? value.trim().slice(0, limit) : "");

/**
 * A caption, rewritten so the number always comes first.
 *
 * "125 mL/min" and "mL/min 125" are the same fact and the second one is what a
 * right-to-left paragraph produces when the run is not isolated. Rather than
 * trust the browser to put it back together, the number and the unit are pulled
 * apart here and rebuilt in one order, and a caption with no number at all is
 * dropped: a caption that cannot be read correctly is worse than none.
 */
export function normaliseCaption(raw: unknown): string | undefined {
  const text = asText(raw, 60);
  if (!text) return undefined;
  const digit = "[\\d\u0660-\u0669]";
  const leading = text.match(new RegExp(`^(${digit}[${digit.slice(1, -1)}.,]*)\\s*(.*)$`));
  const join = (value: string, unit: string) => {
    const clean = unit.replace(/[\s:—–-]+/g, " ").trim();
    return clean ? `${value} ${clean}` : value;
  };
  if (leading) return join(leading[1], leading[2]);
  const anywhere = text.match(new RegExp(`${digit}[${digit.slice(1, -1)}.,]*`));
  if (!anywhere) return undefined;
  // The unit normally follows the number, so what comes after it wins; a caption
  // that reads "mL/min 125" is the same fact written the other way round.
  const at = text.indexOf(anywhere[0]);
  const after = text.slice(at + anywhere[0].length).trim();
  const before = text.slice(0, at).trim();
  return join(anywhere[0], after || before);
}

/**
 * The model's drawing, kept only where it is inside the vocabulary.
 *
 * A part that is not in the structure is dropped rather than drawn; a label for
 * a dropped part goes with it; a flow whose ends are unknown is dropped too. A
 * scene that loses its structure this way keeps its words and shows no drawing,
 * which is the honest outcome.
 */
export function cleanDiagram(raw: unknown): Diagram | null {
  if (!raw || typeof raw !== "object") return null;
  const value = raw as Record<string, unknown>;
  const type = asText(value.type, 24).toLowerCase();
  const parts = DIAGRAM_PARTS[type];
  if (!parts) return null;

  const focus = Array.isArray(value.focus)
    ? value.focus.map((item) => asText(item, 24)).filter((item) => parts.includes(item)).slice(0, 6)
    : [];

  // The model may answer labels as a map (part -> name) or as a list. The map
  // is what the prompt asks for, because there is then no second field to get
  // wrong: the key is the part id itself.
  const labelEntries: { part: string; text: string }[] = [];
  if (value.labels && typeof value.labels === "object" && !Array.isArray(value.labels)) {
    for (const [part, text] of Object.entries(value.labels as Record<string, unknown>)) {
      labelEntries.push({ part: asText(part, 24), text: asText(text, 40) });
    }
  }
  const labels = (labelEntries.length ? labelEntries : Array.isArray(value.labels)
    ? value.labels
        .map((item) => {
          const entry = item as Record<string, unknown>;
          return { part: asText(entry.part, 24), text: asText(entry.text, 40) };
        })
        .filter((item) => parts.includes(item.part) && item.text)
        .slice(0, 6)
    : []) as { part: string; text: string }[];

  const flow = Array.isArray(value.flow)
    ? value.flow
        .map((item) => {
          const entry = item as Record<string, unknown>;
          return { from: asText(entry.from, 24), to: asText(entry.to, 24), kind: asText(entry.kind, 16) as FlowKind };
        })
        .filter((item) => FLOW_KINDS.includes(item.kind) && (parts.includes(item.from) || item.from === "blood") && (parts.includes(item.to) || item.to === "blood"))
        .slice(0, 5)
    : [];

  if (focus.length === 0 && labels.length === 0 && flow.length === 0) return null;
  // Every part the scene lights up gets a name, the model's own if it gave one.
  const named = new Map(labels.map((item) => [item.part, item.text]));
  const complete = focus.map((part) => ({ part, text: named.get(part) || PART_NAMES[part] || part }));
  return { type, focus, labels: complete, flow, caption: normaliseCaption(value.caption) };
}
