# RecallDose — production readiness

Reviewed: 2026-12-05  
Working branch: `feature/learning-engine-completion`
Update (2026-12-31): the hardening changes were made on `hyv/recalldose-hardening` and opened as a pull request against `main`.

## Current product scope

RecallDose includes a multi-program medical/health-science starter curriculum, a learner dashboard, progress and weak-spot tracking, a transparent rule-based Recall Twin, daily study tasks, an exam simulator and builder, an unresolved-mistake bank, persisted notes and flashcards, lecture upload/OCR, specialist AI tutoring, simulated oral exams and lecture-grounded Q&A.

The curriculum is a starter taxonomy, not a complete or officially endorsed syllabus for every university. The persistent question bank currently supports single-choice, multiple-choice and true/false questions. Matching, essays and written-answer rubrics may be used in generated practice but are not yet a fully persisted and reviewed exam-bank workflow.

## Membership and payments

The public plans page presents three clear tiers: Free, Student Plus and Pro. New accounts retain the 60-day trial; the Free tier remains available afterward. Paid plan prices and quotas are intentionally not fabricated: they must be finalized against verified hosting, storage and AI-provider costs before checkout opens. The page clearly labels paid plans as unavailable until payment onboarding and server-side entitlement enforcement are complete.

- New accounts receive a recorded **60-day all-features trial**.
- Existing accounts receive the 60-day trial the first time they open Membership if they do not already have a subscription record.
- After trial expiry, the account is represented as **FREE**; essential free learning access is intended to remain.
- Planned Egypt payment methods: **Fawry Plus** and **Orange Wallet**.
- Prices, quotas and monthly/yearly billing terms remain undecided.
- **Checkout is disabled.** No payment details are collected, no money is taken and no paid subscription is activated.
- Backend feature entitlement enforcement is not active yet. The trial record is not proof that every feature is currently gated or unlocked by plan.

Before enabling payments:
1. Complete merchant onboarding and confirm the official provider integration contract, fees, settlement, refunds and support process.
2. Add payment attempts, invoice records, webhook-event storage and idempotency keys.
3. Verify signed server-to-server webhooks; never trust a browser redirect or uploaded screenshot as payment confirmation.
4. Enforce FREE/PLUS/PRO entitlements on the server, including AI and upload quotas.
5. Add billing history, renewal, cancellation, grace period, refund and chargeback handling.
6. Publish prices and clear renewal/cancellation/refund terms.
7. Test success, pending, failure, duplicate, delayed and refunded payment events in sandbox.

Never request or store a wallet PIN, OTP or personal banking password in RecallDose.

## AI provider setup

Provider credentials must be configured only in the backend host environment. Never use frontend `VITE_*` variables for secrets.

- Primary medical model: `MEDICAL_AI_API_KEY`, `MEDICAL_AI_BASE_URL`, `MEDICAL_AI_MODEL`.
- Medical-only fallback providers: `MEDICAL_AI_FALLBACK_1_*` through `MEDICAL_AI_FALLBACK_5_*`.
- Accepted model families are MedGemma, Med42, BioMistral and Meditron; general-purpose Gemini/OpenAI/free-router model IDs are rejected. This allow-list is not medical-safety certification: each checkpoint, its license and intended use must be assessed and the adapted study application must pass clinician-reviewed evaluation.
- Each configured endpoint must expose an OpenAI-compatible `/chat/completions` endpoint.
- No real API credentials are committed. AI behavior cannot be fully tested until a medical model is deployed and configured.
- See `MEDICAL_AI_SETUP.md` for model hosting, voice and medical-validation requirements.

## Uploaded files and OCR

- PDF upload currently extracts selectable text only; scanned PDFs require a future page-rendering OCR pipeline.
- Image OCR supports English, Arabic or bilingual mode.
- OCR output must be checked against the original, especially drug names, doses, symbols, tables and diagrams.
- Uploaded files and extracted text currently live on local disk. This is not durable on ephemeral hosting.
- Before production, configure private object storage, per-user authorization, encryption/access controls, malware scanning, retention/deletion, backups and restore tests.
- Do not upload patient-identifiable information or confidential clinical records.

## Academic trust

- Admin-authored questions remain drafts until reviewed and approved with source details and an explanation.
- Display source/review provenance where available. Internal admin review is not external university certification.
- Generated exam questions are simulations. Never label them as authentic Assiut University or other university past papers unless a permitted source has been supplied and independently verified.
- Obtain permission for imported resources and preserve source/license information. External resource links do not imply affiliation or permission to copy their content.
- Qualified reviewers must validate medical content before it is promoted as trusted learning material.

## Required launch checks

- Review the full migration graph, apply migrations to the intended database only after explicit deployment approval, and verify schema compatibility.
- Configure production HTTPS origins, secure cookies, password-reset secret, verified email sender, AI keys and durable file storage. The reset secret is required in every environment (at least 32 characters, no fallback).
- Replace process-local rate limiting with a shared store and add security headers, monitoring and abuse controls.
- Test account isolation and authorization across users, especially notes, cards, uploads, mistakes, exams and AI context.
- Add integration and browser E2E tests for signup, login/logout, password reset, study flows, exam scoring, OCR, AI fallback and trial expiry. Unit tests for the reset-token helpers now run with `npm test`.
- Back up the database and files and perform a restore drill.
- Test responsive layouts and accessibility on mobile and desktop.

## Branding and product presentation

- Creator credit links to Mariam Nabil Awad's portfolio: https://mariamnabilawad.vercel.app/
- The creator credit is consistent across the landing footer, login, registration and plans pages.
- The plans page describes current non-AI study benefits and marks AI study assistance as forthcoming rather than advertising inactive functionality.

## Release status

The feature branch remains separate from `main`. The earlier CI run [47542723339](https://github.com/engmariamnabil06-bit/RecallDose/actions/runs/47542723339) passed on an earlier snapshot, but it predates the Egypt/medical-AI edition. The current workspace received static syntax/import/CSS checks; a full dependency-backed production build and server typecheck still need to run after `npm ci` on Node.js 22.18.0 or later.

Update (2026-12-31): on Node 22, `npm ci`, the frontend build, the server typecheck and the API compile (`tsc -p tsconfig.api.json`) passed in the hardening pass. `prisma contract emit` and `prisma migration check` do not run: the project uses @prisma/orm-toolchain and @prisma/orm-framework 8.0.0-rc.14 while the `prisma` CLI resolves 8.0.1, and the CLI refuses mixed copies. The pins were not changed in that pass. The latest CI run on `main` fails at the same Prisma step, and the new isolation CI job stops at its migration step until this is resolved. No production database migration, medical-model deployment, merchant onboarding, payment activation or deployment has been performed here.
