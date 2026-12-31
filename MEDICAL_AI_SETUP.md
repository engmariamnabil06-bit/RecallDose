# RecallDose — medical-only AI setup

RecallDose intentionally does not send medical learning prompts to general-purpose Gemini, OpenAI or free model routers. Medical model endpoints must be deployed and configured server-side before AI answers are enabled.

## Primary candidate: MedGemma 2

MedGemma 2 is Google's medical-tuned open model family. It has an E4B multimodal version and a 26B MoE server-oriented version. The E4B variant accepts text, images and audio; the 26B variant accepts text and images. Review the official model card, license/terms, evaluation notes, and hardware requirements before selecting a deployment. The model is not clinical-grade and needs application-specific validation. Google explicitly states that adapted MedGemma systems require validation and improvement before production deployment.

Official resources:
- https://developers.google.com/health-ai-developer-foundations/medgemma/
- https://developers.google.com/health-ai-developer-foundations/medgemma/model-card
- Egyptian accredited institutions (State Information Service, updated 17 July 2026): https://sis.gov.eg/en/egyptians-abroad-portal/education/university-education/updated-list-of-accredited-higher-education-institutions/

## Configure a deployed OpenAI-compatible medical endpoint

Deploy the model through a managed model endpoint or a private inference server that exposes `/chat/completions`. Then set:

```env
MEDICAL_AI_BASE_URL=https://YOUR-MEDICAL-MODEL-ENDPOINT/v1
MEDICAL_AI_API_KEY=YOUR_SERVER_SIDE_KEY
MEDICAL_AI_MODEL=google/medgemma-2-4b-it
MEDICAL_AI_LABEL=MedGemma 2 E4B
```

The exact model ID and endpoint path are determined by the hosting provider. Do not copy the example ID unless that is the ID exposed by your deployment. Never put keys in `VITE_` variables or commit `.env`.

Optional failover models use:

```env
MEDICAL_AI_FALLBACK_1_BASE_URL=
MEDICAL_AI_FALLBACK_1_API_KEY=
MEDICAL_AI_FALLBACK_1_MODEL=
MEDICAL_AI_FALLBACK_1_LABEL=Med42 medical fallback
```

Only model IDs containing one of the explicitly allowlisted families — MedGemma, Med42, BioMistral or Meditron — are accepted. This is a technical allow-list, not a safety certification or endorsement of every checkpoint. Review each model card, license, intended-use statement and safety advisory before selecting a build; some research models explicitly warn against production medical use. Legacy Gemini and generic free-router keys are intentionally ignored by the AI endpoints. Until at least one approved endpoint is configured, the AI UI reports that model setup is required rather than silently using a non-medical model.

## RecallDose Medical Brain

`server/ai/medical-brain.ts` supplies a deterministic instruction layer for teaching structure, lecture boundaries, source honesty, educational question quality, uncertainty and clinical safety. It is not a newly trained AI model, fine-tune, retrieval database or expert review system. A private RecallDose model would require a documented dataset, rights to use it, domain-expert curation, training/fine-tuning infrastructure, evaluation sets, clinical safety review and continuous monitoring. Do not train on identifiable patient records.

## Voice

The current UI offers browser/device speech recognition for dictation and speech synthesis for reading responses in English or Egyptian Arabic where the browser supports them. This is a voice interface, not a separate voice AI model. A dedicated medical speech recognizer such as MedASR may be deployed behind `MEDICAL_ASR_*` configuration in a later integration; it is not called by the current endpoint yet. The MedGemma 2 E4B variant also documents medical audio input, unlike the 26B version.

Browser speech services may process audio outside the RecallDose server depending on the browser and operating system. Warn learners not to dictate patient names or identifying details.

## Validation gates before enabling paid access

1. Benchmark medical factuality, hallucinations, drug names, dose handling, bilingual Egyptian Arabic/English, and lecture-faithfulness on a clinician-reviewed test set.
2. Test refusal and escalation behavior for patient-specific diagnosis and treatment requests.
3. Validate source retrieval/citations against authorized current references; the deterministic prompt layer alone is not retrieval-augmented generation.
4. Measure endpoint latency, concurrency, token costs, quotas, timeout, fallback and provider outage behavior.
5. Conduct security, privacy, retention, licensing and legal review before production or paid launch.

RecallDose is an educational product, not a clinical decision system. Every generated answer must be checked against current trusted course sources.

## AI development mode (dev and test only)

For building and testing on your own machine, you can let the Gemini free tier answer AI features while the medical model is not yet available. It is off by default and is ignored on any production host (`NODE_ENV=production` or `VERCEL_ENV=production`). Answers still go through the Medical Brain teaching and safety layer. The medical allowlist is unchanged.

1. Create a free key in Google AI Studio at https://aistudio.google.com (sign in, then get an API key). Choose a model name from the model list shown for your key.
2. Set these three variables in your local `.env` file (or on a test host only):

```env
AI_DEV_MODE=true
GEMINI_DEV_API_KEY=paste_the_key_here
GEMINI_DEV_MODEL=the_model_name_you_chose
```

3. Restart the API. The server log shows a `AI DEV MODE IS ON` banner at startup. `GET /api/ai/status` returns `devMode.active: true` while it is on.
4. Never paste the key into chat, tickets or screenshots, and never put it behind a `VITE_` name.

Privacy caveat: free-tier content may be used by Google to improve its products. Use dev mode only with test or invented content. Never use real student data, lecture files with private information, or anything identifying a patient.

Before real students use the tutor, turn dev mode off (remove `AI_DEV_MODE` or set it to `false`), and configure the hosted MedGemma endpoint with `MEDICAL_AI_BASE_URL`, `MEDICAL_AI_API_KEY`, `MEDICAL_AI_MODEL` and `MEDICAL_AI_ENABLED=on`, as described above. Then check `GET /api/ai/status` shows the medical model and `devMode.active: false`.

Run the gating tests with: `node --import tsx --test server/ai/dev-mode.test.ts`
