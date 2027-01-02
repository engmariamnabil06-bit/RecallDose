/**
 * Reading a lab report: the third skill in «نمّي مهاراتك».
 *
 * The same two rules as the other two skills, applied to numbers:
 *
 *  - Every reference range on the page comes from one named, openly licensed
 *    table (Open RN, Health Alterations, Appendix A, CC BY 4.0), and every
 *    sentence about what a high or a low value suggests comes from a named
 *    chapter of that same book. A test whose meaning this file cannot point to
 *    is either left out or shown with only what it measures.
 *  - What the student's own lecture says comes from their material and nowhere
 *    else, and a topic it does not cover is named instead of being filled in.
 *
 * The exercise is a realistic report whose values are read against the ranges
 * printed on it, which is the rule a report teaches: the range on the paper is
 * the one that decides, because every laboratory sets its own. Marking is a
 * comparison with that printed range, so it needs no model and cannot drift.
 */
import { callGemini } from "./study-ai.js";
import {
  appearsIn, markItem, parseJson, scoreMarks, verdictFeedback,
  type ExerciseItem, type ItemMark, type SkillLanguage,
} from "./skill-shared.js";

export type { SkillLanguage } from "./skill-shared.js";

export const LAB_SOURCES = {
  ranges: {
    label: "Open RN — Health Alterations, Appendix A «Normal Reference Ranges» (WisTech Open, CC BY 4.0)",
    short: "Open RN, Health Alterations, Appendix A",
    url: "https://www.ncbi.nlm.nih.gov/books/NBK613071/",
  },
  haematology: { short: "Open RN, Health Alterations, ch. 3 «Hematological Alterations»", url: "https://wtcs.pressbooks.pub/healthalts/chapter/3-3-general-hematological-system-assessment/" },
  kidney: { short: "Open RN, Health Alterations, ch. 8.6 «Chronic Kidney Disease»", url: "https://wtcs.pressbooks.pub/healthalts/chapter/8-6-chronic-kidney-disease/" },
  diabetes: { short: "Open RN, Health Alterations, ch. 7.5 «Diabetes Mellitus»", url: "https://wtcs.pressbooks.pub/healthalts/chapter/7-5-diabetes-mellitus/" },
  thyroid: { short: "Open RN, Health Alterations, ch. 7.6 «Thyroid Disorders»", url: "https://wtcs.pressbooks.pub/healthalts/chapter/7-6-thyroid-disorders/" },
  liver: { short: "Open RN, Health Alterations, ch. 11.15 «Hepatitis»", url: "https://wtcs.pressbooks.pub/healthalts/chapter/11-15-hepatitis/" },
} as const;

export type Bilingual = { en: string; ar: string };

export type LabTest = {
  key: string;
  name: Bilingual;
  unit: string;
  range: Bilingual;
  measures: Bilingual;
  high?: Bilingual;
  low?: Bilingual;
  source: string;
};

/**
 * The common tests, with the range this page reads them against.
 *
 * Where the table gives a separate range for men and women, both are printed,
 * because a haemoglobin of 12.5 is normal in a woman and low in a man.
 */
export const LAB_TESTS: LabTest[] = [
  {
    key: "hb",
    name: { en: "Haemoglobin (Hb)", ar: "الهيموجلوبين (Hb)" },
    unit: "g/dL",
    range: { en: "13 – 17 (men), 12 – 15 (women)", ar: "١٣ – ١٧ (رجال)، ١٢ – ١٥ (نساء)" },
    measures: { en: "The protein in red cells that carries oxygen.", ar: "البروتين اللي في كرات الدم الحمراء واللي بيشيل الأكسجين." },
    low: { en: "Anaemia: fewer red cells, or less haemoglobin in them, than normal.", ar: "أنيميا: كرات دم حمراء أقل، أو هيموجلوبين أقل فيها، من الطبيعي." },
    source: LAB_SOURCES.haematology.short,
  },
  {
    key: "hct",
    name: { en: "Haematocrit (Hct)", ar: "الهيماتوكريت (Hct)" },
    unit: "%",
    range: { en: "40 – 52 (men), 36 – 47 (women)", ar: "٤٠ – ٥٢ (رجال)، ٣٦ – ٤٧ (نساء)" },
    measures: { en: "The share of the blood volume that is red cells.", ar: "نسبة كرات الدم الحمراء من حجم الدم." },
    low: { en: "Falls with anaemia, the same way the haemoglobin does.", ar: "بيقل مع الأنيميا، زي الهيموجلوبين بالظبط." },
    source: LAB_SOURCES.haematology.short,
  },
  {
    key: "mcv",
    name: { en: "Mean corpuscular volume (MCV)", ar: "متوسط حجم الكرية (MCV)" },
    unit: "fL",
    range: { en: "80 – 100", ar: "٨٠ – ١٠٠" },
    measures: { en: "The average size of the red cells.", ar: "متوسط حجم كرات الدم الحمراء." },
    high: { en: "The red cells are large: a macrocytic picture.", ar: "الكرات كبيرة: صورة ماكروسيتية." },
    low: { en: "The red cells are small: a microcytic picture.", ar: "الكرات صغيرة: صورة ميكروسيتية." },
    source: LAB_SOURCES.haematology.short,
  },
  {
    key: "wbc",
    name: { en: "White cell count (WBC)", ar: "كرات الدم البيضاء (WBC)" },
    unit: "cells/mm³",
    range: { en: "4,000 – 10,000", ar: "٤٠٠٠ – ١٠٠٠٠" },
    measures: { en: "The white cells, which defend the body against infection.", ar: "كرات الدم البيضاء، اللي بتدافع عن الجسم ضد العدوى." },
    low: { en: "Fewer white cells, and with them a higher risk of infection.", ar: "كرات بيضاء أقل، ومعاها خطر عدوى أعلى." },
    source: LAB_SOURCES.haematology.short,
  },
  {
    key: "plt",
    name: { en: "Platelets", ar: "الصفائح الدموية" },
    unit: "/mm³",
    range: { en: "150,000 – 400,000", ar: "١٥٠٠٠٠ – ٤٠٠٠٠٠" },
    measures: { en: "The cell fragments that start a clot when a vessel is cut.", ar: "أجزاء الخلايا اللي بتبدأ التجلط لما وعاء دموي يتقطع." },
    source: LAB_SOURCES.ranges.short,
  },
  {
    key: "ferritin",
    name: { en: "Ferritin", ar: "الفيريتين" },
    unit: "ng/mL",
    range: { en: "12 – 300 (men), 12 – 150 (women)", ar: "١٢ – ٣٠٠ (رجال)، ١٢ – ١٥٠ (نساء)" },
    measures: { en: "How much iron the body has in store.", ar: "قد إيه حديد مخزّن في الجسم." },
    low: { en: "Iron-deficiency anaemia.", ar: "أنيميا نقص الحديد." },
    high: { en: "The body is storing too much iron, as in polycythaemia.", ar: "الجسم بيخزّن حديد أكتر من اللازم، زي في كثرة الحمر." },
    source: LAB_SOURCES.haematology.short,
  },
  {
    key: "creatinine",
    name: { en: "Creatinine", ar: "الكرياتينين" },
    unit: "mg/dL",
    range: { en: "0.8 – 1.3", ar: "٠٫٨ – ١٫٣" },
    measures: { en: "A waste product the kidneys clear out of the blood.", ar: "مادة عادمة الكلى بتطلعها من الدم." },
    high: { en: "Reduced kidney function: less is being cleared.", ar: "قصور في وظايف الكلى: اللي بيتطلع أقل." },
    source: LAB_SOURCES.kidney.short,
  },
  {
    key: "bun",
    name: { en: "Blood urea nitrogen (BUN)", ar: "يوريا الدم (BUN)" },
    unit: "mg/dL",
    range: { en: "8 – 21", ar: "٨ – ٢١" },
    measures: { en: "The nitrogen left from breaking down protein, cleared by the kidneys.", ar: "النيتروجين الناتج عن تكسير البروتين، والكلى بتطلعها." },
    high: { en: "Reduced kidney function, alongside a rising creatinine.", ar: "قصور في وظايف الكلى، ومعاه كرياتينين طالع." },
    source: LAB_SOURCES.kidney.short,
  },
  {
    key: "potassium",
    name: { en: "Potassium (K)", ar: "البوتاسيوم (K)" },
    unit: "mmol/L",
    range: { en: "3.5 – 5", ar: "٣٫٥ – ٥" },
    measures: { en: "The main electrolyte inside cells; it sets the rhythm the heart beats at.", ar: "أهم إلكتروليت جوه الخلايا؛ هو اللي بيحدد إيقاع ضربات القلب." },
    high: { en: "Can cause life-threatening heart rhythms, and is typical in kidney disease.", ar: "ممكن يعمل اضطرابات خطيرة في ضربات القلب، وشائع في أمراض الكلى." },
    source: LAB_SOURCES.kidney.short,
  },
  {
    key: "sodium",
    name: { en: "Sodium (Na)", ar: "الصوديوم (Na)" },
    unit: "mmol/L",
    range: { en: "135 – 145", ar: "١٣٥ – ١٤٥" },
    measures: { en: "The main electrolyte outside cells; it holds the body's water balance.", ar: "أهم إلكتروليت بره الخلايا؛ بيمسك توازن المية في الجسم." },
    source: LAB_SOURCES.ranges.short,
  },
  {
    key: "glucose",
    name: { en: "Glucose", ar: "سكر الدم (Glucose)" },
    unit: "mg/dL",
    range: { en: "65 – 110", ar: "٦٥ – ١١٠" },
    measures: { en: "The sugar in the blood that the body runs on.", ar: "السكر اللي في الدم واللي الجسم بيشتغل عليه." },
    high: { en: "Diabetes is diagnosed from a fasting glucose, an A1C, or a glucose tolerance test.", ar: "السكري بيتشخص من سكر صايم، أو A1C، أو اختبار تحمل الجلوكوز." },
    source: LAB_SOURCES.diabetes.short,
  },
  {
    key: "hba1c",
    name: { en: "Haemoglobin A1C", ar: "الهيموجلوبين السكري (A1C)" },
    unit: "%",
    range: { en: "3.9 – 6.2", ar: "٣٫٩ – ٦٫٢" },
    measures: { en: "The average blood glucose over the past two to three months.", ar: "متوسط سكر الدم على مدى شهرين لثلاثة فاتوا." },
    high: { en: "5.7 to 6.4 is prediabetes, and 6.5 or more is diabetes.", ar: "من ٥٫٧ لـ ٦٫٤ = ما قبل السكري، و٦٫٥ أو أكتر = سكري." },
    source: LAB_SOURCES.diabetes.short,
  },
  {
    key: "tsh",
    name: { en: "Thyroid-stimulating hormone (TSH)", ar: "هرمون تحفيز الغدة الدرقية (TSH)" },
    unit: "mIU/L",
    range: { en: "0.5 – 5", ar: "٠٫٥ – ٥" },
    measures: { en: "The pituitary's signal to the thyroid: it rises when the thyroid is underactive.", ar: "إشارة الغدة النخامية للدرقية: بتعلى لما الدرقية تكون خاملة." },
    high: { en: "Hypothyroidism: the pituitary is pushing an underactive thyroid.", ar: "قصور الغدة الدرقية: النخامية بتحفّز غدة خاملة." },
    low: { en: "Hyperthyroidism: the pituitary has stopped pushing, because the thyroid is overactive.", ar: "فرط نشاط الغدة: النخامية بطّلت تحفّز، لأن الدرقية شغالة زيادة." },
    source: LAB_SOURCES.thyroid.short,
  },
  {
    key: "alt",
    name: { en: "Alanine aminotransferase (ALT)", ar: "إنزيم الكبد (ALT)" },
    unit: "U/L",
    range: { en: "5 – 30", ar: "٥ – ٣٠" },
    measures: { en: "An enzyme inside liver cells; it reaches the blood when they are injured.", ar: "إنزيم جوه خلايا الكبد؛ بيوصل للدم لما الخلايا تتأذى." },
    high: { en: "Liver cells are being injured: the liver enzymes are among the values altered in hepatitis.", ar: "خلايا الكبد بتتأذى: إنزيمات الكبد من القيم اللي بتتغير في الالتهاب الكبدي." },
    source: LAB_SOURCES.liver.short,
  },
  {
    key: "ast",
    name: { en: "Aspartate aminotransferase (AST)", ar: "إنزيم الكبد (AST)" },
    unit: "U/L",
    range: { en: "5 – 30", ar: "٥ – ٣٠" },
    measures: { en: "An enzyme in liver and muscle cells, released when they are injured.", ar: "إنزيم في خلايا الكبد والعضلات، بيطلع لما الخلايا تتأذى." },
    high: { en: "Liver or muscle injury: read it next to the ALT.", ar: "إصابة في الكبد أو العضلات: اقراه جنب الـ ALT." },
    source: LAB_SOURCES.liver.short,
  },
  {
    key: "bilirubin",
    name: { en: "Total bilirubin", ar: "البيليروبين الكلي" },
    unit: "µmol/L",
    range: { en: "2 – 20", ar: "٢ – ٢٠" },
    measures: { en: "The yellow breakdown product of old red cells, cleared by the liver.", ar: "الناتج الأصفر من تكسير كرات الدم القديمة، والكبد بتطلعها." },
    high: { en: "It rises when the liver is not clearing it: bilirubin is one of the values altered in hepatitis.", ar: "بيعلى لما الكبد ما تقدرش تطلعها: البيليروبين من القيم اللي بتتغير في الالتهاب الكبدي." },
    source: LAB_SOURCES.liver.short,
  },
  {
    key: "albumin",
    name: { en: "Albumin", ar: "الألبيومين" },
    unit: "g/L",
    range: { en: "35 – 50", ar: "٣٥ – ٥٠" },
    measures: { en: "The main protein the liver makes and puts into the blood.", ar: "أهم بروتين الكبد بتعمله وبتنزّله الدم." },
    low: { en: "A liver that is making less, and one of the values monitored in hepatitis.", ar: "كبد بتصنّع أقل، ومن القيم اللي بتتابع في الالتهاب الكبدي." },
    source: LAB_SOURCES.liver.short,
  },
];

export type ReportPart = { key: string; title: Bilingual; what: Bilingual };

/** What a report is made of, before any number is read. */
export const REPORT_PARTS: ReportPart[] = [
  {
    key: "who",
    title: { en: "Who the report belongs to", ar: "التحليل لمين" },
    what: { en: "Name, age, sex and the date. Age and sex are not decoration: several ranges differ between men and women, and a value that is normal at one age is not at another.", ar: "الاسم والسن والنوع والتاريخ. السن والنوع مش ديكور: كذا مدى بيختلف بين الرجال والنساء، وقيمة طبيعية في سن مش طبيعية في سن تانية." },
  },
  {
    key: "test",
    title: { en: "The test and the result", ar: "التحليل والنتيجة" },
    what: { en: "The name of the test and the number that came back. Read the number with its unit, never on its own.", ar: "اسم التحليل والرقم اللي طلع. اقرا الرقم مع وحدته، مش لوحده أبدًا." },
  },
  {
    key: "unit",
    title: { en: "The unit", ar: "الوحدة" },
    what: { en: "mg/dL and mmol/L are different scales for the same substance, and a number means nothing without the unit printed next to it.", ar: "mg/dL و mmol/L مقاييس مختلفة لنفس المادة، والرقم ملوش معنى من غير الوحدة اللي جنبه." },
  },
  {
    key: "range",
    title: { en: "The reference range", ar: "المدى المرجعي" },
    what: { en: "The interval the laboratory calls normal, printed on the same line. Every laboratory sets its own, from its own machines and population, so the range on the paper is the one that decides.", ar: "المدى اللي المعمل بيقول عليه طبيعي، ومطبوع على نفس السطر. كل معمل بيحدد مداه من أجهزته وسكانه، فالمدى اللي على الورقة هو اللي بيحكم." },
  },
  {
    key: "flag",
    title: { en: "The flag", ar: "العلامة" },
    what: { en: "An H or an L, or an arrow, next to a value that fell outside the printed range. It is a shortcut, not a diagnosis: the value is abnormal, what it means is a separate question.", ar: "حرف H أو L، أو سهم، جنب القيمة اللي طلعت بره المدى المطبوع. دي اختصار مش تشخيص: القيمة غير طبيعية، لكن معناها سؤال تاني." },
  },
  {
    key: "trend",
    title: { en: "The previous report", ar: "التحليل اللي قبله" },
    what: { en: "One number is a point; two are a direction. A creatinine that has climbed over three months says something a single value cannot.", ar: "رقم واحد نقطة؛ ورقمين اتجاه. كرياتينين طالع على مدى تلات شهور بيقول حاجة الرقم الواحد ما يقدرش يقولها." },
  },
];

export type ReportRow = { key: string; result: string; unit: string; range: string; flag: "low" | "high" | "normal" };

export type LabReport = {
  id: string;
  title: Bilingual;
  patient: Bilingual;
  rows: ReportRow[];
  items: ExerciseItem[];
  sourceReading: Bilingual;
};

const R = (key: string, result: string, unit: string, range: string, flag: "low" | "high" | "normal"): ReportRow => ({ key, result, unit, range, flag });

/**
 * The reports the exercise is marked on.
 *
 * Every value is read against the range printed on the same line, and every
 * range here is the one in the Open RN table this page cites. The patient is a
 * teaching case, not a real person.
 */
export const LAB_REPORTS: LabReport[] = [
  {
    id: "iron",
    title: { en: "Tired for two months", ar: "تعبانة من شهرين" },
    patient: {
      en: "Female, 32 years. Full blood count and iron studies. Presenting with fatigue and breathlessness on stairs.",
      ar: "أنثى، ٣٢ سنة. صورة دم كاملة وتحاليل حديد. جاية بتعب ونهجان مع طلوع السلم.",
    },
    rows: [
      R("hb", "9.2", "g/dL", "12 – 15", "low"),
      R("hct", "30.5", "%", "36 – 47", "low"),
      R("mcv", "72", "fL", "80 – 100", "low"),
      R("wbc", "7,400", "cells/mm³", "4,000 – 10,000", "normal"),
      R("plt", "310,000", "/mm³", "150,000 – 400,000", "normal"),
      R("ferritin", "6", "ng/mL", "12 – 150", "low"),
      R("creatinine", "0.8", "mg/dL", "0.8 – 1.3", "normal"),
      R("glucose", "88", "mg/dL", "65 – 110", "normal"),
      R("tsh", "2.2", "mIU/L", "0.5 – 5", "normal"),
    ],
    sourceReading: {
      en: "A low haemoglobin with small red cells and a ferritin of 6: iron-deficiency anaemia. The white cells, platelets, creatinine and glucose are all inside their ranges, so the picture is a blood one, not a marrow or kidney one.",
      ar: "هيموجلوبين واطي مع كرات صغيرة وفيريتين ٦: أنيميا نقص حديد. الكرات البيضاء والصفائح والكرياتينين والسكر كلهم جوه مداهم، فالصورة في الدم مش في النخاع ولا في الكلى.",
    },
    items: [
      {
        key: "abnormal",
        kind: "multi",
        label: { en: "Tick every result that is outside the range printed on the report", ar: "علّم على كل نتيجة بره المدى المطبوع على التحليل" },
        options: [],
        answer: "hb,hct,mcv,ferritin",
        expected: { en: "Haemoglobin, haematocrit, MCV and ferritin", ar: "الهيموجلوبين والهيماتوكريت والـ MCV والفيريتين" },
        accept: [],
        why: {
          en: "Four values sit outside their printed ranges; the other five are inside. Ticking a normal value counts as missing the question, because a report is read for what is out of range and what is not.",
          ar: "أربع قيم بره مداها المطبوع، والخمسة التانيين جوه. إنك تعلّم على قيمة طبيعية بيتحسب غلط، لأن التحليل بيتقرا باللي بره المدى واللي جواه.",
        },
        source: LAB_SOURCES.ranges.short,
      },
      {
        key: "mcv",
        kind: "choice",
        label: { en: "What does the MCV of 72 tell you?", ar: "الـ MCV ٧٢ بيقولك إيه؟" },
        options: [
          { id: "small", en: "The red cells are small (microcytic)", ar: "الكرات صغيرة (ميكروسيتية)" },
          { id: "large", en: "The red cells are large (macrocytic)", ar: "الكرات كبيرة (ماكروسيتية)" },
          { id: "size", en: "Nothing about size", ar: "مفيش حاجة عن الحجم" },
        ],
        answer: "small",
        expected: { en: "Small red cells", ar: "كرات دم صغيرة" },
        accept: [],
        why: { en: "A decreased MCV means the red cells are small, which is what microcytic describes.", ar: "الـ MCV الواطي معناه إن الكرات صغيرة، وده اللي بيسمّوه ميكروسيتي." },
        source: LAB_SOURCES.haematology.short,
      },
      {
        key: "ferritin",
        kind: "choice",
        label: { en: "What does the ferritin of 6 tell you?", ar: "الفيريتين ٦ بيقولك إيه؟" },
        options: [
          { id: "stores", en: "The body's iron stores are low", ar: "مخزون الحديد في الجسم واطي" },
          { id: "overload", en: "The body is storing too much iron", ar: "الجسم بيخزّن حديد زيادة" },
          { id: "none", en: "Ferritin says nothing about iron", ar: "الفيريتين ملوش علاقة بالحديد" },
        ],
        answer: "stores",
        expected: { en: "Low iron stores: iron-deficiency anaemia", ar: "مخزون حديد واطي: أنيميا نقص الحديد" },
        accept: [],
        why: { en: "A low serum ferritin indicates iron-deficiency anaemia; a high one indicates the opposite, a body storing too much iron.", ar: "الفيريتين الواطي بيدل على أنيميا نقص الحديد؛ والعالي بيدل على العكس، جسم بيخزّن حديد زيادة." },
        source: LAB_SOURCES.haematology.short,
      },
      {
        key: "pattern",
        kind: "text",
        label: { en: "What is the pattern, in one line?", ar: "النمط إيه، في سطر واحد؟" },
        expected: { en: "Iron-deficiency anaemia, with small red cells", ar: "أنيميا نقص الحديد، بكرات دم صغيرة" },
        accept: ["iron deficiency", "iron-deficiency", "iron deficiency anaemia", "microcytic anaemia", "microcytic anemia", "نقص الحديد", "انيميا نقص الحديد", "ميكروسيتي"],
        why: {
          en: "Low haemoglobin, small cells and low iron stores are the three findings that make iron-deficiency anaemia, and the iron studies are how it is identified.",
          ar: "هيموجلوبين واطي وكرات صغيرة ومخزون حديد واطي: التلاتة دول بيعملوا أنيميا نقص الحديد، وتحاليل الحديد هي اللي بتشخصها.",
        },
        source: LAB_SOURCES.haematology.short,
      },
      {
        key: "next",
        kind: "choice",
        label: { en: "Which result is the one that explains the small cells?", ar: "أنهي نتيجة هي اللي بتفسّر صغر الكرات؟" },
        options: [
          { id: "ferritin", en: "The ferritin", ar: "الفيريتين" },
          { id: "wbc", en: "The white cell count", ar: "كرات الدم البيضاء" },
          { id: "plt", en: "The platelets", ar: "الصفائح" },
        ],
        answer: "ferritin",
        expected: { en: "The ferritin", ar: "الفيريتين" },
        accept: [],
        why: { en: "The white cells and platelets are normal; it is the iron that is missing, and the ferritin is what shows it.", ar: "الكرات البيضاء والصفائح طبيعية؛ الناقص هو الحديد، والفيريتين هو اللي بيبينه." },
        source: LAB_SOURCES.haematology.short,
      },
    ],
  },
  {
    id: "kidney",
    title: { en: "A known kidney patient, seen in clinic", ar: "مريض كلى معروف، في العيادة" },
    patient: {
      en: "Male, 58 years. Renal profile and electrolytes. Known chronic kidney disease, attending for follow-up.",
      ar: "ذكر، ٥٨ سنة. وظايف كلى وإلكتروليتات. عنده مرض كلى مزمن معروف، جاي للمتابعة.",
    },
    rows: [
      R("creatinine", "3.4", "mg/dL", "0.8 – 1.3", "high"),
      R("bun", "64", "mg/dL", "8 – 21", "high"),
      R("potassium", "5.9", "mmol/L", "3.5 – 5", "high"),
      R("sodium", "134", "mmol/L", "135 – 145", "low"),
      R("hb", "9.6", "g/dL", "13 – 17", "low"),
      R("hba1c", "5.4", "%", "3.9 – 6.2", "normal"),
      R("glucose", "102", "mg/dL", "65 – 110", "normal"),
      R("alt", "22", "U/L", "5 – 30", "normal"),
    ],
    sourceReading: {
      en: "A creatinine of 3.4 with a BUN of 64 and a potassium of 5.9 in a man with known kidney disease: reduced kidney function with a potassium that can upset the heart's rhythm. The low haemoglobin goes with the kidney disease.",
      ar: "كرياتينين ٣٫٤ مع يوريا ٦٤ وبوتاسيوم ٥٫٩ في راجل عنده مرض كلى معروف: قصور في وظايف الكلى مع بوتاسيوم ممكن يلخبط ضربات القلب. الهيموجلوبين الواطي بيمشي مع مرض الكلى.",
    },
    items: [
      {
        key: "abnormal",
        kind: "multi",
        label: { en: "Tick every result that is outside the range printed on the report", ar: "علّم على كل نتيجة بره المدى المطبوع على التحليل" },
        options: [],
        answer: "creatinine,bun,potassium,sodium,hb",
        expected: { en: "Creatinine, BUN, potassium, sodium and haemoglobin", ar: "الكرياتينين واليوريا والبوتاسيوم والصوديوم والهيموجلوبين" },
        accept: [],
        why: {
          en: "Five are outside: creatinine and BUN high, potassium high, sodium a little below 135, and haemoglobin below the male range. The A1C, glucose and ALT are inside.",
          ar: "خمسة بره المدى: كرياتينين ويوريا عاليين، بوتاسيوم عالي، صوديوم أقل شوية من ١٣٥، وهيموجلوبين تحت مدى الرجال. أما A1C والسكر والـ ALT فجوه.",
        },
        source: LAB_SOURCES.ranges.short,
      },
      {
        key: "kidney",
        kind: "choice",
        label: { en: "The creatinine and the BUN are both high. What does that mean together?", ar: "الكرياتينين واليوريا الاتنين عاليين. معناها إيه مع بعض؟" },
        options: [
          { id: "reduced", en: "Reduced kidney function", ar: "قصور في وظايف الكلى" },
          { id: "liver", en: "Liver injury", ar: "إصابة في الكبد" },
          { id: "anaemia", en: "Anaemia", ar: "أنيميا" },
        ],
        answer: "reduced",
        expected: { en: "Reduced kidney function", ar: "قصور في وظايف الكلى" },
        accept: [],
        why: { en: "In chronic kidney disease the creatinine and the BUN are typically increased and the filtration rate falls.", ar: "في مرض الكلى المزمن الكرياتينين واليوريا بيعلوا عادةً ومعدل الفلترة بيقل." },
        source: LAB_SOURCES.kidney.short,
      },
      {
        key: "potassium",
        kind: "choice",
        label: { en: "Why does the potassium of 5.9 matter most?", ar: "ليه البوتاسيوم ٥٫٩ هو الأهم؟" },
        options: [
          { id: "heart", en: "It can cause life-threatening heart rhythms", ar: "ممكن يعمل اضطرابات خطيرة في ضربات القلب" },
          { id: "taste", en: "It changes how food tastes", ar: "بيغيّر طعم الأكل" },
          { id: "none", en: "It does not matter at this level", ar: "مش مهم عند المستوى ده" },
        ],
        answer: "heart",
        expected: { en: "It can cause life-threatening heart rhythms", ar: "ممكن يعمل اضطرابات خطيرة في ضربات القلب" },
        accept: [],
        why: { en: "An elevated potassium can cause life-threatening cardiac arrhythmias, which is why it is the value to act on first here.", ar: "البوتاسيوم العالي ممكن يعمل اضطرابات خطيرة في ضربات القلب، وعشان كده هو القيمة اللي لازم تتحرك عليها الأول." },
        source: LAB_SOURCES.diabetes.short,
      },
      {
        key: "pattern",
        kind: "text",
        label: { en: "What is the pattern, in one line?", ar: "النمط إيه، في سطر واحد؟" },
        expected: { en: "Reduced kidney function with a high potassium", ar: "قصور في وظايف الكلى مع بوتاسيوم عالي" },
        accept: ["kidney", "renal", "ckd", "hyperkalaemia", "hyperkalemia", "كلى", "كلوي", "بوتاسيوم عالي", "فرط بوتاسيوم"],
        why: {
          en: "Raised creatinine and BUN with a raised potassium is a kidney picture; naming the potassium is what makes it actionable.", ar: "كرياتينين ويوريا عاليين مع بوتاسيوم عالي = صورة كلوية؛ وتسمية البوتاسيوم هي اللي بتخليها قابلة للتصرف." },
        source: LAB_SOURCES.kidney.short,
      },
    ],
  },
  {
    id: "diabetes",
    title: { en: "Thirst and weight loss", ar: "عطش ونزول وزن" },
    patient: {
      en: "Female, 45 years. Fasting glucose, HbA1c and a basic panel. Presenting with thirst, passing urine often, and weight loss.",
      ar: "أنثى، ٤٥ سنة. سكر صايم و A1C وبانل أساسي. جاية بعطش وتبول متكرر ونزول وزن.",
    },
    rows: [
      R("glucose", "246", "mg/dL", "65 – 110", "high"),
      R("hba1c", "8.9", "%", "3.9 – 6.2", "high"),
      R("sodium", "138", "mmol/L", "135 – 145", "normal"),
      R("potassium", "4.2", "mmol/L", "3.5 – 5", "normal"),
      R("creatinine", "0.9", "mg/dL", "0.8 – 1.3", "normal"),
      R("hb", "13.2", "g/dL", "12 – 15", "normal"),
      R("tsh", "1.8", "mIU/L", "0.5 – 5", "normal"),
      R("alt", "28", "U/L", "5 – 30", "normal"),
    ],
    sourceReading: {
      en: "A fasting glucose of 246 with an A1C of 8.9 in a woman with thirst and weight loss: diabetes. The sodium, potassium, creatinine, haemoglobin, TSH and ALT are all inside their ranges, so nothing else on this report needs acting on first.",
      ar: "سكر صايم ٢٤٦ مع A1C ٨٫٩ في ست عندها عطش ونزول وزن: سكري. الصوديوم والبوتاسيوم والكرياتينين والهيموجلوبين والـ TSH والـ ALT كلهم جوه مداهم، فمفيش حاجة تانية في التحليل ده محتاجة تصرف أول.",
    },
    items: [
      {
        key: "abnormal",
        kind: "multi",
        label: { en: "Tick every result that is outside the range printed on the report", ar: "علّم على كل نتيجة بره المدى المطبوع على التحليل" },
        options: [],
        answer: "glucose,hba1c",
        expected: { en: "Glucose and HbA1c", ar: "السكر والـ A1C" },
        accept: [],
        why: {
          en: "Only two values are outside their ranges. Everything else on this report is normal, which is the point: a diagnosis can rest on two numbers.",
          ar: "قيمتين بس بره مداهم. الباقي في التحليل ده طبيعي، ودي الفكرة: تشخيص ممكن يقوم على رقمين.",
        },
        source: LAB_SOURCES.ranges.short,
      },
      {
        key: "a1c",
        kind: "choice",
        label: { en: "What does the HbA1c measure?", ar: "الـ A1C بيقيس إيه؟" },
        options: [
          { id: "average", en: "The average glucose over the past two to three months", ar: "متوسط السكر على مدى شهرين لثلاثة" },
          { id: "today", en: "The glucose at the moment of the sample", ar: "السكر لحظة سحب العينة" },
          { id: "insulin", en: "How much insulin the body makes", ar: "قد إيه الجسم بيفرز إنسولين" },
        ],
        answer: "average",
        expected: { en: "The average glucose over the past two to three months", ar: "متوسط السكر على مدى شهرين لثلاثة" },
        accept: [],
        why: { en: "HbA1c assesses the average blood glucose over the preceding two to three months.", ar: "الـ A1C بيقيّم متوسط سكر الدم على مدى شهرين لثلاثة فاتوا." },
        source: LAB_SOURCES.diabetes.short,
      },
      {
        key: "pattern",
        kind: "text",
        label: { en: "What is the pattern, in one line?", ar: "النمط إيه، في سطر واحد؟" },
        expected: { en: "Diabetes mellitus", ar: "داء السكري" },
        accept: ["diabetes", "diabetic", "dm", "سكري", "سكر"],
        why: { en: "A fasting glucose and an A1C well above their ranges, with thirst and weight loss, is diabetes.", ar: "سكر صايم و A1C أعلى بكتير من مداهم، مع عطش ونزول وزن: ده سكري." },
        source: LAB_SOURCES.diabetes.short,
      },
      {
        key: "confirm",
        kind: "choice",
        label: { en: "Which result is the one that confirms it rather than suggesting it?", ar: "أنهي نتيجة هي اللي بتأكد مش بتلمّح؟" },
        options: [
          { id: "hba1c", en: "The HbA1c", ar: "الـ A1C" },
          { id: "glucose", en: "The glucose", ar: "السكر" },
          { id: "tsh", en: "The TSH", ar: "الـ TSH" },
        ],
        answer: "hba1c",
        expected: { en: "The HbA1c: 8.9% is well above the 6.5% that diagnoses diabetes", ar: "الـ A1C: ٨٫٩٪ أعلى بكتير من ٦٫٥٪ اللي بتشخص السكري" },
        accept: [],
        why: { en: "An A1C of 6.5% or more is in the diabetes range, and it does not move with a single day's food the way a glucose can.", ar: "A1C ٦٫٥٪ أو أكتر في مدى السكري، وهو مش بيتحرك مع أكل يوم واحد زي السكر." },
        source: LAB_SOURCES.diabetes.short,
      },
    ],
  },
];

export function reportById(id: string): LabReport | null {
  return LAB_REPORTS.find((report) => report.id === id) ?? null;
}

/** The report as the page shows it before marking: no flags, no answers. */
export function publicReport(report: LabReport) {
  return {
    id: report.id,
    title: report.title,
    patient: report.patient,
    rows: report.rows.map((row) => ({
      key: row.key,
      name: LAB_TESTS.find((test) => test.key === row.key)?.name ?? { en: row.key, ar: row.key },
      result: row.result,
      unit: row.unit,
      range: row.range,
    })),
    items: report.items.map((item) => ({
      key: item.key,
      kind: item.kind,
      label: item.label,
      options: item.kind === "multi"
        ? report.rows.map((row) => ({
            id: row.key,
            en: LAB_TESTS.find((test) => test.key === row.key)?.name.en ?? row.key,
            ar: LAB_TESTS.find((test) => test.key === row.key)?.name.ar ?? row.key,
          }))
        : item.options ?? null,
    })),
  };
}

export type ReportGrade = {
  score: number;
  verdict: "correct" | "partial" | "incorrect";
  feedback: string;
  marks: ItemMark[];
  sourceReading: Bilingual;
  /** The flag for every row, so the report can show what was out of range. */
  flags: { key: string; flag: "low" | "high" | "normal" }[];
};

export function gradeReport(report: LabReport, answers: Record<string, string>, language: SkillLanguage): ReportGrade {
  const marks = report.items.map((item) => markItem(item, answers[item.key] ?? "", language));
  const { score, verdict, right, total } = scoreMarks(marks);
  return {
    score,
    verdict,
    feedback: verdictFeedback(score, right, total, language),
    marks,
    sourceReading: report.sourceReading,
    flags: report.rows.map((row) => ({ key: row.key, flag: row.flag })),
  };
}

/* ------------------------------------------------------------------ lesson */

export type LabLessonPart = { key: string; title: string; what: string; quote?: string };

export type LabLesson = { parts: LabLessonPart[]; notCovered: string[]; model?: string };

type RawLesson = {
  parts?: { key?: string; what?: string; quote?: string }[];
  notCovered?: string[];
};

const LESSON_PROMPT_VERSION = "lab-lesson-v2";

export function labLessonCacheVersion() {
  return LESSON_PROMPT_VERSION;
}

const LESSON_KEYS: { key: string; title: Bilingual }[] = [
  { key: "report", title: { en: "What a report shows", ar: "التحليل بيوري إيه" } },
  { key: "ranges", title: { en: "Reference ranges", ar: "المدى المرجعي" } },
  { key: "tests", title: { en: "The tests it covers", ar: "التحاليل اللي بيغطيها" } },
  { key: "highlow", title: { en: "What high and low mean", ar: "العالي والواطي معناهم إيه" } },
];

export async function generateLabLesson(material: string, language: SkillLanguage) {
  const inArabic = language === "ar";
  const instruction = `Build one lesson that teaches a student to read a laboratory report, from the material below.

Return JSON only:
{
  "parts": [{"key": "report|ranges|tests|highlow", "what": "one or two sentences from this material on this point", "quote": "the sentence from the material, copied word for word, that this rests on"}],
  "notCovered": ["one short line for each of the four points this material does not cover"]
}

Rules, all mandatory:
- Every "quote" is copied from the material character for character. Never paraphrase inside a quote.
- Only use what this material says. Never add a reference range, a threshold or a diagnosis of your own, even one you know to be right: the page prints the standard ranges separately, and this part is only what the student's own material says.
- One part per point, at most four. A point the material does not cover is left out of "parts" and named in "notCovered".
- Write every sentence in ${inArabic ? "Arabic" : "English"}, keeping test names, units and medical terms in Latin script exactly as the material writes them.
- Write for a student reading a report for the first time: short sentences, no filler, no jokes, no emoji.`;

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

export function readLabLesson(raw: RawLesson | null, material: string, language: SkillLanguage): LabLesson {
  // The gaps are the four points this page teaches, named in the student's own
  // language: a point is missing when no accepted part covers it.
  const notCovered = new Set<string>();

  const parts: LabLessonPart[] = [];
  const seen = new Set<string>();
  const rejected = new Set<string>();
  for (const entry of raw?.parts ?? []) {
    const key = String(entry?.key ?? "").trim();
    const known = LESSON_KEYS.find((item) => item.key === key);
    if (!key || !known || seen.has(key)) continue;
    const what = String(entry?.what ?? "").trim();
    const quote = String(entry?.quote ?? "").trim();
    if (!what) continue;
    if (!quote || !appearsIn(material, quote)) {
      rejected.add(key);
      continue;
    }
    seen.add(key);
    parts.push({ key, title: known.title[language], what, quote });
  }
  for (const key of rejected) {
    if (seen.has(key)) continue;
    const known = LESSON_KEYS.find((item) => item.key === key);
    if (known) notCovered.add(known.title[language]);
  }

  for (const item of LESSON_KEYS) if (!seen.has(item.key)) notCovered.add(item.title[language]);

  const order = LESSON_KEYS.map((item) => item.key);
  parts.sort((a, b) => order.indexOf(a.key) - order.indexOf(b.key));

  const accepted = parts.map((part) => part.title);
  for (const entry of [...notCovered]) {
    if (accepted.some((title) => title && entry.includes(title) && entry.length <= title.length + 8)) notCovered.delete(entry);
  }

  return { parts, notCovered: [...notCovered] };
}
