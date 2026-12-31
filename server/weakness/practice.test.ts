import { describe, expect, it, vi } from "vitest";

vi.mock("../db.js", () => ({ db: { orm: { public: {} } } }));
vi.mock("../plans/entitlements.js", () => ({ consumeAiUse: vi.fn(), refundAiUse: vi.fn() }));
vi.mock("../ai/study-ai.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../ai/study-ai.js")>()),
  generateQuestionsFromNotes: vi.fn(),
}));

import { clampCount, pickBank, validAiQuestions, type Candidate } from "./practice.js";

const candidate = (id: string, topic: string): Candidate => ({
  questionId: id, subject: "Pharmacology", topic, stem: `Stem ${id}?`,
  options: ["A", "B", "C", "D"], correctIndex: 0, explanation: null,
});

describe("clampCount", () => {
  it("keeps the count between 3 and 10 with a default of 5", () => {
    expect(clampCount(undefined)).toBe(5);
    expect(clampCount(1)).toBe(3);
    expect(clampCount(50)).toBe(10);
    expect(clampCount("7")).toBe(7);
  });
});

describe("pickBank", () => {
  const weak = [{ subject: "Pharmacology", topic: "Insulin" }, { subject: "Pharmacology", topic: "Heparin" }];

  it("alternates across weak topics and stays within the count", () => {
    const picked = pickBank([
      candidate("i1", "Insulin"), candidate("i2", "Insulin"), candidate("h1", "Heparin"), candidate("h2", "Heparin"),
    ], weak, new Set(), 3);
    expect(picked.map((item) => item.questionId)).toEqual(["i1", "h1", "i2"]);
  });

  it("prefers questions the student has not seen before", () => {
    const picked = pickBank([candidate("i1", "Insulin"), candidate("i2", "Insulin")], weak, new Set(["i1"]), 1);
    expect(picked.map((item) => item.questionId)).toEqual(["i2"]);
  });

  it("ignores questions from topics that are not weak", () => {
    const picked = pickBank([candidate("x1", "Other")], weak, new Set(), 5);
    expect(picked).toEqual([]);
  });
});

describe("validAiQuestions", () => {
  it("keeps only questions that pass the shared checks", () => {
    const text = JSON.stringify({
      questions: [
        { stem: "Good?", options: ["Alpha one", "Beta two", "Gamma three", "Delta four"], correctIndex: 2, explanation: "Because." },
        { stem: "Three options?", options: ["A", "B", "C"], correctIndex: 0 },
        { stem: "Bad index?", options: ["Alpha one", "Beta two", "Gamma three", "Delta four"], correctIndex: 9 },
      ],
    });
    const kept = validAiQuestions(text);
    expect(kept).toHaveLength(1);
    expect(kept[0]).toMatchObject({ stem: "Good?", correctIndex: 2, origin: "AI", questionId: null });
  });

  it("returns nothing for unreadable output", () => {
    expect(validAiQuestions("not json at all")).toEqual([]);
  });
});
