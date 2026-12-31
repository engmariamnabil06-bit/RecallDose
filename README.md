# RecallDose

A medical and health-science learning workspace with active recall, exam practice, lecture tools, membership tiers and AI-assisted study.

## Run locally

Use **Node.js 22.18.0 or later** (required by the Prisma CLI version in this project).

1. Install dependencies:

   ```bash
   npm ci
   ```

2. Keep your local `.env` file in the project root. It should contain your own database connection and server-side AI settings. Never commit `.env` or expose API keys through `VITE_*` variables.

3. Start the API in one terminal:

   ```bash
   npm run server
   ```

4. Start the frontend in a second terminal:

   ```bash
   npm run dev
   ```

The development API defaults to `http://localhost:5000`; Vite serves the frontend at its local development URL.

## AI configuration

- Medical answers use a strict medical-model allowlist: MedGemma, Med42, BioMistral and Meditron. The allow-list does not certify a checkpoint as clinically safe.
- Configure the primary endpoint with `MEDICAL_AI_BASE_URL`, `MEDICAL_AI_API_KEY`, and `MEDICAL_AI_MODEL`.
- Optional medical-only failover endpoints use `MEDICAL_AI_FALLBACK_1_*` through `MEDICAL_AI_FALLBACK_3_*` (slots 4 and 5 are also supported).
- Legacy general-purpose Gemini/OpenAI/free-router settings are deliberately not used for medical answers.
- For local development and testing only, an opt-in AI development mode can use the Gemini free tier (`AI_DEV_MODE`, `GEMINI_DEV_API_KEY`, `GEMINI_DEV_MODEL`). It is refused in production. See `MEDICAL_AI_SETUP.md`.
- RecallDose Medical Brain is a deterministic teaching, source-handling and safety layer above the configured model. It is not a separately trained foundation model, medical knowledge base, or clinical-grade system. See `MEDICAL_AI_SETUP.md`.

## Egyptian medical directory

The curriculum explorer is restricted to seven Egypt-focused medical/health faculty groups: Medicine, Dentistry, Pharmacy, Physical Therapy, Nursing, Veterinary Medicine and Applied Health Sciences Technology. Medical laboratory, radiology, anesthesia and similar pathways are represented as tracks within the applied-health-sciences faculty rather than standalone colleges by default. The university directory is based on the [Egyptian State Information Service accredited-institutions list](https://sis.gov.eg/en/egyptians-abroad-portal/education/university-education/updated-list-of-accredited-higher-education-institutions/) updated 17 July 2026; foreign university branch campuses are excluded. Subject maps are starter guides, not official university syllabi. Institution offerings and course sequence must be checked against each Egyptian university's current faculty regulations.

## Study files

The current upload implementation supports text-based PDF extraction, image OCR (English and Arabic), and TXT/MD files. A scanned PDF without selectable text should be supplied as clear page images for OCR. The current local-disk upload store is suitable for local development only; production needs private durable object storage and access controls.

## Membership and payments

The product presents Free, Student Plus and Pro plan definitions. The 60-day trial transitions to a continuing essential Free workspace. Paid prices and usage allowances remain unpublished until operating costs and limits are measured. Fawry Plus and Orange Wallet are displayed as planned methods only; checkout, payment collection and payment webhooks are not enabled.

## Exam selection

Each newly started exam attempt selects up to 20 random active, approved questions matching that exam's subject and topic filters. The selected question set is saved with the attempt so a learner can resume the same attempt without changing its questions.

## Safety and database notes

- Do not use this product for diagnosis, prescribing or patient-specific treatment.
- Verify extracted lecture text and AI-generated learning material against trusted current course references.
- Do not run destructive database resets against a database containing real user data.
