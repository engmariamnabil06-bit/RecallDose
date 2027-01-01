/**
 * The shape a practical exam takes in each faculty.
 *
 * A practical is not one thing. Physiotherapy is asked to name a structure and
 * order an examination; medicine is handed an ECG or a case; dentistry names a
 * tooth and orders a procedure; pharmacy reads a prescription and checks a
 * dose; nursing works through a procedure and its checks. The generator is told
 * which of those it is writing, so the stations a student sees are the ones
 * their own practical would ask.
 *
 * Each shape also carries what it honestly cannot do. A keyboard cannot watch a
 * student's hands, so no station claims to mark a hand skill: it asks for the
 * ordered steps, the structure they would palpate, or the finding they would
 * look for. That sentence is shown to the student rather than buried here.
 */

export type StationKind = { key: string; en: string; ar: string };

export type FacultyShape = {
  key: string;
  en: string;
  ar: string;
  /** Words in a profile's faculty field that mean this shape. */
  aliases: string[];
  kinds: StationKind[];
  /** What a station in this faculty asks, appended to the generation prompt. */
  instruction: string;
  /** What this station format cannot grade, said plainly to the student. */
  cannotGrade: { en: string; ar: string };
};

const IDENTIFY = { key: "identify", en: "Identify", ar: "تعرف" };
const SEQUENCE = { key: "sequence", en: "Order the steps", ar: "رتّب الخطوات" };
const NEXT_STEP = { key: "next-step", en: "What next", ar: "الخطوة اللي بعدها" };
const SPOT = { key: "spot", en: "Spot diagnosis", ar: "تشخيص من الصورة" };
const PRESCRIPTION = { key: "prescription", en: "Read the prescription", ar: "اقرا الروشتة" };
const CALCULATION = { key: "calculation", en: "Dose calculation", ar: "حساب الجرعة" };
const PROCEDURE = { key: "procedure", en: "Procedure", ar: "إجراء" };

export const FACULTY_SHAPES: FacultyShape[] = [
  {
    key: "physiotherapy",
    en: "Physiotherapy",
    ar: "علاج طبيعي",
    aliases: ["physio", "physical therapy", "علاج طبيعي", "العلاج الطبيعي", "physiotherapy"],
    kinds: [IDENTIFY, SEQUENCE, NEXT_STEP],
    instruction: `This is a physiotherapy practical. Write stations of these three kinds only:
- identify: name the muscle, nerve, joint, movement or special test the material describes ("Which muscle produces this movement?", "Which nerve supplies this area?").
- sequence: ask for the steps of an examination or a treatment in the right order ("Put the steps of the shoulder examination in order").
- next-step: a short case from the material, then "what would you do next / which test would you do".
Name the structure and the movement with the words the material uses. Never ask the student to perform a technique with their hands.`,
    cannotGrade: {
      en: "A station asks what you would do and in what order. It cannot watch your hands, so the technique itself is practised in clinic, not marked here.",
      ar: "المحطة بتسألك هتعمل إيه وبأي ترتيب. مش بتشوف إيديك، فالمهارة نفسها بتتدرب في العيادة مش بتتصحح هنا.",
    },
  },
  {
    key: "medicine",
    en: "Medicine",
    ar: "طب",
    aliases: ["medicine", "mbbs", "طب", "الطب", "human medicine"],
    kinds: [SPOT, SEQUENCE, NEXT_STEP],
    instruction: `This is a medicine practical (clinical examination and case stations). Write stations of these three kinds only:
- sequence: the steps of a clinical examination, in order, as the material describes them.
- spot: an imaging, ECG or clinical finding described from the material, then "what does this show" or "what is the most likely finding".
- next-step: a short case built only from the material, then "what is the next step in management".
Use the material's own clinical terms and its own values. Never invent a finding, a drug or a dose the material does not state.`,
    cannotGrade: {
      en: "A station asks what you would look for, in what order, and what you would do next. It cannot examine a patient with you, so bedside technique is practised in the hospital, not marked here.",
      ar: "المحطة بتسألك هتدور على إيه، وبأي ترتيب، وهتعمل إيه بعدها. مش بتكشف على مريض معاك، فالمهارة السريرية بتتدرب في المستشفى مش بتتصحح هنا.",
    },
  },
  {
    key: "dentistry",
    en: "Dentistry",
    ar: "طب أسنان",
    aliases: ["dent", "dental", "أسنان", "اسنان", "طب اسنان", "طب أسنان", "dentistry"],
    kinds: [IDENTIFY, SEQUENCE, PROCEDURE],
    instruction: `This is a dentistry practical. Write stations of these three kinds only:
- identify: which tooth, which surface, which instrument or which material the material describes.
- sequence: the steps of a procedure in the right order.
- procedure: what you would do at one stated point of a procedure, or which instrument you would pick next and why.
Use the material's own tooth notation and its own material names. Never invent a step the material does not describe.`,
    cannotGrade: {
      en: "A station asks you to name the tooth, the instrument and the order of the steps. It cannot see your handpiece, so the hand skill is practised on the model, not marked here.",
      ar: "المحطة بتسألك تسمّي الضرس والأداة وترتيب الخطوات. مش بتشوف إيدك على الجهاز، فالمهارة اليدوية بتتدرب على الموديل مش بتتصحح هنا.",
    },
  },
  {
    key: "pharmacy",
    en: "Pharmacy",
    ar: "صيدلة",
    aliases: ["pharm", "صيدلة", "صيدلي", "pharmacy", "clinical pharmacy"],
    kinds: [PRESCRIPTION, CALCULATION, IDENTIFY],
    instruction: `This is a pharmacy practical. Write stations of these three kinds only:
- prescription: a short prescription or medication order written from the material (drug, strength, frequency, route), then one question about it: the daily dose, the interaction to check, or the counselling point.
- calculation: a dose or dilution calculation that uses only numbers stated in the material, with the working expected.
- identify: which drug class, which mechanism, or which side effect the material describes.
Never state a dose, a concentration or an interaction the material does not contain. If the material gives no numbers, write no calculation station.`,
    cannotGrade: {
      en: "A station asks you to read the order, do the numbers and name the check you would make. It cannot watch you dispense, so the counter work is practised in the pharmacy, not marked here.",
      ar: "المحطة بتسألك تقرا الروشتة وتحسب وتقول هتراجع على إيه. مش بتشوفك بتصرف، فالشغل على الكاونتر بيتدرب في الصيدلية مش بيتصحح هنا.",
    },
  },
  {
    key: "nursing",
    en: "Nursing",
    ar: "تمريض",
    aliases: ["nursing", "nurse", "تمريض", "التمريض"],
    kinds: [PROCEDURE, SEQUENCE, NEXT_STEP],
    instruction: `This is a nursing practical. Write stations of these three kinds only:
- sequence: the steps of a procedure in the order the material gives them, including the safety checks the material names.
- procedure: one point of a procedure, then "what do you do at this step and why".
- next-step: an observation set or a situation from the material, then "what is your next action".
Use the material's own numbers for observations, times and volumes. Never add a step, a check or a value the material does not state.`,
    cannotGrade: {
      en: "A station asks for the steps, the checks and the next action. It cannot watch the procedure, so the hands-on skill is signed off in the lab or on the ward, not marked here.",
      ar: "المحطة بتسألك عن الخطوات والمراجعات والخطوة اللي بعدها. مش بتشوف الإجراء، فالمهارة العملية بتتعتمد في اللاب أو العنبر مش بتتصحح هنا.",
    },
  },
  {
    key: "generic",
    en: "Practical (any faculty)",
    ar: "عملي (أي كلية)",
    aliases: [],
    kinds: [IDENTIFY, SEQUENCE, NEXT_STEP],
    instruction: `Write stations of these three kinds only: identify (name the structure, term or value the material describes), sequence (the steps of a procedure in the right order), and next-step (a short case from the material, then what you would do next).
Use the material's own vocabulary. Never ask for a hand skill, and never ask about anything the material does not cover.`,
    cannotGrade: {
      en: "A station asks what you would do, in what order, and why. Anything that needs your hands is practised in the lab, not marked here.",
      ar: "المحطة بتسألك هتعمل إيه، وبأي ترتيب، وليه. أي حاجة محتاجة إيديك بتتدرب في اللاب مش بتتصحح هنا.",
    },
  },
];

/** The shape for a profile's faculty, or the honest generic one. */
export function shapeFor(faculty: string | null | undefined): FacultyShape {
  const value = String(faculty ?? "").trim().toLowerCase();
  if (!value) return FACULTY_SHAPES[FACULTY_SHAPES.length - 1];
  for (const shape of FACULTY_SHAPES) {
    if (shape.key === value) return shape;
    if (shape.aliases.some((alias) => value.includes(alias.toLowerCase()))) return shape;
  }
  return FACULTY_SHAPES[FACULTY_SHAPES.length - 1];
}

export function kindLabel(shape: FacultyShape, key: string): { en: string; ar: string } {
  const found = shape.kinds.find((kind) => kind.key === key);
  return found ? { en: found.en, ar: found.ar } : { en: key, ar: key };
}
