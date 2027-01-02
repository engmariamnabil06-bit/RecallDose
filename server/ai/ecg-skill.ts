/**
 * Reading an ECG strip: the second skill in «نمّي مهاراتك».
 *
 * The skill is built the same way as the prescription one, and for the same
 * reason: a threshold or a pattern name is a fact that has to come from a source
 * a student could check, never from a model's memory.
 *
 *  - The reading order (rate, rhythm, axis, intervals, then the pattern), the
 *    normal values and the pattern library are constants in this file. Every one
 *    of them is written from a named, openly licensed or freely readable source,
 *    and each block carries that source so the page can print it.
 *  - What the student's own lecture says about each step comes from the material
 *    they uploaded and nowhere else. A step the material does not cover is named
 *    in "notCovered" instead of being filled in from general medicine.
 *  - The exercise is a real strip with a known reading: openly licensed images
 *    from Wikimedia Commons, each credited with its author and licence, and each
 *    with the finding its source records. Nothing here is a drawn or invented
 *    tracing, and the marker compares the student's answer with that reading
 *    rather than asking a model to judge it.
 */
import { callGemini } from "./study-ai.js";
import {
  appearsIn, markItem, parseJson, scoreMarks, verdictFeedback,
  type ExerciseItem, type ItemMark, type SkillLanguage,
} from "./skill-shared.js";

export type { SkillLanguage } from "./skill-shared.js";

/** The sources every threshold on this page comes from. */
export const ECG_SOURCES = {
  openrn: {
    label: "Open RN — Nursing Advanced Skills, Ch. 7 «Interpret Basic ECG» (WisTech Open, CC BY 4.0)",
    short: "Open RN, Nursing Advanced Skills, ch. 7",
    url: "https://www.ncbi.nlm.nih.gov/books/NBK594493/",
  },
  statpearls: {
    label: "StatPearls — «Electrocardiogram» (NCBI Bookshelf, NBK549803)",
    short: "StatPearls, Electrocardiogram",
    url: "https://www.ncbi.nlm.nih.gov/books/NBK549803/",
  },
} as const;

const OPENRN = ECG_SOURCES.openrn.short;
const STATPEARLS = ECG_SOURCES.statpearls.short;

export type Bilingual = { en: string; ar: string };

export type EcgStep = {
  key: string;
  title: Bilingual;
  what: Bilingual;
  normal: Bilingual;
  source: string;
};

/**
 * The fixed order a strip is read in. Rate first because it decides which of the
 * other numbers are read against which normal, then rhythm, then axis, then the
 * intervals, and only then the name of the pattern.
 */
export const ECG_STEPS: EcgStep[] = [
  {
    key: "rate",
    title: { en: "Rate", ar: "السرعة" },
    what: {
      en: "Count the R waves in a six-second strip and multiply by ten. On a regular rhythm, 300 divided by the number of large squares between two R waves gives the same answer, and 1500 divided by the small squares is the precise one.",
      ar: "عدّ موجات R في شريط ٦ ثواني واضرب في ١٠. ولو الإيقاع منتظم، ٣٠٠ على عدد المربعات الكبيرة بين موجتين R بتديك نفس الرقم، و١٥٠٠ على المربعات الصغيرة بتديك الرقم بالظبط.",
    },
    normal: { en: "60 to 100 a minute.", ar: "من ٦٠ لـ ١٠٠ في الدقيقة." },
    source: `${OPENRN}; ${STATPEARLS}`,
  },
  {
    key: "rhythm",
    title: { en: "Rhythm", ar: "الإيقاع" },
    what: {
      en: "Look at leads I, II, aVF and V1, and answer five things: is there a P wave before every QRS, are the P waves regular, is the QRS narrow or wide, does every P carry a QRS, and are the R-R intervals equal across the whole strip.",
      ar: "بص على العروق I و II و aVF و V1، وجاوب خمس حاجات: فيه موجة P قبل كل QRS؟ موجات P منتظمة؟ الـ QRS ضيق ولا عريض؟ كل P وراها QRS؟ والمسافات بين R و R متساوية على طول الشريط؟",
    },
    normal: {
      en: "A P wave before every QRS, equal R-R intervals, and a narrow QRS.",
      ar: "موجة P قبل كل QRS، مسافات R-R متساوية، و QRS ضيق.",
    },
    source: `${OPENRN}; ${STATPEARLS}`,
  },
  {
    key: "axis",
    title: { en: "Axis", ar: "المحور" },
    what: {
      en: "Look at lead I and lead aVF. Positive in both is a normal axis. Positive in I with a negative aVF is leftward, and lead II then says whether it is still inside the normal range. Negative in I with a positive aVF is rightward, and negative in both is indeterminate.",
      ar: "بص على I و aVF. موجبين الاتنين = محور طبيعي. موجب في I وسالب في aVF = المحور مايل للشمال، وساعتها II بيقولك هو لسه جوه الطبيعي ولا لأ. سالب في I وموجب في aVF = مايل لليمين، وسالب في الاتنين = مش واضح.",
    },
    normal: { en: "Between -30 and +90 degrees.", ar: "بين ‎-٣٠‎ و ‎+٩٠‎ درجة." },
    source: STATPEARLS,
  },
  {
    key: "intervals",
    title: { en: "Intervals", ar: "المسافات" },
    what: {
      en: "Measure the PR from the start of the P wave to the start of the QRS, the QRS from its first deflection to where it returns to the baseline, and the QT from the start of the QRS to the end of the T wave. One small square is 0.04 seconds at the standard 25 mm a second.",
      ar: "قيس الـ PR من أول موجة P لأول الـ QRS، والـ QRS من أول انحراف لحد رجوعه للخط، والـ QT من أول الـ QRS لآخر موجة T. المربع الصغير = ٠٫٠٤ ثانية على سرعة الورق القياسية ٢٥ مم/ثانية.",
    },
    normal: {
      en: "PR 0.12 to 0.20 seconds, QRS 0.06 to 0.12 seconds, QT 0.36 to 0.44 seconds. When the rate is not normal, read the corrected QT, because the QT moves with the rate.",
      ar: "PR من ٠٫١٢ لـ ٠٫٢٠ ثانية، QRS من ٠٫٠٦ لـ ٠٫١٢ ثانية، QT من ٠٫٣٦ لـ ٠٫٤٤ ثانية. ولما السرعة مش طبيعية اقرا الـ QTc، لأن الـ QT بيتحرك مع السرعة.",
    },
    source: OPENRN,
  },
  {
    key: "patterns",
    title: { en: "The pattern", ar: "النمط" },
    what: {
      en: "Only now name the rhythm, from what the four steps above measured, not from the shape of a single beat.",
      ar: "دلوقتي بس سمّي الإيقاع، من اللي الأربع خطوات اللي فوق قاسوه، مش من شكل ضربة واحدة.",
    },
    normal: {
      en: "The five patterns worth knowing first are sinus rhythm, atrial fibrillation, atrial flutter, the AV blocks and the wide-complex rhythms.",
      ar: "أول خمس أنماط تستاهل تعرفها: إيقاع الجيب، الرجفان الأذيني، الرفرفة الأذينية، انسداد العقدة الأذينية-البطينية، والإيقاعات العريضة.",
    },
    source: OPENRN,
  },
];

export type EcgPattern = {
  key: string;
  name: Bilingual;
  see: Bilingual;
  means: Bilingual;
  source: string;
};

/** The pattern library: what you see, and what it means. */
export const ECG_PATTERNS: EcgPattern[] = [
  {
    key: "nsr",
    name: { en: "Normal sinus rhythm", ar: "إيقاع الجيب الطبيعي" },
    see: {
      en: "A P wave before every QRS, rate 60 to 100, and every component within its normal limits.",
      ar: "موجة P قبل كل QRS، سرعة من ٦٠ لـ ١٠٠، وكل مكوّن جوه حده الطبيعي.",
    },
    means: {
      en: "The normal pattern. Nothing here is corrected.",
      ar: "النمط الطبيعي. مفيش حاجة هنا بتتصحح.",
    },
    source: OPENRN,
  },
  {
    key: "brady",
    name: { en: "Sinus bradycardia", ar: "بطء إيقاع الجيب" },
    see: { en: "A sinus rhythm slower than 60 a minute.", ar: "إيقاع جيب أبطأ من ٦٠ في الدقيقة." },
    means: {
      en: "Can be normal in a fit person, and can be a cardiac condition or a drug effect.",
      ar: "ممكن يكون طبيعي في شخص رياضي، وممكن يكون مرض في القلب أو تأثير دوا.",
    },
    source: OPENRN,
  },
  {
    key: "tachy",
    name: { en: "Sinus tachycardia", ar: "سرعة إيقاع الجيب" },
    see: { en: "A sinus rhythm faster than 100 a minute.", ar: "إيقاع جيب أسرع من ١٠٠ في الدقيقة." },
    means: {
      en: "A fast rate with a cause behind it: stress, exercise, fever, anaemia, low oxygen, or a drug.",
      ar: "سرعة وراها سبب: إجهاد، مجهود، سخونية، أنيميا، نقص أكسجين، أو دوا.",
    },
    source: OPENRN,
  },
  {
    key: "af",
    name: { en: "Atrial fibrillation", ar: "الرجفان الأذيني" },
    see: {
      en: "No clear P waves and a wavy baseline, with R-R intervals that are irregularly irregular.",
      ar: "مفيش موجات P واضحة والخط مموّج، والمسافات بين R و R غير منتظمة من غير نمط.",
    },
    means: {
      en: "The atria quiver instead of contracting. The rate needs controlling and there is a stroke risk from blood pooling in the atria.",
      ar: "الأذين بيرتجف بدل ما ينقبض. السرعة محتاجة ضبط، وفيه خطر جلطة لأن الدم بيتجمّع في الأذين.",
    },
    source: OPENRN,
  },
  {
    key: "flutter",
    name: { en: "Atrial flutter", ar: "الرفرفة الأذينية" },
    see: {
      en: "Sawtooth atrial waves at 250 to 300 a minute, with a ventricular rate that is different and may be regular or irregular.",
      ar: "موجات أذينية بشكل المنشار بسرعة ٢٥٠ لـ ٣٠٠ في الدقيقة، وسرعة البطين مختلفة وممكن تكون منتظمة أو لأ.",
    },
    means: {
      en: "Fast regular atrial impulses; the heart fills poorly, and there is a stroke risk.",
      ar: "نبضات أذينية سريعة ومنتظمة؛ القلب بيمتلي بشكل ناقص، وفيه خطر جلطة.",
    },
    source: OPENRN,
  },
  {
    key: "pvc",
    name: { en: "Premature ventricular contraction", ar: "انقباض بطيني مبكر" },
    see: {
      en: "A wide, bizarre QRS inside an otherwise normal sinus rhythm.",
      ar: "QRS عريض وغريب وسط إيقاع جيب طبيعي.",
    },
    means: {
      en: "An ectopic beat from the ventricle. Occasional ones are common; a rising frequency is what matters.",
      ar: "ضربة شاذة جاية من البطين. القليل منها شائع؛ اللي يهم هو زيادة عددها.",
    },
    source: OPENRN,
  },
  {
    key: "svt",
    name: { en: "Supraventricular tachycardia", ar: "تسارع فوق بطيني" },
    see: {
      en: "A narrow QRS of 0.10 seconds or less at over 160 a minute, with the P waves often impossible to see.",
      ar: "QRS ضيق ٠٫١٠ ثانية أو أقل بسرعة أكتر من ١٦٠ في الدقيقة، وموجات P غالبًا مش بتتشاف.",
    },
    means: {
      en: "A fast rhythm coming from above the ventricles; cardiac output falls because the ventricles cannot fill.",
      ar: "إيقاع سريع جاي من فوق البطينين؛ القلب بيطلع كمية دم أقل لأن البطين مش بيلحق يمتلي.",
    },
    source: OPENRN,
  },
  {
    key: "vt",
    name: { en: "Ventricular tachycardia", ar: "تسارع بطيني" },
    see: {
      en: "Wide QRS complexes with no visible P or T waves, often over 120 a minute.",
      ar: "مركبات QRS عريضة من غير موجات P أو T واضحة، وغالبًا أسرع من ١٢٠ في الدقيقة.",
    },
    means: {
      en: "An emergency: cardiac output falls fast and the client cannot hold it for long.",
      ar: "حالة طارئة: القلب بيضعف بسرعة والمريض مش بيستحملها كتير.",
    },
    source: OPENRN,
  },
  {
    key: "vf",
    name: { en: "Ventricular fibrillation", ar: "الرجفان البطيني" },
    see: { en: "No organised QRS complexes: the ventricles quiver.", ar: "مفيش مركبات QRS منظمة: البطين بيرتجف." },
    means: {
      en: "Cardiac arrest, and one of the rhythms that needs defibrillation.",
      ar: "توقف قلبي، ومن الإيقاعات اللي محتاجة صدمة كهربية.",
    },
    source: OPENRN,
  },
  {
    key: "avb1",
    name: { en: "First-degree AV block", ar: "انسداد أذيني-بطيني من الدرجة الأولى" },
    see: {
      en: "A PR interval longer than 0.20 seconds, with a P wave before every QRS.",
      ar: "مسافة PR أطول من ٠٫٢٠ ثانية، وفيه موجة P قبل كل QRS.",
    },
    means: {
      en: "A delay at the AV node. Often no treatment is needed, but it can be an early sign of conduction disease.",
      ar: "تأخير في العقدة الأذينية-البطينية. غالبًا مش محتاج علاج، لكن ممكن يكون بداية مشكلة في التوصيل.",
    },
    source: STATPEARLS,
  },
  {
    key: "bbb",
    name: { en: "Bundle branch block", ar: "انسداد حزمة" },
    see: {
      en: "A QRS wider than 0.12 seconds with the pattern of the blocked bundle in V1 and V6.",
      ar: "QRS أعرض من ٠٫١٢ ثانية، مع شكل الحزمة المسدودة في V1 و V6.",
    },
    means: {
      en: "One bundle is not conducting. A left bundle block usually means underlying disease; a right one can be a normal variant.",
      ar: "حزمة من الاتنين مش بتوصّل. انسداد الشمال غالبًا معناه مرض أصلي؛ واليمين ممكن يكون طبيعي في ناس.",
    },
    source: STATPEARLS,
  },
];

export type StripCredit = {
  author: string;
  license: string;
  licenseUrl: string;
  sourceUrl: string;
  file: string;
};

export type EcgStrip = {
  id: string;
  image: string;
  title: Bilingual;
  credit: StripCredit;
  /** What the image's own source records about this tracing. */
  sourceReading: Bilingual;
  items: ExerciseItem[];
};

const COMMONS = "https://commons.wikimedia.org/wiki/File:";

/**
 * The strips the exercise is marked on.
 *
 * Each one is a real recorded tracing, openly licensed, and each reading below
 * is the finding its source records for it. The items ask only what that
 * tracing shows: the rate the source states, the regularity and P waves that are
 * visible on it, and the intervals the source measured.
 */
export const ECG_STRIPS: EcgStrip[] = [
  {
    id: "af-90",
    image: "/skills/ecg/af-90.jpg",
    title: { en: "A 54-year-old man, no P waves", ar: "راجل ٥٤ سنة، مفيش موجات P" },
    credit: {
      author: "Ewingdo",
      license: "CC BY-SA 4.0",
      licenseUrl: "https://creativecommons.org/licenses/by-sa/4.0/",
      sourceUrl: `${COMMONS}ECG_Atrial_Fibrillation_90_bpm.jpg`,
      file: "ECG Atrial Fibrillation 90 bpm.jpg",
    },
    sourceReading: {
      en: "The source records a 54-year-old man with atrial fibrillation and a controlled ventricular response: 90 beats a minute, QT/QTc 348/425 ms.",
      ar: "المصدر بيقول إن الرسم لراجل ٥٤ سنة عنده رجفان أذيني واستجابة بطينية متحكَّم فيها: ٩٠ ضربة في الدقيقة، و QT/QTc ٣٤٨/٤٢٥ مللي ثانية.",
    },
    items: [
      {
        key: "rate",
        kind: "number",
        label: { en: "The ventricular rate, in beats a minute", ar: "سرعة البطين، ضربة في الدقيقة" },
        expected: { en: "90 a minute", ar: "٩٠ في الدقيقة" },
        value: 90,
        tolerance: 8,
        accept: [],
        why: {
          en: "Count the beats in the lead II strip at the bottom and multiply by ten, or divide 300 by the large squares between two R waves. The source records 90.",
          ar: "عدّ الضربات في شريط II اللي تحت واضرب في ١٠، أو اقسم ٣٠٠ على المربعات الكبيرة بين موجتين R. المصدر بيقول ٩٠.",
        },
        source: "Image source record",
      },
      {
        key: "regularity",
        kind: "choice",
        label: { en: "Is the rhythm regular?", ar: "الإيقاع منتظم؟" },
        options: [
          { id: "regular", en: "Regular", ar: "منتظم" },
          { id: "irregular", en: "Irregular", ar: "غير منتظم" },
        ],
        answer: "irregular",
        expected: { en: "Irregular, and irregularly so", ar: "غير منتظم، وبشكل عشوائي" },
        accept: [],
        why: {
          en: "Measure R to R across the strip: the gaps are different lengths and there is no repeating pattern.",
          ar: "قيس من R لـ R على طول الشريط: المسافات مختلفة ومفيش نمط متكرر.",
        },
        source: OPENRN,
      },
      {
        key: "pwaves",
        kind: "choice",
        label: { en: "What are the P waves doing?", ar: "موجات P عاملة إيه؟" },
        options: [
          { id: "present", en: "One before every QRS", ar: "واحدة قبل كل QRS" },
          { id: "absent", en: "No clear P waves", ar: "مفيش موجات P واضحة" },
          { id: "sawtooth", en: "Sawtooth waves", ar: "موجات بشكل المنشار" },
        ],
        answer: "absent",
        expected: { en: "No clear P waves; the baseline is wavy", ar: "مفيش موجات P واضحة؛ الخط مموّج" },
        accept: [],
        why: {
          en: "In atrial fibrillation the atria quiver, so there is no organised P wave to see, only a wavy baseline.",
          ar: "في الرجفان الأذيني الأذين بيرتجف، فمفيش موجة P منظمة تتشاف، بس خط مموّج.",
        },
        source: OPENRN,
      },
      {
        key: "axis",
        kind: "choice",
        label: { en: "Lead I is positive and lead II is positive, aVF is negative. Which way does the axis point?", ar: "العِرق I موجب و II موجب و aVF سالب. المحور فين؟" },
        options: [
          { id: "normal", en: "Normal (about 0 to +90)", ar: "طبيعي (تقريبًا ٠ لـ ‎+٩٠‎)" },
          { id: "left", en: "Left (-30 to -90)", ar: "شمال (‎-٣٠‎ لـ ‎-٩٠‎)" },
          { id: "right", en: "Right (+90 to +180)", ar: "يمين (‎+٩٠‎ لـ ‎+١٨٠‎)" },
        ],
        answer: "normal",
        expected: {
          en: "Normal. I and aVF disagree, but lead II is positive, so the axis stays inside the normal range.",
          ar: "طبيعي. I و aVF مش متفقين، بس II موجب، فالمحور لسه جوه المدى الطبيعي.",
        },
        accept: [],
        why: {
          en: "A positive lead I with a negative aVF is leftward; a positive lead II keeps it between 0 and -30, which is still inside the normal -30 to +90.",
          ar: "I موجب مع aVF سالب معناه اتجاه شمال؛ و II الموجب بيخليه بين ٠ و ‎-٣٠‎، اللي لسه جوه الطبيعي من ‎-٣٠‎ لـ ‎+٩٠‎.",
        },
        source: STATPEARLS,
      },
      {
        key: "qrs",
        kind: "choice",
        label: { en: "Is the QRS narrow or wide?", ar: "الـ QRS ضيق ولا عريض؟" },
        options: [
          { id: "narrow", en: "Narrow (under 0.12 s)", ar: "ضيق (أقل من ٠٫١٢ ثانية)" },
          { id: "wide", en: "Wide (0.12 s or more)", ar: "عريض (٠٫١٢ ثانية أو أكتر)" },
        ],
        answer: "narrow",
        expected: { en: "Narrow", ar: "ضيق" },
        accept: [],
        why: {
          en: "The QRS is about two small squares, well under the 0.12 seconds that makes a complex wide.",
          ar: "الـ QRS حوالي مربعين صغيرين، أقل بكتير من ٠٫١٢ ثانية اللي بتخلي المركب عريض.",
        },
        source: OPENRN,
      },
      {
        key: "pattern",
        kind: "text",
        label: { en: "Name the rhythm", ar: "سمّي الإيقاع" },
        expected: { en: "Atrial fibrillation", ar: "رجفان أذيني" },
        accept: ["atrial fibrillation", "fibrillation", "afib", "a-fib", "رجفان", "رجفان اذيني"],
        why: {
          en: "No P waves, an irregularly irregular rhythm and a narrow QRS is atrial fibrillation.",
          ar: "مفيش P، والإيقاع غير منتظم بشكل عشوائي، والـ QRS ضيق: ده رجفان أذيني.",
        },
        source: OPENRN,
      },
    ],
  },
  {
    id: "brady-43",
    image: "/skills/ecg/brady-43.jpg",
    title: { en: "A 57-year-old man, a slow strip", ar: "راجل ٥٧ سنة، شريط بطيء" },
    credit: {
      author: "Ewingdo",
      license: "CC BY-SA 4.0",
      licenseUrl: "https://creativecommons.org/licenses/by-sa/4.0/",
      sourceUrl: `${COMMONS}ECG_Sinus_Bradycardia_43_bpm.jpg`,
      file: "ECG Sinus Bradycardia 43 bpm.jpg",
    },
    sourceReading: {
      en: "The source records a 57-year-old man with sinus bradycardia: 43 beats a minute, QT/QTc 538/454 ms, with inferior Q waves present.",
      ar: "المصدر بيقول إن الرسم لراجل ٥٧ سنة عنده بطء إيقاع الجيب: ٤٣ ضربة في الدقيقة، و QT/QTc ٥٣٨/٤٥٤ مللي ثانية، وفيه موجات Q في العروق السفلية.",
    },
    items: [
      {
        key: "rate",
        kind: "number",
        label: { en: "The ventricular rate, in beats a minute", ar: "سرعة البطين، ضربة في الدقيقة" },
        expected: { en: "43 a minute", ar: "٤٣ في الدقيقة" },
        value: 43,
        tolerance: 5,
        accept: [],
        why: {
          en: "The R waves are far apart: well over five large squares between two of them, which puts the rate under 60. The source records 43.",
          ar: "موجات R بعيدة عن بعضها: أكتر من خمس مربعات كبيرة بينهم، والسرعة أقل من ٦٠. المصدر بيقول ٤٣.",
        },
        source: "Image source record",
      },
      {
        key: "regularity",
        kind: "choice",
        label: { en: "Is the rhythm regular?", ar: "الإيقاع منتظم؟" },
        options: [
          { id: "regular", en: "Regular", ar: "منتظم" },
          { id: "irregular", en: "Irregular", ar: "غير منتظم" },
        ],
        answer: "regular",
        expected: { en: "Regular", ar: "منتظم" },
        accept: [],
        why: {
          en: "Every R-R gap is the same length across the strip.",
          ar: "كل المسافات بين R و R بنفس الطول على طول الشريط.",
        },
        source: OPENRN,
      },
      {
        key: "pwaves",
        kind: "choice",
        label: { en: "What are the P waves doing?", ar: "موجات P عاملة إيه؟" },
        options: [
          { id: "present", en: "One before every QRS", ar: "واحدة قبل كل QRS" },
          { id: "absent", en: "No clear P waves", ar: "مفيش موجات P واضحة" },
          { id: "sawtooth", en: "Sawtooth waves", ar: "موجات بشكل المنشار" },
        ],
        answer: "present",
        expected: { en: "One P before every QRS", ar: "موجة P قبل كل QRS" },
        accept: [],
        why: {
          en: "A small P wave sits before each QRS, and each one is followed by a QRS. That is what makes this a sinus rhythm rather than a block or an escape rhythm.",
          ar: "فيه موجة P صغيرة قبل كل QRS، وكل واحدة وراها QRS. ده اللي بيخليه إيقاع جيب مش انسداد ولا إيقاع هارب.",
        },
        source: OPENRN,
      },
      {
        key: "qrs",
        kind: "choice",
        label: { en: "Is the QRS narrow or wide?", ar: "الـ QRS ضيق ولا عريض؟" },
        options: [
          { id: "narrow", en: "Narrow (under 0.12 s)", ar: "ضيق (أقل من ٠٫١٢ ثانية)" },
          { id: "wide", en: "Wide (0.12 s or more)", ar: "عريض (٠٫١٢ ثانية أو أكتر)" },
        ],
        answer: "narrow",
        expected: { en: "Narrow", ar: "ضيق" },
        accept: [],
        why: {
          en: "About two small squares, so the beat is conducted down the normal pathway.",
          ar: "حوالي مربعين صغيرين، يعني الضربة ماشية في المسار الطبيعي.",
        },
        source: OPENRN,
      },
      {
        key: "qt",
        kind: "choice",
        label: { en: "Is the QT normal or prolonged?", ar: "الـ QT طبيعي ولا طويل؟" },
        options: [
          { id: "normal", en: "Normal (0.36 to 0.44 s)", ar: "طبيعي (٠٫٣٦ لـ ٠٫٤٤ ثانية)" },
          { id: "prolonged", en: "Prolonged (over 0.44 s)", ar: "طويل (أكتر من ٠٫٤٤ ثانية)" },
          { id: "short", en: "Short (under 0.36 s)", ar: "قصير (أقل من ٠٫٣٦ ثانية)" },
        ],
        answer: "prolonged",
        expected: { en: "Prolonged: QT/QTc 538/454 ms", ar: "طويل: QT/QTc ٥٣٨/٤٥٤ مللي ثانية" },
        accept: [],
        why: {
          en: "The T wave ends far from the QRS. The source measures 538 ms, and even corrected for the slow rate it is 454 ms, above the 440 ms upper limit.",
          ar: "موجة T بتخلص بعيد عن الـ QRS. المصدر قايس ٥٣٨ مللي ثانية، وحتى بعد تصحيحها للسرعة البطيئة طلعت ٤٥٤، أعلى من الحد ٤٤٠.",
        },
        source: OPENRN,
      },
      {
        key: "pattern",
        kind: "text",
        label: { en: "Name the rhythm", ar: "سمّي الإيقاع" },
        expected: { en: "Sinus bradycardia", ar: "بطء إيقاع الجيب" },
        accept: ["sinus bradycardia", "sinus brady", "bradycardia", "بطء", "بطء الجيب"],
        why: {
          en: "A regular sinus rhythm with a P before every QRS, at a rate under 60, is sinus bradycardia.",
          ar: "إيقاع جيب منتظم بموجة P قبل كل QRS وسرعة أقل من ٦٠: ده بطء إيقاع الجيب.",
        },
        source: OPENRN,
      },
    ],
  },
  {
    id: "tachy-125",
    image: "/skills/ecg/tachy-125.jpg",
    title: { en: "A 29-year-old woman, a fast strip", ar: "بنت ٢٩ سنة، شريط سريع" },
    credit: {
      author: "Ewingdo",
      license: "CC BY-SA 4.0",
      licenseUrl: "https://creativecommons.org/licenses/by-sa/4.0/",
      sourceUrl: `${COMMONS}ECG_Sinus_Tachycardia_125_bpm.jpg`,
      file: "ECG Sinus Tachycardia 125 bpm.jpg",
    },
    sourceReading: {
      en: "The source records a 29-year-old woman with sinus tachycardia: 125 beats a minute, QT/QTc 316/456 ms.",
      ar: "المصدر بيقول إن الرسم لبنت ٢٩ سنة عندها سرعة إيقاع الجيب: ١٢٥ ضربة في الدقيقة، و QT/QTc ٣١٦/٤٥٦ مللي ثانية.",
    },
    items: [
      {
        key: "rate",
        kind: "number",
        label: { en: "The ventricular rate, in beats a minute", ar: "سرعة البطين، ضربة في الدقيقة" },
        expected: { en: "125 a minute", ar: "١٢٥ في الدقيقة" },
        value: 125,
        tolerance: 8,
        accept: [],
        why: {
          en: "About two and a half large squares between R waves, so 300 divided by 2.4. The source records 125.",
          ar: "حوالي مربعين ونص كبير بين موجتين R، يعني ٣٠٠ على ٢٫٤. المصدر بيقول ١٢٥.",
        },
        source: "Image source record",
      },
      {
        key: "regularity",
        kind: "choice",
        label: { en: "Is the rhythm regular?", ar: "الإيقاع منتظم؟" },
        options: [
          { id: "regular", en: "Regular", ar: "منتظم" },
          { id: "irregular", en: "Irregular", ar: "غير منتظم" },
        ],
        answer: "regular",
        expected: { en: "Regular", ar: "منتظم" },
        accept: [],
        why: {
          en: "The R-R gaps are equal across the whole strip.",
          ar: "المسافات بين R و R متساوية على طول الشريط.",
        },
        source: OPENRN,
      },
      {
        key: "pwaves",
        kind: "choice",
        label: { en: "What are the P waves doing?", ar: "موجات P عاملة إيه؟" },
        options: [
          { id: "present", en: "One before every QRS", ar: "واحدة قبل كل QRS" },
          { id: "absent", en: "No clear P waves", ar: "مفيش موجات P واضحة" },
          { id: "sawtooth", en: "Sawtooth waves", ar: "موجات بشكل المنشار" },
        ],
        answer: "present",
        expected: { en: "One P before every QRS", ar: "موجة P قبل كل QRS" },
        accept: [],
        why: {
          en: "A P wave is visible before each QRS, which is what separates sinus tachycardia from a supraventricular tachycardia where the P waves disappear into the fast rate.",
          ar: "فيه موجة P قبل كل QRS، وده اللي بيفرّق سرعة الجيب عن التسارع فوق البطيني اللي بتختفي فيه موجات P جوه السرعة.",
        },
        source: OPENRN,
      },
      {
        key: "qrs",
        kind: "choice",
        label: { en: "Is the QRS narrow or wide?", ar: "الـ QRS ضيق ولا عريض؟" },
        options: [
          { id: "narrow", en: "Narrow (under 0.12 s)", ar: "ضيق (أقل من ٠٫١٢ ثانية)" },
          { id: "wide", en: "Wide (0.12 s or more)", ar: "عريض (٠٫١٢ ثانية أو أكتر)" },
        ],
        answer: "narrow",
        expected: { en: "Narrow", ar: "ضيق" },
        accept: [],
        why: {
          en: "The complexes are narrow, so the rhythm is coming from above the ventricles.",
          ar: "المركبات ضيقة، يعني الإيقاع جاي من فوق البطينين.",
        },
        source: OPENRN,
      },
      {
        key: "pattern",
        kind: "text",
        label: { en: "Name the rhythm", ar: "سمّي الإيقاع" },
        expected: { en: "Sinus tachycardia", ar: "سرعة إيقاع الجيب" },
        accept: ["sinus tachycardia", "sinus tachy", "tachycardia", "تسارع", "سرعه الجيب"],
        why: {
          en: "A sinus rhythm, P before every QRS and regular, at a rate above 100, is sinus tachycardia.",
          ar: "إيقاع جيب، P قبل كل QRS ومنتظم، بسرعة أعلى من ١٠٠: دي سرعة إيقاع الجيب.",
        },
        source: OPENRN,
      },
    ],
  },
];

/** The teaching illustration: a normal 12-lead with the machine's own reading. */
export const ECG_REFERENCE_STRIP = {
  image: "/skills/ecg/normal-12-lead.jpg",
  credit: {
    author: "MoodyGroove",
    license: "Public domain",
    licenseUrl: "https://commons.wikimedia.org/wiki/Commons:Copyright_tags#Public_domain",
    sourceUrl: `${COMMONS}12_lead_ECG_of_a_26_year_old_male.jpg`,
    file: "12 lead ECG of a 26 year old male.jpg",
  } as StripCredit,
  printed: {
    en: "The machine printed its own reading on this one: 62 beats a minute, PR 0.138 s, QRS 0.112 s, QT/QTc 0.390/0.395 s, and axes of 27°, 86° and 49°. Read the strip yourself first, then compare.",
    ar: "الجهاز طبع قراءته على الرسم ده: ٦٢ ضربة في الدقيقة، PR ٠٫١٣٨ ثانية، QRS ٠٫١١٢ ثانية، QT/QTc ٠٫٣٩٠/٠٫٣٩٥ ثانية، والمحاور ٢٧ و ٨٦ و ٤٩ درجة. اقرا الرسم بنفسك الأول، وبعدين قارن.",
  },
};

/** What the page shows before the student answers: no answers, no reasons. */
export function publicStrip(strip: EcgStrip) {
  return {
    id: strip.id,
    image: strip.image,
    title: strip.title,
    credit: strip.credit,
    items: strip.items.map((item) => ({
      key: item.key,
      kind: item.kind,
      label: item.label,
      options: item.options ?? null,
    })),
  };
}

export type StripGrade = {
  score: number;
  verdict: "correct" | "partial" | "incorrect";
  feedback: string;
  marks: ItemMark[];
  sourceReading: Bilingual;
};

/** Mark one strip: the answer is the source's reading, so no model is involved. */
export function gradeStrip(strip: EcgStrip, answers: Record<string, string>, language: SkillLanguage): StripGrade {
  const marks = strip.items.map((item) => markItem(item, answers[item.key] ?? "", language));
  const { score, verdict, right, total } = scoreMarks(marks);
  return { score, verdict, feedback: verdictFeedback(score, right, total, language), marks, sourceReading: strip.sourceReading };
}

export function stripById(id: string): EcgStrip | null {
  return ECG_STRIPS.find((strip) => strip.id === id) ?? null;
}

/* ------------------------------------------------------------------ lesson */

export type LessonPart = { key: string; title: string; what: string; quote?: string };

export type EcgLesson = {
  parts: LessonPart[];
  notCovered: string[];
  model?: string;
};

type RawLesson = {
  parts?: { key?: string; what?: string; quote?: string }[];
  notCovered?: string[];
};

const LESSON_PROMPT_VERSION = "ecg-lesson-v1";

export function ecgLessonCacheVersion() {
  return LESSON_PROMPT_VERSION;
}

function stepTitle(key: string, language: SkillLanguage): string {
  const step = ECG_STEPS.find((entry) => entry.key === key);
  return step ? step.title[language] : key;
}

/** One lesson, built from one piece of the student's material. */
export async function generateEcgLesson(material: string, language: SkillLanguage) {
  const inArabic = language === "ar";
  const instruction = `Build one lesson that teaches a student to read an ECG strip, from the material below.

Return JSON only:
{
  "parts": [{"key": "rate|rhythm|axis|intervals|patterns", "what": "one or two sentences from this material on what to look at for this step and what it means", "quote": "the sentence from the material, copied word for word, that this rests on"}],
  "notCovered": ["one short line for each of the five steps this material does not cover"]
}

Rules, all mandatory:
- Every "quote" is copied from the material character for character. Never paraphrase inside a quote, never write a quote you cannot point to in the material.
- Only use what this material says. Never add a threshold, a normal value, a pattern name or a definition of your own, even one you know to be right: the page prints the standard values separately, and this part is only what the student's own material says.
- One part per step, at most five. A step the material does not cover is left out of "parts" and named in "notCovered".
- Write every sentence in ${inArabic ? "Arabic" : "English"}, keeping lead names and medical terms in Latin script exactly as the material writes them.
- Write for a student reading a strip for the first time: short sentences, no filler, no jokes, no emoji.`;

  const result = await callGemini({
    surface: "question-generation",
    json: true,
    maxOutputTokens: 2000,
    instruction,
    material,
  });
  const raw = parseJson<RawLesson>(result.text);
  return { raw, model: result.model };
}

/** The lesson as shown: quotes checked, unsupported steps dropped and named. */
export function readEcgLesson(raw: RawLesson | null, material: string, language: SkillLanguage): EcgLesson {
  // The gaps are named from the five steps this page teaches, not from the
  // model's own wording: a step is missing when no accepted part covers it, and
  // its name is printed in the student's language.
  const notCovered = new Set<string>();

  const parts: LessonPart[] = [];
  const seen = new Set<string>();
  const rejected = new Set<string>();
  for (const entry of raw?.parts ?? []) {
    const key = String(entry?.key ?? "").trim();
    if (!key || seen.has(key) || !ECG_STEPS.some((step) => step.key === key)) continue;
    const what = String(entry?.what ?? "").trim();
    const quote = String(entry?.quote ?? "").trim();
    if (!what) continue;
    if (!quote || !appearsIn(material, quote)) {
      // A quote that is not in the material cannot be shown: it would teach a
      // step with a sentence the student's own lecture does not contain.
      rejected.add(key);
      continue;
    }
    seen.add(key);
    parts.push({ key, title: stepTitle(key, language), what, quote });
  }
  for (const key of rejected) if (!seen.has(key)) notCovered.add(stepTitle(key, language));

  for (const step of ECG_STEPS) if (!seen.has(step.key)) notCovered.add(step.title[language]);

  const order = ECG_STEPS.map((step) => step.key);
  parts.sort((a, b) => order.indexOf(a.key) - order.indexOf(b.key));

  // A step that is on the page is not missing from the material, so its own
  // title is dropped from the gap list.
  const accepted = parts.map((part) => part.title);
  for (const entry of [...notCovered]) {
    if (accepted.some((title) => title && entry.includes(title) && entry.length <= title.length + 8)) notCovered.delete(entry);
  }

  return { parts, notCovered: [...notCovered] };
}
