/**
 * The drawings we are allowed to use, and where each one came from.
 *
 * Every asset here is open-licensed, and the licence is kept next to the file
 * rather than in someone's memory, because the credit line has to be generated
 * from it: a video that uses one of these must print its attribution, and it
 * must be the string the licence asks for, not a paraphrase.
 *
 * The rule for adding one: the picture is checked once, by a person, against a
 * textbook - a wrong nephron in a medical product is worse than no drawing. The
 * model never draws; it only chooses which asset a scene shows, what the parts
 * are called in Arabic, and where the flow goes.
 *
 * WHAT IS STILL DONE BY A PERSON, once per file: the part map below. Someone
 * has to look at the drawing and say where the glomerulus is and which way the
 * blood runs. That is roughly ten to fifteen minutes per file, and it is the
 * real cost of "generated" - the choice, the Arabic names and the motion are the
 * model's; the artwork and its coordinates are not. Keep that honest in any
 * description of this feature.
 *
 * OpenStax is deliberately absent: its figures are CC BY-NC-SA, and this
 * platform sells plans, so non-commercial is not a licence we can honour.
 */

export type Asset = {
  id: string;
  /** What it shows, in Arabic, for a picker or a log line. */
  title: string;
  /** Public path served by the app. */
  file: string;
  /** Intrinsic size, so the overlay coordinates can be normalized. */
  width: number;
  height: number;
  source: string;
  licence: string;
  /** The exact line the licence asks us to print. */
  attribution: string;
  /** Parts this asset can light up, and where each one sits, normalized 0..1. */
  parts: Record<string, { x: number; y: number; r: number }>;
  /** Paths something can travel along, normalized 0..1. */
  paths: Record<string, { x: number; y: number }[]>;
};

export const ASSETS: Record<string, Asset> = {
  "nephron-02": {
    id: "nephron-02",
    title: "نيفرون",
    file: "/diagrams/servier/nephron-02.png",
    width: 570,
    height: 825,
    source: "https://smart.servier.com/smart_image/smart-nephron/",
    licence: "CC BY 4.0",
    attribution: "رسومات: Servier Medical Art — CC BY 4.0",
    parts: {
      afferent: { x: 0.07, y: 0.3, r: 0.07 },
      glomerulus: { x: 0.26, y: 0.21, r: 0.07 },
      bowman: { x: 0.25, y: 0.19, r: 0.11 },
      efferent: { x: 0.12, y: 0.38, r: 0.07 },
      pct: { x: 0.55, y: 0.12, r: 0.12 },
      loop: { x: 0.55, y: 0.62, r: 0.14 },
      dct: { x: 0.72, y: 0.33, r: 0.1 },
      collecting: { x: 0.9, y: 0.7, r: 0.1 },
    },
    paths: {
      "afferent>glomerulus": [{ x: 0.08, y: 0.32 }, { x: 0.16, y: 0.28 }, { x: 0.22, y: 0.23 }],
      "glomerulus>efferent": [{ x: 0.24, y: 0.26 }, { x: 0.18, y: 0.33 }, { x: 0.13, y: 0.39 }],
      "glomerulus>bowman": [{ x: 0.27, y: 0.24 }, { x: 0.29, y: 0.27 }],
      "bowman>pct": [{ x: 0.33, y: 0.2 }, { x: 0.42, y: 0.16 }, { x: 0.5, y: 0.12 }],
      "pct>loop": [{ x: 0.6, y: 0.2 }, { x: 0.55, y: 0.35 }, { x: 0.55, y: 0.55 }],
      "loop>dct": [{ x: 0.57, y: 0.68 }, { x: 0.65, y: 0.5 }, { x: 0.72, y: 0.36 }],
      "dct>collecting": [{ x: 0.76, y: 0.4 }, { x: 0.85, y: 0.55 }, { x: 0.9, y: 0.68 }],
    },
  },

  "membrane-channel": {
    id: "membrane-channel",
    title: "غشاء الخلية وقنواته",
    file: "/diagrams/bioicons/membrane-channel.svg",
    width: 876,
    height: 222,
    source: "https://bioicons.com/ (Servier, Receptors_channels/3state-channel-membrane-1.svg)",
    licence: "CC BY 3.0",
    attribution: "رسومات: Servier Medical Art عبر Bioicons — CC BY 3.0",
    // This file carries no printed text, unlike the pump version, which is why
    // it is the one used on an Arabic platform.
    parts: {
      apical: { x: 0.1, y: 0.26, r: 0.1 },
      basolateral: { x: 0.1, y: 0.74, r: 0.1 },
      channel: { x: 0.3, y: 0.5, r: 0.09 },
    },
    paths: {
      "apical>basolateral": [{ x: 0.3, y: 0.28 }, { x: 0.3, y: 0.72 }],
      "basolateral>apical": [{ x: 0.42, y: 0.72 }, { x: 0.42, y: 0.28 }],
    },
  },

  "cell-empty": {
    id: "cell-empty",
    title: "خلية",
    file: "/diagrams/bioicons/cell-empty.svg",
    width: 269,
    height: 226,
    source: "https://bioicons.com/ (Servier, Cell_membrane/emptycell-1.svg)",
    licence: "CC BY 3.0",
    attribution: "رسومات: Servier Medical Art عبر Bioicons — CC BY 3.0",
    parts: {
      membrane: { x: 0.5, y: 0.08, r: 0.1 },
      cytoplasm: { x: 0.5, y: 0.55, r: 0.22 },
    },
    paths: {
      "membrane>cytoplasm": [{ x: 0.5, y: 0.12 }, { x: 0.5, y: 0.45 }],
      "cytoplasm>membrane": [{ x: 0.6, y: 0.5 }, { x: 0.7, y: 0.2 }],
    },
  },
};

/**
 * The asset a diagram type draws on.
 *
 * There is no "tube" entry on purpose: nothing in the two libraries is a clean,
 * correctly drawn tubule, and a wrong tubule is worse than a scene without one.
 * A type is added here only when a checked file exists for it.
 */
export const ASSET_FOR_TYPE: Record<string, string> = {
  nephron: "nephron-02",
  membrane: "membrane-channel",
  cell: "cell-empty",
};

/** The credit lines a set of scenes needs, in the order they were first used. */
export function attributionFor(types: string[]): string[] {
  const lines: string[] = [];
  for (const type of types) {
    const asset = ASSETS[ASSET_FOR_TYPE[type] ?? ""];
    if (asset && !lines.includes(asset.attribution)) lines.push(asset.attribution);
  }
  return lines;
}
