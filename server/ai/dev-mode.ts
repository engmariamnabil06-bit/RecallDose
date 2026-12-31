/**
 * AI development mode.
 *
 * A developer or tester can let the Gemini API free tier (a Google AI Studio key)
 * answer AI features on a local or staging machine, while the real medical
 * models stay on their allowlist. This is opt-in and refuses to run in any
 * production environment. The answer still goes through the Medical Brain
 * teaching and safety layer, exactly like every other provider.
 *
 * Never put real student data through this mode: free-tier content may be used
 * by Google to improve its products.
 */
import type { MedicalAIProvider } from "./providers.js";

/** Fixed host. Dev mode never takes a base URL from the environment, so the key cannot be sent elsewhere. */
export const AI_DEV_MODE_BASE_URL = "https://generativelanguage.googleapis.com/v1beta/openai";
export const AI_DEV_MODE_MARKER = "AI DEV MODE";
export const AI_DEV_MODE_PROVIDER_ID = "gemini-ai-dev-mode";

export type AiDevModeDecision = {
  /** True only when every gate passed and a provider is available. */
  active: boolean;
  /** Short, plain reason for logs. Never contains a key. */
  reason: string;
  /** True when the environment asked for dev mode but a gate refused it. */
  refused: boolean;
  model: string | null;
  apiKey: string | null;
};

type EnvLike = Record<string, string | undefined>;

function read(env: EnvLike, name: string): string {
  return (env[name] ?? "").trim();
}

export function isProductionEnvironment(env: EnvLike): boolean {
  return read(env, "NODE_ENV").toLowerCase() === "production"
    || read(env, "VERCEL_ENV").toLowerCase() === "production";
}

/**
 * Decides whether AI development mode may run. Pure: it reads only the env it is
 * given, so it can be tested with a mocked environment.
 *
 * Gates, in order:
 * 1. AI_DEV_MODE must be exactly "true" (off by default).
 * 2. Production is refused, even when the flag is set (NODE_ENV or VERCEL_ENV).
 * 3. GEMINI_DEV_API_KEY must be set.
 * 4. GEMINI_DEV_MODEL must be set. There is no default, so the model is always a choice.
 */
export function decideAiDevMode(env: EnvLike): AiDevModeDecision {
  const off = (reason: string, refused = false): AiDevModeDecision => ({ active: false, reason, refused, model: null, apiKey: null });
  if (read(env, "AI_DEV_MODE").toLowerCase() !== "true") {
    return off("AI_DEV_MODE is not set to true, so dev mode is off.");
  }
  if (isProductionEnvironment(env)) {
    return off("REFUSED: AI_DEV_MODE is set, but this is a production environment. Dev mode is ignored here.", true);
  }
  const apiKey = read(env, "GEMINI_DEV_API_KEY");
  if (!apiKey) return off("AI_DEV_MODE is true, but GEMINI_DEV_API_KEY is not set. Dev mode is off.");
  const model = read(env, "GEMINI_DEV_MODEL");
  if (!model) return off("AI_DEV_MODE is true, but GEMINI_DEV_MODEL is not set. Dev mode is off.");
  return { active: true, reason: "AI dev mode is on (Gemini free tier, development and testing only).", refused: false, model, apiKey };
}

/** The provider that dev mode adds to the medical chain, or null when dev mode is not active. */
export function buildAiDevModeProvider(env: EnvLike = process.env): MedicalAIProvider | null {
  const decision = decideAiDevMode(env);
  if (!decision.active || !decision.model || !decision.apiKey) return null;
  return {
    id: AI_DEV_MODE_PROVIDER_ID,
    name: `Gemini (${AI_DEV_MODE_MARKER})`,
    baseUrl: AI_DEV_MODE_BASE_URL,
    apiKey: decision.apiKey,
    model: decision.model,
    apiStyle: "openai",
    modelKey: decision.model,
    devMode: true,
  };
}

/** Safe diagnostic for the status endpoint: no key, no reason text. */
export function aiDevModeDiagnostic(env: EnvLike = process.env): { active: boolean; marker: string | null; model: string | null } {
  const decision = decideAiDevMode(env);
  return {
    active: decision.active,
    marker: decision.active ? AI_DEV_MODE_MARKER : null,
    model: decision.active ? decision.model : null,
  };
}

/**
 * Writes the startup status to the server log. Active dev mode gets a banner;
 * a refused production attempt gets an error line, so it cannot be missed.
 */
export function logAiDevModeAtStartup(env: EnvLike = process.env): AiDevModeDecision {
  const decision = decideAiDevMode(env);
  if (decision.refused) {
    console.error(`!!! ${AI_DEV_MODE_MARKER} REFUSED !!! ${decision.reason} The Gemini dev key is NOT used.`);
  } else if (decision.active) {
    console.warn([
      "",
      "==========================================================",
      `  ${AI_DEV_MODE_MARKER} IS ON`,
      "  AI answers may come from the Gemini free tier (development and testing only).",
      "  Do NOT use this with real student data. Switch to the medical model before launch.",
      "==========================================================",
      "",
    ].join("\n"));
  } else if (read(env, "AI_DEV_MODE").toLowerCase() === "true") {
    console.warn(`${AI_DEV_MODE_MARKER} not active: ${decision.reason}`);
  }
  return decision;
}
