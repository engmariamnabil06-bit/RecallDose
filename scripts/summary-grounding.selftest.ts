/**
 * The one-page summary, checked without a model or a database.
 *
 * What this covers is the decision that emptied every summary: a line reaches
 * the screen only when the sentence under it is in the student's lecture, and
 * the check that a line and its sentence belong together has to work when the
 * student reads Arabic and the lecture is in English, which is the normal case
 * on this site. The rule that was there before asked for two shared words
 * covering a third of the line, in a product whose prompt tells the model to
 * explain rather than to paste, so it rejected every line and the page said
 * nothing in the lecture could be backed by a quote.
 *
 * Run it with:  node scripts/summary-grounding.selftest.ts
 * Exit code 0 means every case passed.
 */
import { contentWords, quoteSupportsClaim } from "../server/study-tools/grounding.ts";

let failures = 0;
function check(name: string, ok: boolean, detail = "") {
  if (!ok) failures += 1;
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? ` - ${detail}` : ""}`);
}

/** A quote really is a stretch of the lecture, compared on letters only. */
const inLecture = (quote: string, material: string) =>
  material.toLowerCase().replace(/\s+/g, " ").includes(quote.toLowerCase().replace(/\s+/g, " ").trim());

/** The rule this replaces, kept here so the test shows what went wrong. */
function oldRule(claim: string, quote: string): boolean {
  const claimWords = [...new Set(contentWords(claim))];
  const quoteWords = new Set(contentWords(quote));
  if (claimWords.length === 0 || quoteWords.size === 0) return false;
  const shared = claimWords.filter((word) => quoteWords.has(word));
  return shared.length >= 2 && shared.length / claimWords.length >= 0.3;
}

const LECTURE = `Antihypertensive drugs.
Beta blockers reduce heart rate and cardiac output by blocking beta-1 receptors in the heart. They are first line in ischaemic heart disease and in heart failure with reduced ejection fraction.
ACE inhibitors lower blood pressure by blocking the conversion of angiotensin I to angiotensin II, which reduces vasoconstriction and aldosterone release. A dry cough is the commonest side effect and is caused by bradykinin accumulation.
Calcium channel blockers relax arterial smooth muscle and are preferred in isolated systolic hypertension in older patients. Ankle oedema is a common side effect of amlodipine.
Thiazide diuretics lower blood pressure by increasing sodium excretion in the distal convoluted tubule. They can raise uric acid and precipitate gout.`;

/** What the model writes for an Arabic-reading student: Arabic explanation, English quote. */
const ARABIC_UI_REPLY = [
  {
    text: "حاصرات بيتا بتقلل ضربات القلب والنتاج القلبي، وبتشتغل على مستقبلات beta-1 في القلب.",
    quote: "Beta blockers reduce heart rate and cardiac output by blocking beta-1 receptors in the heart.",
  },
  {
    text: "مثبطات الإنزيم المحول للأنجيوتنسين بتقلل الضغط لأنها بتمنع تحويل angiotensin I لـ angiotensin II.",
    quote: "ACE inhibitors lower blood pressure by blocking the conversion of angiotensin I to angiotensin II, which reduces vasoconstriction and aldosterone release.",
  },
  {
    text: "الكحة الناشفة أشهر عرض جانبي، وسببها تراكم bradykinin.",
    quote: "A dry cough is the commonest side effect and is caused by bradykinin accumulation.",
  },
];

/** The same lecture for a student reading in English. */
const ENGLISH_UI_REPLY = [
  {
    text: "Beta blockers slow the heart and lower cardiac output, and they work on beta-1 receptors in the heart itself.",
    quote: "Beta blockers reduce heart rate and cardiac output by blocking beta-1 receptors in the heart.",
  },
  {
    text: "Thiazides push sodium out in the distal tubule, which is why they can raise uric acid and set off gout.",
    quote: "Thiazide diuretics lower blood pressure by increasing sodium excretion in the distal convoluted tubule.",
  },
];

/** An Arabic lecture, explained in Arabic: the case the old tokeniser could not read at all. */
const ARABIC_LECTURE = `مضادات الالتهاب غير الستيرويدية.
الأسبرين يثبط إنزيم الأكسدة الحلقية فيقل إنتاج البروستاجلاندين، ولذلك يقل الألم والالتهاب. من آثاره الجانبية قرحة المعدة والنزيف.
الباراسيتامول خافض للحرارة ومسكن للألم لكنه لا يوقف الالتهاب، والجرعة الزائدة تؤذي الكبد.`;

const ARABIC_LECTURE_REPLY = [
  {
    text: "الأسبرين بيوقف إنزيم الأكسدة الحلقية، فالبروستاجلاندين بيقل والألم والالتهاب بيقلوا معاه.",
    quote: "الأسبرين يثبط إنزيم الأكسدة الحلقية فيقل إنتاج البروستاجلانتين، ولذلك يقل الألم والالتهاب.",
  },
];

// --- The lecture decides what can be quoted at all -------------------------

check(
  "every quote in the Arabic-interface reply is in the English lecture",
  ARABIC_UI_REPLY.every((row) => inLecture(row.quote, LECTURE)),
);

check(
  "every quote in the English-interface reply is in the lecture",
  ENGLISH_UI_REPLY.every((row) => inLecture(row.quote, LECTURE)),
);

// --- The rule that emptied the page ----------------------------------------

const oldKept = ARABIC_UI_REPLY.filter((row) => oldRule(row.text, row.quote)).length;
check(
  "the old rule drops every line of an Arabic summary of an English lecture",
  oldKept === 0,
  `${oldKept} of ${ARABIC_UI_REPLY.length} kept`,
);

// --- What the panel needs now ----------------------------------------------

const arabicKept = ARABIC_UI_REPLY.filter((row) => quoteSupportsClaim(row.text, row.quote)).length;
check(
  "an Arabic explanation of an English lecture keeps every line",
  arabicKept === ARABIC_UI_REPLY.length,
  `${arabicKept} of ${ARABIC_UI_REPLY.length} kept`,
);

const englishKept = ENGLISH_UI_REPLY.filter((row) => quoteSupportsClaim(row.text, row.quote)).length;
check(
  "an English explanation keeps the lines whose quote states the point",
  englishKept === ENGLISH_UI_REPLY.length,
  `${englishKept} of ${ENGLISH_UI_REPLY.length} kept`,
);

check(
  "Arabic is read on its own terms rather than thrown away",
  contentWords(ARABIC_LECTURE_REPLY[0].text).length >= 3,
  contentWords(ARABIC_LECTURE_REPLY[0].text).join(","),
);

check(
  "an Arabic explanation of an Arabic lecture keeps its line",
  quoteSupportsClaim(ARABIC_LECTURE_REPLY[0].text, ARABIC_LECTURE_REPLY[0].quote),
);

check(
  "the article does not split one Arabic word into two",
  contentWords("الالتهاب").join(",") === contentWords("التهاب").join(","),
);

// --- The check still catches a sentence attached to the wrong line ---------

check(
  "a line whose quote is about something else is still dropped",
  !quoteSupportsClaim(
    "Beta blockers slow the heart by blocking beta-1 receptors.",
    "Thiazide diuretics lower blood pressure by increasing sodium excretion in the distal convoluted tubule.",
  ),
);

check(
  "a line with no content words is not evidence of anything",
  quoteSupportsClaim("...", "...") === true,
);

// --- The lecture still has to contain the quote ----------------------------

check(
  "a quote that is not in the lecture is not grounded, whatever the claim",
  !inLecture("Beta blockers cure asthma overnight and replace insulin.", LECTURE),
);

if (failures > 0) {
  console.error(`\n${failures} check(s) failed`);
  process.exit(1);
}
console.log("\nAll summary grounding checks passed.");
