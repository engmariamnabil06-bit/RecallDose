import { describe, expect, it, vi, beforeEach } from "vitest";

vi.mock("../ai/study-ai.js", () => ({
  callGemini: vi.fn(),
}));

import { callGemini } from "../ai/study-ai.js";
import { contextHash, generateTermAnswer, normalizeTerm, readTermAnswer, termLanguage, validTerm } from "./lookup.js";

describe("normalizeTerm and validTerm", () => {
  it("lowercases, trims and drops Arabic diacritics", () => {
    expect(normalizeTerm("  Hypoglycemia  ")).toBe("hypoglycemia");
    expect(normalizeTerm("هَيْپُو")).toBe("هيپو");
  });

  it("accepts a short medical word and rejects junk", () => {
    expect(validTerm("Hypoglycemia")).toBe("hypoglycemia");
    expect(validTerm("a")).toBeNull();
    expect(validTerm("12345")).toBeNull();
    expect(validTerm("one two three four five")).toBeNull();
    expect(validTerm("x".repeat(61))).toBeNull();
  });

  it("detects Arabic versus English", () => {
    expect(termLanguage("ارتفاع الضغط")).toBe("ar");
    expect(termLanguage("hypertension")).toBe("en");
  });
});

describe("readTermAnswer", () => {
  it("returns a found answer only when both meanings are present", () => {
    const answer = readTermAnswer(
      JSON.stringify({ termEn: "Hypoglycemia", termAr: "نقص السكر في الدم", meaningEn: "Low blood sugar.", meaningAr: "انخفاض سكر الدم." }),
      "hypoglycemia",
    );
    expect(answer).toMatchObject({ found: true, termEn: "Hypoglycemia", meaningAr: "انخفاض سكر الدم." });
    expect(readTermAnswer(JSON.stringify({ meaningEn: "Low blood sugar." }), "hypoglycemia")).toEqual({ found: false });
  });

  it("treats non-medical or unreadable output as not found", () => {
    expect(readTermAnswer(JSON.stringify({ notMedical: true }), "table")).toEqual({ found: false });
    expect(readTermAnswer("not json", "table")).toEqual({ found: false });
  });
});

describe("contextHash", () => {
  it("is stable for the same context and differs for another", () => {
    expect(contextHash("Low sugar causes shaking.")).toBe(contextHash("Low sugar causes shaking."));
    expect(contextHash("Low sugar causes shaking.")).not.toBe(contextHash("High sugar causes thirst."));
  });
});

describe("generateTermAnswer", () => {
  beforeEach(() => {
    vi.mocked(callGemini).mockReset();
  });

  it("turns the model text into a found answer", async () => {
    vi.mocked(callGemini).mockResolvedValue({
      text: JSON.stringify({ termEn: "Hypoglycemia", termAr: "نقص السكر", meaningEn: "Low blood sugar.", meaningAr: "انخفاض السكر." }),
    } as never);
    const answer = await generateTermAnswer("hypoglycemia", "Patients with hypoglycemia shake.");
    expect(answer).toMatchObject({ found: true, meaningEn: "Low blood sugar." });
    expect(vi.mocked(callGemini)).toHaveBeenCalledWith(expect.objectContaining({ surface: "terminology", json: true }));
  });

  it("passes model failures up so the route can refund and report them", async () => {
    vi.mocked(callGemini).mockRejectedValue(new Error("AI_NOT_CONFIGURED"));
    await expect(generateTermAnswer("hypoglycemia", "context")).rejects.toThrow("AI_NOT_CONFIGURED");
  });
});
