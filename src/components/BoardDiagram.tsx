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
  | "myocardium"
  | "mortality"
  | "heart-chambers";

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
    // The lecture's own sentence from its summary table. It is a choice claim,
    // so it is only shown on a line that is about choosing, and always with the
    // lecture named: on a line about remodeling it read as general guidance.
    note: "المحاضرة: أول اختيار في علاج الـ HF المزمن مع المدرات",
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
function matchDiagram(text: string): DiagramId | null {
  if (/Digoxin/i.test(text) && /رجفان|رفرفة|AV|عقدة|بطين/i.test(text)) return "conduction";
  // A line that puts several drug classes against mortality is the mortality
  // line, whatever else it names: showing one drug's mechanism chain there would
  // hand that single drug the claim the lecture makes about the group.
  const classes = ["ACEIs", "ARBs", "beta", "spironolactone"].filter((name) => new RegExp(name, "i").test(text)).length;
  if (classes >= 2 && /الوفيات|mortality|survival/i.test(text)) return "mortality";
  if (/Digoxin/i.test(text)) return "digoxin";
  if (/ACEIs|ARBs|captopril|losartan/i.test(text)) return "acei-arb";
  if (/beta|بيتا/i.test(text)) return "beta-blockers";
  if (/vasodilat|nitroglycerin|hydralazine|nitroprusside|موسع/i.test(text)) return "vasodilators";
  if (/remodeling|تشكيل|تدهور عضلة|شكل عضلة/i.test(text)) return "myocardium";
  // A line about survival with no drug named in it is the mortality line, and it
  // gets the split panel. Diuretics come last on purpose: naming spironolactone
  // used to drag the diuretic chain onto a line about mortality, which read as
  // furosemide cutting deaths. The lecture does not say that.
  if (/الوفيات|mortality|survival/i.test(text)) return "mortality";
  if (/مدرات|diuretic|furosemide|spironolactone|preload/i.test(text)) return "diuretics";
  return null;
}

export function diagramFor(write: string, say: string): DiagramId | null {
  // The written line decides the picture, and the spoken sentence is only the
  // fallback. A line headed "ACEIs and ARBs reduce remodeling" was drawing the
  // diuretic chain because the sentence under it also named spironolactone: the
  // board showed a picture of the previous idea while she spoke the next one.
  return matchDiagram(write) ?? matchDiagram(say);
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
  // One ventricle in cross-section, and one only. The lecture says therapy aims
  // to prevent remodeling and never describes a course of it, so the drawing is
  // a single schematic example of a remodeled ventricle - large cavity, thin
  // wall - labelled as an example and not as a progression. It also carries no
  // arrow: an arrow from thick to thin would be a claim the lecture does not
  // make, and it read left to right against right-to-left labels.
  return (
    <div className="ex-anatomy-drawn">
      <div className="ex-diagram-caption top" dir="rtl"><span>من المحاضرة: منع تغير شكل عضلة القلب هدف العلاج</span></div>
      <svg viewBox="0 0 200 120" aria-hidden="true">
        <circle cx="100" cy="60" r="44" fill="none" stroke="rgba(226,240,255,.92)" strokeWidth="7" />
        <circle cx="100" cy="60" r="40" fill="rgba(11,18,32,.9)" stroke="none" />
      </svg>
      <div className="ex-diagram-caption bottom" dir="rtl"><span>مثال تخطيطي: تجويف أكبر وجدار أرفع</span></div>
    </div>
  );
}

function MortalityPanel() {
  // The one distinction the lecture makes and a student will be examined on:
  // four drugs are proven to cut deaths, and the diuretic is for symptoms. The
  // panel is the lecture's own split, scoped to chronic heart failure, with the
  // lecture named on it, so nothing here reads as advice for another patient.
  return (
    <div className="ex-diagram-wrap ex-mortality">
      <div className="ex-mortality-scope">في فشل القلب الانقباضي (systolic HF · EF منخفض) · من المحاضرة</div>
      <div className="ex-mortality-cols">
        <div className="ex-mortality-col yes">
          <div className="ex-mortality-head">أثبتت إنها بتقلل الوفيات</div>
          <div className="ex-mortality-items">
            <span>ACEIs</span><span>ARBs</span><span>Beta blockers</span><span>Spironolactone</span>
          </div>
        </div>
        <div className="ex-mortality-col no">
          <div className="ex-mortality-head">لتحسين الأعراض</div>
          <div className="ex-mortality-items">
            <span>Furosemide</span><span>Digoxin</span>
          </div>
        </div>
      </div>
      <div className="ex-note">المدرات لتقليل الـ preload والأعراض، والـ Digoxin بيحسن الأعراض ويقلل دخول المستشفى.</div>
    </div>
  );
}

function HeartChambers() {
  // Four chambers, the septum between them, and the two valve levels. Schematic
  // on purpose: the teaching point is the arrangement and the one-way flow, not
  // the shape of a specimen. Labels are text beside the drawing, never inside it,
  // so nothing clips at phone width.
  return (
    <div className="ex-anatomy-drawn">
      <div className="ex-diagram-caption top" dir="rtl"><span>أذين أيمن</span><span>أذين أيسر</span></div>
      <svg viewBox="0 0 200 150" aria-hidden="true">
        {/* the heart itself: atria across the top, tapering to the apex below */}
        <path {...stroke} d="M100 10c32 0 58 16 58 40 0 8-3 15-8 22-9 12-24 30-50 62-26-32-41-50-50-62-5-7-8-14-8-22 0-24 26-40 58-40z" />
        {/* the two atria sit above this line, the two ventricles below it */}
        <path {...faint} d="M44 62h112" />
        {/* the septum, running down to the apex */}
        <path {...stroke} d="M100 62v62" />
        {/* atrioventricular valves: a flap on each side of the septum */}
        <path {...stroke} d="M88 62l-9 14M88 62l9 14" />
        <path {...stroke} d="M112 62l-9 14M112 62l9 14" />
        {/* semilunar valves at the two outflows, up in the atria */}
        <path {...stroke} d="M70 24l10 10M70 24l-1 13" />
        <path {...stroke} d="M130 24l-10 10M130 24l1 13" />
        {/* the two atria, named by the two openings at the top */}
        <circle cx="70" cy="46" r="2.5" {...accent} />
        <circle cx="130" cy="46" r="2.5" {...accent} />
      </svg>
      <div className="ex-diagram-caption bottom" dir="rtl"><span>بطين أيمن</span><span>بطين أيسر</span></div>
      <div className="ex-note">الصمامات: Tricuspid و Mitral بين الأذين والبطين · Aortic و Pulmonary على الخروج</div>
    </div>
  );
}

export default function BoardDiagram({ id, showNote }: { id: DiagramId; showNote?: boolean }) {
  if (id === "conduction") return <div className="ex-diagram-wrap"><ConductionPath /></div>;
  if (id === "myocardium") return <div className="ex-diagram-wrap"><Remodeling /></div>;
  if (id === "mortality") return <MortalityPanel />;
  if (id === "heart-chambers") return <div className="ex-diagram-wrap"><HeartChambers /></div>;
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
      {chain.note && showNote ? <div className="ex-note">{chain.note}</div> : null}
    </div>
  );
}
