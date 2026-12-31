import { describe, expect, it, vi } from "vitest";

vi.mock("../db.js", () => ({ db: {} }));

import { analyseJudgements, judgeAnswer, MIN_JUDGED_FOR_READING, type Judgement } from "./attempt.js";

const tags = { id: "q", subject: "Pharmacology", topic: "Insulin" };

describe("judgeAnswer", () => {
  it("counts a correct multiple-choice answer as correct", () => {
    expect(judgeAnswer({ questionId: "q", selectedOptionId: "o1", isCorrect: true }, tags).outcome).toBe("correct");
  });

  it("counts a wrong multiple-choice answer as a wrong answer", () => {
    expect(judgeAnswer({ questionId: "q", selectedOptionId: "o2", isCorrect: false }, tags)).toMatchObject({
      outcome: "mistake", kind: "WRONG_ANSWER", subject: "Pharmacology", topic: "Insulin",
    });
  });

  it("counts an unanswered question as skipped", () => {
    expect(judgeAnswer({ questionId: "q" }, tags)).toMatchObject({ outcome: "mistake", kind: "SKIPPED" });
  });

  it("counts a graded written answer with lost points as missed points", () => {
    expect(judgeAnswer({
      questionId: "q", textAnswer: "some text", gradingState: "GRADED", score: 3, maxScore: 5, missedPoints: ["definition", "example"],
    }, tags)).toMatchObject({ outcome: "mistake", kind: "MISSED_POINTS", missed: 2 });
  });

  it("does not count an unmarked written answer as wrong", () => {
    expect(judgeAnswer({ questionId: "q", textAnswer: "some text", gradingState: "NOT_FINAL" }, tags).outcome).toBe("unmarked");
  });

  it("does not count a multiple-choice answer without a marked result as wrong", () => {
    expect(judgeAnswer({ questionId: "q", selectedOptionId: "o1", isCorrect: null }, tags).outcome).toBe("unmarked");
  });
});

describe("analyseJudgements", () => {
  const judged = (topic: string, outcome: "correct" | "wrong"): Judgement =>
    outcome === "correct"
      ? { outcome: "correct", subject: "Pharmacology", topic, questionId: `${topic}-${Math.random()}` }
      : { outcome: "mistake", kind: "WRONG_ANSWER", missed: 0, subject: "Pharmacology", topic, questionId: `${topic}-${Math.random()}` };

  it("marks a topic weak below 60 percent and lists it first", () => {
    const result = analyseJudgements([
      judged("Insulin", "wrong"), judged("Insulin", "wrong"), judged("Insulin", "correct"),
      judged("Heparin", "correct"), judged("Heparin", "correct"), judged("Heparin", "wrong"),
    ]);
    expect(result.topics[0]).toMatchObject({ topic: "Insulin", accuracy: 33, weak: true });
    expect(result.weakTopics.map((topic) => topic.topic)).toEqual(["Insulin"]);
    expect(result.totals).toMatchObject({ questions: 6, judged: 6, correct: 3, wrongAnswer: 3 });
    expect(result.kinds.WRONG_ANSWER).toBe(3);
  });

  it("says it is too early to judge below the minimum number of judged answers", () => {
    const few = analyseJudgements([judged("Insulin", "wrong")]);
    expect(few.tooEarly).toBe(true);
    const enough = analyseJudgements(Array.from({ length: MIN_JUDGED_FOR_READING }, () => judged("Insulin", "wrong")));
    expect(enough.tooEarly).toBe(false);
  });

  it("leaves unmarked answers out of accuracy", () => {
    const result = analyseJudgements([judged("Insulin", "correct"), { outcome: "unmarked", subject: "Pharmacology", topic: "Insulin", questionId: "x" }]);
    expect(result.totals).toMatchObject({ judged: 1, unmarked: 1, correct: 1 });
    expect(result.topics[0].accuracy).toBe(100);
  });
});
