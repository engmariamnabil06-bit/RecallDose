import { config } from "dotenv";
config();

import {
  explainWrongAnswer,
  generateCaseQuestion,
  generateQuestionsFromNotes,
  looksLikePatientAdvice,
  pickReviewItems,
  studyAiEnabled,
} from "./server/ai/study-ai.js";

const notes = `Lecture 4: Acute coronary syndrome (from Dr. Hassan's notes, Cardiology, year 4)
- STEMI is diagnosed with ST elevation in two contiguous leads, or new LBBB with ischaemic symptoms.
- Troponin rises 3-6 hours after onset and peaks at 12-24 hours; a single early negative troponin does not exclude ACS.
- Aspirin 300 mg chewed is given as soon as ACS is suspected; clopidogrel or ticagrelor is added for dual antiplatelet therapy.
- Primary PCI is preferred when it can be delivered within 120 minutes of first medical contact; otherwise thrombolysis.
- Inferior STEMI with hypotension suggests right ventricular involvement: give fluids, avoid nitrates.`;

async function main() {
  console.log("enabled:", studyAiEnabled());
  const q = await generateQuestionsFromNotes(notes, 2);
  console.log("== questions", q.model, "\n", q.text.slice(0, 700), "\n-- disclaimer:", q.disclaimer.slice(0, 40));

  const ex = await explainWrongAnswer({
    material: notes,
    stem: "A 58-year-old with inferior STEMI and BP 84/50: which drug is contraindicated?",
    chosen: "IV nitrate",
    correct: "IV nitrate",
  });
  console.log("== explanation", ex.model, "\n", ex.text.slice(0, 400));

  const plan = await pickReviewItems({
    material: notes,
    candidates: [
      { id: "c1", topic: "Troponin timing", accuracy: 0.4, dueInDays: 0, lastRating: "again" },
      { id: "c2", topic: "PCI window", accuracy: 0.8, dueInDays: 2, lastRating: "easy" },
      { id: "c3", topic: "Inferior STEMI fluids", accuracy: 0.3, dueInDays: 0, lastRating: "hard" },
    ],
  });
  console.log("== review plan", plan.model, "\n", plan.text.slice(0, 400));

  const cq = await generateCaseQuestion(notes, "inferior STEMI with hypotension");
  console.log("== case question", cq.model, "\n", cq.text.slice(0, 600));

  console.log("== patient-advice guard:", looksLikePatientAdvice("my patient has chest pain, what dose should I give"));
}

main().catch((error) => {
  console.error("FAILED", error.message);
  process.exit(1);
});
