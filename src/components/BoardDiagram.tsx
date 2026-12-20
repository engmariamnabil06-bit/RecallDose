/**
 * The drawing beside a line.
 *
 * A board line is a label; the drawing is what makes it a lesson. These are
 * simple chalk line drawings of the things heart-failure pharmacology is
 * actually about - the heart, its arteries, the volume going in and out, the AV
 * node - chosen from the line's own words, so a lecture about something else
 * falls back to no drawing rather than a wrong one.
 */
export type DiagramId = "heart-coronary" | "remodeling" | "preload" | "vessel" | "survival" | "av-node" | "fluid";

/** Which drawing belongs to a line, from what the line says. */
export function diagramFor(write: string, say: string): DiagramId | null {
  const text = `${write} ${say}`;
  if (/رجفان|رفرفة|AV|عقدة/i.test(text)) return "av-node";
  if (/preload|بريك لود|مدرات|سوائل|احتباس/i.test(text)) return "preload";
  if (/remodeling|تشكيل|تدهور عضلة|شكل عضلة/i.test(text)) return "remodeling";
  if (/وفيات|mortality|العمر|النجاة|survival/i.test(text)) return "survival";
  if (/أسباب|سبب|تاجي|تاجية|coronary|شرايين/i.test(text)) return "heart-coronary";
  if (/أعراض|symptoms|كحة|تورم/i.test(text)) return "fluid";
  return null;
}

const stroke = { stroke: "rgba(226,240,255,.85)", strokeWidth: 2.2, fill: "none", strokeLinecap: "round" as const, strokeLinejoin: "round" as const };
const faint = { stroke: "rgba(226,240,255,.45)", strokeWidth: 1.6, fill: "none", strokeLinecap: "round" as const };

type Captions = { top?: string[]; bottom?: string[] };

const captions: Record<DiagramId, Captions> = {
  "heart-coronary": { top: ["شرايين تاجية مسدودة"], bottom: ["ضعف الضخ"] },
  remodeling: { bottom: ["قبل", "بعد: العضلة اتكبرت"] },
  preload: { top: ["سوائل داخلة"], bottom: ["سوائل خارجة"] },
  vessel: { bottom: ["قبل", "بعد التوسيع"] },
  survival: { top: ["تقليل الوفيات"], bottom: ["Digoxin: أعراض بس", "ACEIs/ARBs: وفيات أقل"] },
  "av-node": { top: ["نبضات أذينية سريعة"], bottom: ["البطين أهدى"] },
  fluid: { bottom: ["احتباس سوائل: تورم وكحة"] },
};

function Row({ items, position, stack }: { items?: string[]; position: "top" | "bottom"; stack?: boolean }) {
  if (!items?.length) return null;
  return (
    <div className={`ex-diagram-caption ${position}${stack ? " stack" : ""}`} dir="ltr">
      {items.map((text, index) => <span key={index}>{text}</span>)}
    </div>
  );
}

export default function BoardDiagram({ id }: { id: DiagramId }) {
  const cap = captions[id] ?? {};
  return (
    <div className="ex-diagram-wrap">
      <Row items={cap.top} position="top" />
      <Drawing id={id} />
      <Row items={cap.bottom} position="bottom" stack={id === "survival"} />
    </div>
  );
}

function Drawing({ id }: { id: DiagramId }) {
  if (id === "heart-coronary") {
    return (
      <svg className="ex-diagram" viewBox="0 0 200 120" aria-hidden="true">
        <path {...stroke} d="M62 30c-10 4-16 14-14 26 2 14 6 24 14 34 6 8 10 14 12 22 4-6 8-10 14-14 10-6 16-18 16-32 0-18-8-30-20-34-8-2-16-2-22-2Z" />
        <path {...faint} d="M74 44c8 6 12 14 12 24" />
        <path {...stroke} d="M92 40c8 2 14 8 16 18" />
        <path {...stroke} d="M120 26c10 8 16 20 16 34" />
        <path {...faint} d="M140 30c14 4 22 14 22 26 0 14-8 24-20 30" />
        <line x1="112" y1="52" x2="126" y2="66" stroke="#ff9d9d" strokeWidth="2.6" />
        <line x1="126" y1="52" x2="112" y2="66" stroke="#ff9d9d" strokeWidth="2.6" />
      </svg>
    );
  }
  if (id === "remodeling") {
    return (
      <svg className="ex-diagram" viewBox="0 0 200 120" aria-hidden="true">
        <path {...faint} d="M22 34c-6 8-8 20-6 30 2 12 10 20 20 22 12 2 20-6 22-18 2-14-4-28-16-34-8-4-16-4-20 0Z" />
        <path {...stroke} d="M96 20c-12 12-16 34-10 52 4 14 16 22 30 20 16-2 26-16 26-34 0-24-14-42-34-44-4 0-8 2-12 6Z" />
        <path {...stroke} d="M60 60h28" />
        <path {...stroke} d="M80 54l8 6-8 6" />
      </svg>
    );
  }
  if (id === "preload") {
    return (
      <svg className="ex-diagram" viewBox="0 0 200 120" aria-hidden="true">
        <path {...stroke} d="M84 40c-8 4-12 12-11 22 1 12 6 22 12 28 3 4 5 8 6 12 3-4 5-7 9-10 7-5 11-14 11-24 0-14-6-24-15-27-4-1-8-1-12-1Z" />
        <path {...stroke} d="M20 26v20" /><path {...stroke} d="M14 32l6-6 6 6" />
        <path {...stroke} d="M20 58v16" /><path {...stroke} d="M14 60l6-6 6 6" />
        <path {...stroke} d="M40 40c14 0 24 6 32 14" />
        <path {...stroke} d="M150 60c-12 2-22 8-30 16" />
        <path {...stroke} d="M176 40v20" /><path {...stroke} d="M170 54l6 6 6-6" />
      </svg>
    );
  }
  if (id === "vessel") {
    return (
      <svg className="ex-diagram" viewBox="0 0 200 120" aria-hidden="true">
        <path {...stroke} d="M16 34h60c6 0 10 4 10 10s-4 10-10 10H16" />
        <path {...stroke} d="M16 66h44c6 0 10 4 10 10s-4 10-10 10H16" />
        <path {...stroke} d="M104 44h72" /><path {...stroke} d="M104 56h72" />
        <path {...stroke} d="M104 74h86" /><path {...stroke} d="M104 86h86" />
      </svg>
    );
  }
  if (id === "survival") {
    // Two categories only: what the lecture actually compares is digoxin
    // against the drugs that lower mortality. Digoxin is the short bar, and
    // "symptoms only" belongs in its label, not in a bar of its own that reads
    // like a third kind of drug.
    return (
      <svg className="ex-diagram" viewBox="0 0 200 120" aria-hidden="true">
        <line x1="24" y1="98" x2="188" y2="98" {...faint} />
        <rect x="46" y="74" width="34" height="24" {...faint} />
        <rect x="118" y="26" width="34" height="72" {...stroke} />
        <path {...faint} d="M24 26h164" />
      </svg>
    );
  }
  if (id === "av-node") {
    return (
      <svg className="ex-diagram" viewBox="0 0 200 120" aria-hidden="true">
        <path {...stroke} d="M30 30c30-14 110-14 140 0" />
        <path {...stroke} d="M30 30v18c0 10 10 16 22 16h96c12 0 22-6 22-16V30" />
        <circle cx="100" cy="64" r="9" {...stroke} />
        <path {...faint} d="M48 22v14M70 18v14M92 16v12M114 16v12M136 18v14M156 22v12" />
        <path {...stroke} d="M100 76v14" />
        <path {...stroke} d="M94 104h44" />
      </svg>
    );
  }
  return (
    <svg className="ex-diagram" viewBox="0 0 200 120" aria-hidden="true">
      <path {...stroke} d="M60 24a14 14 0 1 0 0 28 14 14 0 0 0 0-28Z" />
      <path {...stroke} d="M60 52v34M60 60l-16 14M60 60l16 14M60 86l-12 18M60 86l12 18" />
      <path {...faint} d="M92 46c10 6 14 16 12 28" />
      <path {...faint} d="M120 60c8 2 14 8 16 16" />
    </svg>
  );
}
