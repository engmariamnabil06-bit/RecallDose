import { createHash } from "node:crypto";
import { callGemini } from "../ai/study-ai.js";
import { buildMedicalBrainLayer } from "../ai/medical-brain.js";

/**
 * Medical term meanings for the "tap a word" lookup. The meaning is written by
 * the same AI layer as the rest of the study tools, from the sentence the
 * student tapped in. Nothing here is hand-written: this file only checks what
 * the model returns and turns it into a clean shape before it is cached or shown.
 */

export type TermFound = {
  found: true;
  termEn: string;
  termAr: string;
  meaningEn: string;
  meaningAr: string;
};
export type TermAnswer = TermFound | { found: false };

const MAX_TERM_LENGTH = 60;
const MAX_TERM_WORDS = 4;
const MAX_CONTEXT_LENGTH = 500;
const MAX_MEANING_LENGTH = 400;

/** Lower case, Unicode-normal, no Arabic diacritics or tatweel, single spaces. */
export function normalizeTerm(raw: string): string {
  return raw
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[ً-ٰٟـ]/g, "")
    .replace(/[^\p{L}\p{N}\s\-']/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** The word or short phrase the student tapped, or null when it is not a term. */
export function validTerm(raw: string): string | null {
  const term = normalizeTerm(raw);
  if (term.length < 2 || term.length > MAX_TERM_LENGTH) return null;
  if (term.split(" ").length > MAX_TERM_WORDS) return null;
  if (!/\p{L}/u.test(term)) return null;
  return term;
}

export function termLanguage(term: string): "ar" | "en" {
  return /[؀-ۿ]/.test(term) ? "ar" : "en";
}

/** The sentence around the tap, trimmed to a size the cache key can rely on. */
export function cleanContext(raw: string): string {
  return raw.replace(/\s+/g, " ").trim().slice(0, MAX_CONTEXT_LENGTH);
}

export function contextHash(context: string): string {
  return createHash("sha256").update(normalizeTerm(context)).digest("hex").slice(0, 32);
}

function parseJsonObject(text: string): Record<string, unknown> | null {
  const cleaned = String(text ?? "").trim().replace(/^```(?:json)?/i, "").replace(/```$/, "").trim();
  const start = cleaned.indexOf("{");
  const end = cleaned.lastIndexOf("}");
  if (start < 0 || end <= start) return null;
  try {
    const value = JSON.parse(cleaned.slice(start, end + 1));
    return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : null;
  } catch {
    return null;
  }
}

function text(value: unknown, max: number): string {
  return typeof value === "string" ? value.replace(/\s+/g, " ").trim().slice(0, max) : "";
}

/**
 * Reads the model's answer. A term is only shown when both meanings came back;
 * anything else is treated as "not a medical term we could explain", so a
 * half-written answer never reaches the student.
 */
export function readTermAnswer(raw: string, term: string): TermAnswer {
  const data = parseJsonObject(raw);
  if (!data || data.notMedical === true) return { found: false };
  const meaningEn = text(data.meaningEn, MAX_MEANING_LENGTH);
  const meaningAr = text(data.meaningAr, MAX_MEANING_LENGTH);
  if (!meaningEn || !meaningAr) return { found: false };
  return {
    found: true,
    termEn: text(data.termEn, MAX_TERM_LENGTH) || (termLanguage(term) === "en" ? term : ""),
    termAr: text(data.termAr, MAX_TERM_LENGTH) || (termLanguage(term) === "ar" ? term : ""),
    meaningEn,
    meaningAr,
  };
}

/** Asks the existing AI layer for one term. Throws the same codes as every study tool. */
export async function generateTermAnswer(term: string, context: string): Promise<TermAnswer> {
  const instruction = `${buildMedicalBrainLayer(context)}

TERM LOOKUP
The student tapped the term "${term}" in the sentence given as student material.
Explain this term for a medical student.
Return JSON only: {"termEn":"","termAr":"","meaningEn":"","meaningAr":"","notMedical":false}
- termEn: the English term. termAr: the standard Arabic medical term (or the usual Arabic wording).
- meaningEn: one or two plain sentences in English, what the term means in this context.
- meaningAr: the same meaning in clear Egyptian-friendly Arabic, keeping the English term in brackets.
- If the word is not a medical or science term, set notMedical to true and leave the meanings empty.
Do not give doses, patient advice or invented references.`;
  const result = await callGemini({ surface: "terminology", json: true, instruction, material: context, maxOutputTokens: 600 });
  return readTermAnswer(result.text, term);
}
