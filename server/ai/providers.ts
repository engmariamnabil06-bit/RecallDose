/**
 * Clinical answering uses medical-only endpoints: only explicitly named
 * medical/biomedical families are accepted here.
 *
 * Product decision, 12 Dec 2026: the four *study* surfaces (question and
 * flashcard generation, wrong-answer explanations, the review planner and
 * case-based exam items) run on general Gemini models instead, with
 * medical-tuned prompts, grounded in the student's own material, each answer
 * carrying the study-aid line, and a hard refusal for anything that reads as
 * advice about a real patient. That lives in study-ai.ts. This file keeps the
 * stricter rule for clinical answering, which has not changed.
 */
export type MedicalAIProvider = {
  id: string;
  name: string;
  baseUrl: string;
  apiKey: string;
  model: string;
  /** "gradio" for a Hugging Face Space, "openai" for an OpenAI-compatible endpoint. */
  apiStyle: "openai" | "gradio";
  /** The Space's own model key, when it differs from the model id we validate. */
  modelKey: string;
};

const medicalModelPattern = /(?:^|[\/:_-])(medgemma|med42|biomistral|meditron)(?:[\/:._-]|$)/i;

export function isMedicalModelName(model: string): boolean {
  return medicalModelPattern.test(model.trim());
}

function providerNameFromModel(model: string, fallback: string): string {
  const normalized = model.toLowerCase();
  if (normalized.includes("medgemma")) return "MedGemma";
  if (normalized.includes("med42")) return "Med42";
  if (normalized.includes("biomistral")) return "BioMistral";
  if (normalized.includes("meditron")) return "Meditron";
  return fallback;
}

function readProvider(
  prefix: string,
  id: string,
  defaultName: string,
): MedicalAIProvider | null {
  const apiKey = process.env[`${prefix}_API_KEY`]?.trim() || "";
  const model = process.env[`${prefix}_MODEL`]?.trim() || "";
  const baseUrl = (process.env[`${prefix}_BASE_URL`] || "").trim().replace(/\/+$/, "");
  const name = process.env[`${prefix}_LABEL`]?.trim() || providerNameFromModel(model, defaultName);
  const apiStyle = (process.env[`${prefix}_API_STYLE`] || "openai").trim().toLowerCase() === "gradio" ? "gradio" : "openai";
  const modelKey = process.env[`${prefix}_MODEL_KEY`]?.trim() || model;
  if (!apiKey || !model || !baseUrl || !isMedicalModelName(model)) return null;
  try {
    const parsed = new URL(baseUrl);
    if (parsed.protocol !== "https:" && parsed.hostname !== "localhost" && parsed.hostname !== "127.0.0.1") return null;
  } catch {
    return null;
  }
  return { id, name, baseUrl, apiKey, model, apiStyle, modelKey };
}

export function getMedicalAIProviders(): MedicalAIProvider[] {
  const providers: MedicalAIProvider[] = [];
  const primary = readProvider("MEDICAL_AI", "medical-primary", "MedGemma medical model");
  if (primary) providers.push(primary);
  for (const slot of ["1", "2", "3", "4", "5"] as const) {
    const fallback = readProvider(
      `MEDICAL_AI_FALLBACK_${slot}`,
      `medical-fallback-${slot}`,
      `Medical fallback ${slot}`,
    );
    if (fallback) providers.push(fallback);
  }
  return providers;
}

export const MEDICAL_MODEL_CONFIGURATION_MESSAGE =
  "The AI tutor is not available yet. It is being connected to a medical model, and this page will answer as soon as that is done. Your recall sessions, notes and mistake bank keep working in the meantime.";
