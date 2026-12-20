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

const credits: Partial<Record<DiagramId, { src: string; alt: string; credit: string }>> = {
  conduction: {
    src: "/diagrams/cardiac-conduction-openstax.jpg",
    alt: "مسار النبضة في القلب",
    credit: "OpenStax College, CC BY 3.0, via Wikimedia Commons",
  },
  myocardium: {
    src: "/diagrams/myocardium-lynch.jpg",
    alt: "عضلة القلب",
    credit: "Patrick J. Lynch, CC BY 2.5, via Wikimedia Commons",
  },
};

export default function BoardDiagram({ id }: { id: DiagramId }) {
  const photo = credits[id];
  if (photo) {
    return (
      <figure className="ex-diagram-wrap">
        <img className="ex-anatomy" src={photo.src} alt={photo.alt} />
        <figcaption className="ex-credit">{photo.credit}</figcaption>
      </figure>
    );
  }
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
