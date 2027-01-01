/**
 * Practical-station self-test.
 *
 * Runs without a database, a deployment or a real model: the model is stubbed at
 * fetch, so what is under test is the code that decides what to keep, what to
 * seal and how to mark. It is the check that a station invented by the model is
 * dropped, that a station cannot be opened by another student, and that a right,
 * wrong, empty or Arabic answer is marked the way it should be.
 *
 * Run it with:  npx tsx scripts/practical-stations.selftest.ts
 */
process.env.GEMINI_API_KEY = process.env.GEMINI_API_KEY || "test-key";
process.env.GEMINI_API_BASE = "https://stub.local/models";

import { sealStation, readStation } from "../server/osce/token.js";
import { rubricMark, markStation } from "../server/osce/grade.js";
import { writeStations } from "../server/osce/stations.js";
import { passageAround } from "../server/osce/text.js";

const MATERIAL = `Rotator cuff examination.
The supraspinatus initiates abduction of the shoulder in the first 15 degrees. The deltoid then takes over abduction from 15 to 90 degrees. The subscapularis medially rotates the humerus and the infraspinatus laterally rotates it.
The drop arm test is positive in a full thickness supraspinatus tear. The patient is asked to lower the arm actively from 90 degrees of abduction and the arm drops suddenly.
The painful arc test is positive between 60 and 120 degrees of abduction. The empty can test is done with the arm at 90 degrees in the scapular plane and internally rotated, and pain or weakness confirms supraspinatus involvement.
The apprehension test assesses anterior instability with the arm abducted to 90 degrees and externally rotated.`;

const STATIONS_REPLY = {
  stations: [
    {
      kind: "identify",
      title: "First 15 degrees",
      prompt: "Which muscle initiates abduction of the shoulder in the first 15 degrees?",
      answer: "The supraspinatus initiates abduction in the first 15 degrees.",
      mustInclude: ["supraspinatus", "abduction"],
      checklist: [
        { step: "Names the supraspinatus" },
        { step: "Says it starts abduction" },
        { step: "Gives the first 15 degrees" },
      ],
      quote: "The supraspinatus initiates abduction of the shoulder in the first 15 degrees.",
      figure: "",
    },
    {
      kind: "identify",
      title: "Invented anatomy",
      prompt: "Which nerve supplies all four rotator cuff muscles?",
      answer: "The axillary nerve supplies all four.",
      mustInclude: ["axillary nerve"],
      checklist: [{ step: "Names the axillary nerve" }, { step: "Says all four muscles" }],
      quote: "The rotator cuff is supplied entirely by the axillary nerve.",
      figure: "",
    },
    {
      kind: "prescription",
      title: "Wrong shape",
      prompt: "Read the prescription and state the daily dose.",
      answer: "Two grams a day.",
      mustInclude: ["supraspinatus"],
      checklist: [{ step: "Reads the dose" }, { step: "States the frequency" }],
      quote: "The supraspinatus initiates abduction of the shoulder in the first 15 degrees.",
      figure: "",
    },
  ],
};

const MARK_REPLY = {
  score: 8,
  verdict: "correct",
  feedback: "Right muscle and the right range. You could add that the deltoid takes over after 15 degrees.",
  checklist: [
    { index: 1, hit: true, note: "Named it." },
    { index: 2, hit: true, note: "Said abduction." },
    { index: 3, hit: false, note: "No range given." },
  ],
  outsideMaterial: [],
};

let calls = 0;
globalThis.fetch = (async (url: unknown, init?: { body?: unknown }) => {
  calls += 1;
  const body = String(init?.body ?? "");
  const payload = body.includes("You are marking one OSCE station") ? MARK_REPLY : STATIONS_REPLY;
  return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify(payload) }] } }] }), {
    status: 200,
    headers: { "content-type": "application/json" },
  });
}) as typeof fetch;

const results: { name: string; ok: boolean; detail?: string }[] = [];
function check(name: string, condition: unknown, detail?: string) {
  results.push({ name, ok: Boolean(condition), detail });
  console.log(`${condition ? "PASS" : "FAIL"}  ${name}${detail ? `  — ${detail}` : ""}`);
}

async function main() {
  const written = await writeStations({
    material: MATERIAL,
    faculty: "physiotherapy",
    subject: "Orthopaedics",
    topic: "Rotator cuff",
    count: 4,
    language: "en",
    figures: [],
  });

  check("grounded station kept", written.stations.length === 1, `kept ${written.stations.length}`);
  check("ungrounded quote dropped", written.dropped >= 2, `dropped ${written.dropped}`);
  const station = written.stations[0];
  check("faculty shape enforced", station && station.kind === "identify", station && station.kind);
  check("passage carries the lecture's own words", Boolean(station && station.passage.includes("supraspinatus")));
  check("checklist survived", Boolean(station && station.checklist.length === 3));
  check(
    "passageAround widens the quote",
    passageAround(MATERIAL, "The supraspinatus initiates abduction of the shoulder in the first 15 degrees.").length > 100,
  );

  const sealed = sealStation(station, "user-1");
  const reopened = readStation(sealed, "user-1");
  check("token round trip", Boolean(reopened && reopened.prompt === station.prompt));
  check("token bound to the student", readStation(sealed, "user-2") === undefined);
  const tampered = sealed.slice(0, -6) + (sealed.endsWith("AAAAAA") ? "BBBBBB" : "AAAAAA");
  check("tampered token rejected", readStation(tampered, "user-1") === undefined);

  const good = rubricMark(station, "The supraspinatus initiates abduction in the first 15 degrees.", "en");
  check("right answer scores high", good.score >= 7, `score ${good.score}`);
  check("checklist ticked on a right answer", good.checklist.filter((item) => item.hit).length >= 2);
  const wrong = rubricMark(station, "The deltoid does it.", "en");
  check("wrong answer scores low", wrong.score <= 4, `score ${wrong.score}`);
  const empty = rubricMark(station, "   ", "en");
  check("empty answer scores zero", empty.score === 0);
  const arabic = rubricMark(station, "عضلة السوبراسبيناتوس بتبدأ abduction أول 15 درجة", "ar");
  check("Arabic answer still marked", arabic.score >= 4, `score ${arabic.score}`);

  const modelled = await markStation(station, "Supraspinatus, it starts abduction.", "en");
  check("model marking used when available", modelled.engine === "model", modelled.engine);
  check("model score carried", modelled.score === 8, String(modelled.score));
  check("model checklist mapped", modelled.checklist.length === 3 && modelled.checklist[2].hit === false);
  check("answer key and quote returned", modelled.answerKey.length > 0 && modelled.quote.length > 0);
  check("one generation call and one marking call", calls === 2, `calls ${calls}`);

  const failed = results.filter((item) => !item.ok);
  console.log(`\n${results.length - failed.length}/${results.length} checks passed`);
  process.exit(failed.length ? 1 : 0);
}

void main().catch((error) => {
  console.error("self-test crashed:", error);
  process.exit(2);
});
