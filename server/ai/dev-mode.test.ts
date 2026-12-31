/**
 * Gating tests for AI development mode. Run with:
 *   node --import tsx --test server/ai/dev-mode.test.ts
 * No database, no network: every test uses a mocked environment.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  AI_DEV_MODE_BASE_URL,
  aiDevModeDiagnostic,
  buildAiDevModeProvider,
  decideAiDevMode,
} from "./dev-mode.js";
import { getMedicalAIProviders, isMedicalModelName } from "./providers.js";

const FAKE_KEY = "test-key-not-real-0000";
const devEnv = (extra: Record<string, string | undefined> = {}) => ({
  AI_DEV_MODE: "true",
  GEMINI_DEV_API_KEY: FAKE_KEY,
  GEMINI_DEV_MODEL: "test-free-model",
  ...extra,
});

/** Runs fn with process.env replaced by the given values, then restores it. */
function withEnv<T>(values: Record<string, string | undefined>, fn: () => T): T {
  const saved = { ...process.env };
  for (const key of Object.keys(process.env)) delete process.env[key];
  Object.assign(process.env, values);
  try {
    return fn();
  } finally {
    for (const key of Object.keys(process.env)) delete process.env[key];
    Object.assign(process.env, saved);
  }
}

test("dev mode is off by default", () => {
  const decision = decideAiDevMode({});
  assert.equal(decision.active, false);
  assert.equal(decision.refused, false);
  assert.equal(buildAiDevModeProvider({}), null);
});

test("only the exact value true turns dev mode on", () => {
  for (const value of ["yes", "1", "on", "TRUEISH", ""]) {
    assert.equal(decideAiDevMode(devEnv({ AI_DEV_MODE: value })).active, false, `value ${JSON.stringify(value)}`);
  }
  assert.equal(decideAiDevMode(devEnv({ AI_DEV_MODE: " True " })).active, true);
});

test("active outside production with key and model set", () => {
  const decision = decideAiDevMode(devEnv());
  assert.equal(decision.active, true);
  assert.equal(decision.refused, false);
  assert.equal(decision.model, "test-free-model");
});

test("refused when NODE_ENV is production, even with every variable set", () => {
  const decision = decideAiDevMode(devEnv({ NODE_ENV: "production" }));
  assert.equal(decision.active, false);
  assert.equal(decision.refused, true);
  assert.equal(buildAiDevModeProvider(devEnv({ NODE_ENV: "production" })), null);
});

test("refused when VERCEL_ENV is production", () => {
  const decision = decideAiDevMode(devEnv({ VERCEL_ENV: "production" }));
  assert.equal(decision.active, false);
  assert.equal(decision.refused, true);
});

test("preview or development environments are allowed", () => {
  assert.equal(decideAiDevMode(devEnv({ NODE_ENV: "development" })).active, true);
  assert.equal(decideAiDevMode(devEnv({ VERCEL_ENV: "preview" })).active, true);
});

test("missing key or model keeps dev mode off without refusing", () => {
  const noKey = decideAiDevMode(devEnv({ GEMINI_DEV_API_KEY: "" }));
  assert.equal(noKey.active, false);
  assert.equal(noKey.refused, false);
  const noModel = decideAiDevMode(devEnv({ GEMINI_DEV_MODEL: "   " }));
  assert.equal(noModel.active, false);
  assert.equal(noModel.refused, false);
});

test("the provider always uses the fixed Google host, never an environment URL", () => {
  const provider = buildAiDevModeProvider(devEnv({ GEMINI_DEV_BASE_URL: "https://evil.example/v1", MEDICAL_AI_BASE_URL: "https://evil.example" }));
  assert.ok(provider);
  assert.equal(provider.baseUrl, AI_DEV_MODE_BASE_URL);
  assert.equal(provider.baseUrl, "https://generativelanguage.googleapis.com/v1beta/openai");
  assert.equal(provider.apiStyle, "openai");
  assert.equal(provider.devMode, true);
  assert.match(provider.name, /AI DEV MODE/);
});

test("the diagnostic never contains the key or a reason text", () => {
  const diagnostic = aiDevModeDiagnostic(devEnv());
  assert.deepEqual(diagnostic, { active: true, marker: "AI DEV MODE", model: "test-free-model" });
  assert.ok(!JSON.stringify(aiDevModeDiagnostic(devEnv())).includes(FAKE_KEY));
  assert.deepEqual(aiDevModeDiagnostic({}), { active: false, marker: null, model: null });
});

test("the medical allowlist is unchanged: a general model name is still refused", () => {
  assert.equal(isMedicalModelName("test-free-model"), false);
  assert.equal(isMedicalModelName("gemini-2.5-flash"), false);
  assert.equal(isMedicalModelName("google/medgemma-2-4b-it"), true);
  assert.equal(isMedicalModelName("Meditron-7B"), true);
});

test("medical chain: dev provider comes first, real providers keep the allowlist", () => {
  withEnv(devEnv({ MEDICAL_AI_ENABLED: "on", MEDICAL_AI_BASE_URL: "https://medical.example/v1", MEDICAL_AI_API_KEY: "medical-test-key", MEDICAL_AI_MODEL: "gemini-2.5-flash" }), () => {
    const providers = getMedicalAIProviders();
    assert.equal(providers.length, 1, "a non-medical model must not enter the medical chain");
    assert.equal(providers[0].devMode, true);
  });
  withEnv({ MEDICAL_AI_ENABLED: "on", MEDICAL_AI_BASE_URL: "https://medical.example/v1", MEDICAL_AI_API_KEY: "medical-test-key", MEDICAL_AI_MODEL: "google/medgemma-2-4b-it" }, () => {
    const providers = getMedicalAIProviders();
    assert.equal(providers.length, 1);
    assert.equal(providers[0].devMode, undefined);
    assert.equal(providers[0].model, "google/medgemma-2-4b-it");
  });
});

test("medical chain: nothing is added in production even when the flag is set", () => {
  withEnv(devEnv({ NODE_ENV: "production" }), () => {
    assert.deepEqual(getMedicalAIProviders(), []);
  });
});

test("medical chain: dev provider works without MEDICAL_AI_ENABLED", () => {
  withEnv(devEnv(), () => {
    const providers = getMedicalAIProviders();
    assert.equal(providers.length, 1);
    assert.equal(providers[0].devMode, true);
  });
});
