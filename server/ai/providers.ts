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
import { buildAiDevModeProvider } from "./dev-mode.js";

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
  /** True only for the AI development mode provider (Gemini free tier, dev and test only). */
  devMode?: boolean;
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
  // AI development mode (server/ai/dev-mode.ts) is opt-in and refuses production.
  // When active it goes first and is the only provider that skips the allowlist
  // above. Everything below is unchanged.
  const providers: MedicalAIProvider[] = [];
  const devProvider = buildAiDevModeProvider(process.env);
  if (devProvider) providers.push(devProvider);
  // The Hugging Face Space behind MedGemma cannot answer: a free Hugging Face
  // account gets no inference credits, which is why it failed on 14 Dec. It is
  // kept behind a flag that is off, so the medical host is not in any chain
  // unless a deployment explicitly turns it on.
  if ((process.env.MEDICAL_AI_ENABLED || "").trim().toLowerCase() !== "on") return providers;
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

/**
 * General models the tutor may fall back to, in the order they are tried.
 *
 * The medical endpoint is preferred: it is the first entry, so when it answers
 * again nothing here changes. These exist because the medical host is a free
 * Space that disappears, and a tutor page that answers nothing is worse than one
 * answering from a general model with a medical-only prompt.
 *
 * The list is data, not a branch: each entry comes from the same environment
 * variables the rest of the product already uses, and dropping or reordering one
 * is a variable change. Set TUTOR_GENERAL_FALLBACK=off to keep the tutor on the
 * medical endpoint alone.
 */
function readGeneralProvider(
  id: string,
  name: string,
  baseUrl: string,
  apiKeyEnv: string,
  modelEnv: string,
  defaultModel: string,
): MedicalAIProvider | null {
  const apiKey = process.env[apiKeyEnv]?.trim() || "";
  const model = process.env[modelEnv]?.trim() || defaultModel;
  if (!apiKey || !model) return null;
  return { id, name, baseUrl: baseUrl.replace(/\/+$/, ""), apiKey, model, apiStyle: "openai", modelKey: model };
}

export function getGeneralTutorProviders(): MedicalAIProvider[] {
  if ((process.env.TUTOR_GENERAL_FALLBACK || "").trim().toLowerCase() === "off") return [];
  const entries = [
    readGeneralProvider(
      "gemini-general",
      "Gemini",
      process.env.GEMINI_OPENAI_BASE?.trim() || "https://generativelanguage.googleapis.com/v1beta/openai",
      "GEMINI_API_KEY",
      "GEMINI_MODEL_FAST",
      "gemini-3.5-flash-lite",
    ),
    readGeneralProvider(
      "groq-general",
      "Groq",
      process.env.GROQ_API_BASE?.trim() || "https://api.groq.com/openai/v1",
      "GROQ_API_KEY",
      "GROQ_STUDY_MODEL",
      "llama-3.3-70b-versatile",
    ),
  ];
  return entries.filter((entry): entry is MedicalAIProvider => entry !== null);
}

/** The tutor's provider order: medical first, then the general models above. */
export function getTutorProviders(): MedicalAIProvider[] {
  return [...getMedicalAIProviders(), ...getGeneralTutorProviders()];
}

export const MEDICAL_MODEL_CONFIGURATION_MESSAGE =
  "The AI tutor is not available yet. It is being connected to a medical model, and this page will answer as soon as that is done. Your recall sessions, notes and mistake bank keep working in the meantime.";
