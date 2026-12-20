/**
 * The visual beside a line, built from the lecture's own words.
 *
 * Every chain below is copied from the lecture's own summary table: the drugs it
 * names, the mechanism it gives them, and the effect it attributes. Nothing here
 * is added from a textbook. Where the lecture points at anatomy - the AV node
 * slowing conduction to the ventricles, the myocardium that remodels - the panel
 * is a licensed anatomical figure with its credit, because a chalk squiggle of a
 * heart teaches a medical student nothing.
 */
export type DiagramId =
  | "diuretics"
  | "beta-blockers"
  | "acei-arb"
  | "vasodilators"
  | "digoxin"
  | "conduction"
  | "myocardium";

type Chain = { drug: string; steps: string[]; note?: string };

/** The lecture's mechanism chain, drug by drug. */
const chains: Partial<Record<DiagramId, Chain>> = {
  diuretics: {
    drug: "Furosemide + Spironolactone",
    steps: ["↓ احتباس الصوديوم والماء", "↓ preload و afterload"],
    note: "spironolactone: ↓ الألدوستيرون → ↓ التليف",
  },
  "beta-blockers": {
    drug: "Metoprolol · Carvedilol · Bisoprolol",
    steps: ["↓ النغمة السمبثاوية", "↓ afterload", "↓ mortality (anti-remodeling)"],
    note: "جرعة صغيرة في الحالات المستمرة",
  },
  "acei-arb": {
    drug: "Captopril · Losartan",
    steps: ["↓ السمبثاوي و ↓ الألدوستيرون", "↓ preload و afterload", "↓ negative remodeling → ↓ mortality"],
    // The lecture's own sentence from its summary table, kept in its terms.
    note: "المحاضرة: أول اختيار في علاج الـ HF مع مدرات البول",
  },
  vasodilators: {
    drug: "Nitroglycerin · Hydralazine · Na nitroprusside",
    steps: ["توسيع الأوعية", "↓ preload و afterload"],
  },
  digoxin: {
    drug: "Digoxin",
    steps: ["↑ قوة الانقباض → ↑ cardiac output", "بيحسن الأعراض ويقلل دخول المستشفى"],
    note: "مش بيقلل الوفيات",
  },
};

/** Which visual belongs to a line, from what the line says. */
export function diagramFor(write: string, say: string): DiagramId | null {
  const text = `${write} ${say}`;
  if (/Digoxin/i.test(text) && /رجفان|رفرفة|AV|عقدة|بطين/i.test(text)) return "conduction";
  if (/مدرات|diuretic|furosemide|spironolactone|preload/i.test(text)) return "diuretics";
  if (/beta|بيتا/i.test(text)) return "beta-blockers";
  if (/ACEIs|ARBs|captopril|losartan/i.test(text)) return "acei-arb";
  if (/vasodilat|nitroglycerin|hydralazine|nitroprusside|موسع/i.test(text)) return "vasodilators";
  if (/remodeling|تشكيل|تدهور عضلة|شكل عضلة/i.test(text)) return "myocardium";
  if (/Digoxin/i.test(text)) return "digoxin";
  return null;
}

/**
 * Anatomy that has to be drawn rather than photographed: a specimen heart shows
 * a heart, not the change the lecture is talking about, and a white schematic on
 * a dark board does not read at phone width. Both are drawn here from the
 * lecture's own sentence, with labels set as text so nothing clips.
 */
const stroke = { stroke: "rgba(226,240,255,.9)", strokeWidth: 2.4, fill: "none", strokeLinecap: "round" as const, strokeLinejoin: "round" as const };
const faint = { stroke: "rgba(226,240,255,.5)", strokeWidth: 1.8, fill: "none", strokeLinecap: "round" as const };
const accent = { fill: "#7fd1b9" };

function ConductionPath() {
  // A heart outline with its chambers divided, so the pathway sits where it
  // actually runs: SA node high in the right atrium, AV node at the septal
  // junction, then the bundle and its branches down to the ventricles. The
  // lecture's point - that conduction through the AV node is what slows the
  // ventricular rate - is the only path drawn.
  return (
    <div className="ex-anatomy-drawn">
      <svg viewBox="0 0 200 130" aria-hidden="true">
        <path {...stroke} d="M100 10c-14 0-26 4-36 12-14 12-20 30-16 48 4 20 18 34 34 44 6 4 12 8 18 14 6-6 12-10 18-14 16-10 30-24 34-44 4-18-2-36-16-48-10-8-22-12-36-12Z" />
        <path {...faint} d="M100 16v86" />
        <path {...faint} d="M100 44c-12 0-24 2-34 8M100 44c12 0 24 2 34 8" />
        <circle cx="72" cy="34" r="5" {...accent} />
        <circle cx="100" cy="56" r="5" {...accent} />
        <path {...faint} d="M77 37c10 8 16 14 19 19" />
        <path {...stroke} d="M100 62v26M100 88l-12 12M100 88l12 12" />
        <path {...faint} d="M64 24c8 6 16 14 22 24" />
      </svg>
      <div className="ex-diagram-caption top" dir="rtl"><span>العقدة الجيبية</span><span>نبضات أذينية سريعة</span></div>
      <div className="ex-diagram-caption bottom" dir="rtl"><span>العقدة الأذينية البطينية: توصيل أبطأ</span><span>البطين أهدى</span></div>
    </div>
  );
}

function Remodeling() {
  // A ventricular cross-section, before and after. The wall is the drawing:
  // thick with a small cavity, then thin with a large cavity. The lecture's
  // sentence is about preventing that change, so the change is the picture.
  return (
    <div className="ex-anatomy-drawn">
      <svg viewBox="0 0 200 120" aria-hidden="true">
        <circle cx="54" cy="60" r="30" fill="none" stroke="rgba(226,240,255,.92)" strokeWidth="14" />
        <circle cx="54" cy="60" r="23" fill="rgba(11,18,32,.9)" stroke="none" />
        <circle cx="152" cy="60" r="38" fill="none" stroke="rgba(226,240,255,.92)" strokeWidth="5" />
        <circle cx="152" cy="60" r="35" fill="rgba(11,18,32,.9)" stroke="none" />
        <path {...faint} d="M90 60h20" />
        <path {...stroke} d="M106 52l8 8-8 8" />
      </svg>
      <div className="ex-diagram-caption bottom" dir="ltr"><span>قبل: جدار سميك</span><span>بعد: تجويف أكبر وجدار أرفع</span></div>
    </div>
  );
}

export default function BoardDiagram({ id }: { id: DiagramId }) {
  if (id === "conduction") return <div className="ex-diagram-wrap"><ConductionPath /></div>;
  if (id === "myocardium") return <div className="ex-diagram-wrap"><Remodeling /></div>;
  const chain = chains[id];
  if (!chain) return null;
  return (
    <div className="ex-diagram-wrap ex-chain">
      <div className="ex-chip drug">{chain.drug}</div>
      {chain.steps.map((step, index) => (
        <div className="ex-step" key={index}>
          <span className="ex-arrow" aria-hidden="true">→</span>
          <div className="ex-chip effect">{step}</div>
        </div>
      ))}
      {chain.note ? <div className="ex-note">{chain.note}</div> : null}
    </div>
  );
}
