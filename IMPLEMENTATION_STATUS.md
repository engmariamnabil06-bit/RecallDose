# RecallDose implementation status

Last reviewed: 2026-12-11  
Working branch: `feature/learning-engine-completion`  
Pull request: #4 — remains separate from `main`

## Implemented in this branch

### Learning experience
- Authenticated learner dashboard, profile editing, progress summaries, active weak spots, mistake review, daily dose and sign-out.
- Daily activity records and current streak calculation using `ACTIVITY_TIME_ZONE` (set to `Africa/Cairo` in the example environment).
- Rule-based Recall Twin using saved accuracy, repeated mistakes and time since activity. Its priority scores are heuristic study guidance, not validated probabilities or exam predictions.
- Persistent study notes and flashcards, with review ratings and next-review dates for spaced repetition.
- Egypt-only medical/health-science starter curriculum with seven faculty groups, Egyptian institution selection, year and specialty context. The university directory excludes foreign branch campuses. Subject mapping is not an official syllabus for any institution.
- Upload & OCR for PDF text extraction, image OCR in English, Arabic or both, and saved extracted text. Scanned-PDF OCR is not implemented; PDF extraction only reads selectable text.
- AI specialist tutor modes, subject-doctor mistake coaching, simulated oral exam and lecture-grounded answers with citations only where page/section markers exist. AI routes now require an explicitly allow-listed medical-model endpoint; a general Gemini key is not used for medical answers.
- External medical learning-resource directory. These are links to external resources, not imported or licensed RecallDose content.
- Admin question authoring/review queue. New authored questions remain drafts until source details, explanation and answer correctness are reviewed.
- Exam builder that selects up to 20 random active, approved questions for each new attempt, persists the selected set for resume, and retains skipped-question capture, per-question feedback, source provenance and subject-level analytics.
- 60-day trial record for new accounts and existing accounts that first open Membership. The essential FREE plan remains after trial expiry.
- Membership preview names Fawry Plus and Orange Wallet as planned payment routes. Checkout is disabled.

### Reliability and security work
- Server-side session revocation and HttpOnly session cookie.
- Password reset flow with expiring, signed, single-use tokens and generic public response to reduce account enumeration. Production email requires configured Resend credentials and a verified sender.
- Origin checking for state-changing requests, bounded in-memory request limiting on the advanced AI endpoint, and no-store response headers for its private AI output.
- AI credentials are server-only; the medical AI routes accept only MedGemma, Med42, BioMistral and Meditron model identifiers (technical allow-list only, not a safety certification). General-purpose Gemini/OpenAI endpoints are rejected for medical responses.
- Image OCR now honors the learner's selected English, Arabic or bilingual language.

## Verification completed
- Static source validation parsed 74 TypeScript/TSX files without syntax errors, confirmed relative source imports, and found balanced braces in all 16 CSS files.
- The full `npm run build` and server typecheck could not be completed in this workspace because the installed dependency tree is incomplete; rerun them after `npm ci` with Node.js 22.18.0 or later. The earlier green CI run predates the latest changes and must not be treated as verification of this edition.

## Not production-ready yet — external or high-risk blockers

1. **Database deployment:** review and apply the generated migrations to the intended Neon/PostgreSQL database, then run smoke tests. No live migration has been applied by this work.
2. **AI:** deploy a medical-tuned model endpoint, add `MEDICAL_AI_*` credentials and at least one medical-only fallback; test quotas, latency, model compatibility and clinical-education safety. See `MEDICAL_AI_SETUP.md`. No credentials are included in the repository.
3. **Private durable file storage:** uploads and extracted text currently use local disk. Configure private persistent object storage, per-user authorization, retention/deletion, backups and malware scanning before relying on uploaded lectures in production.
4. **Payments and entitlements:** Fawry Plus and Orange Wallet checkout, signed provider webhooks, idempotency, invoices, renewals, refunds and backend feature-entitlement enforcement are not implemented. Do not collect money or claim paid access is active.
5. **Email:** production password reset requires a verified domain and working email-provider credentials.
6. **Security/operations:** replace process-local rate limits with a shared store, add security headers and request-size/abuse monitoring, configure database backups/restore drills, and review logging and privacy retention.
7. **Testing:** add automated integration/E2E coverage for registration, login/logout, password recovery, profile, exam attempts, notes/cards, uploads and multi-user authorization. Browser/device testing is still required.
8. **Academic validation:** have qualified reviewers verify medical questions, explanations, citations and curriculum mapping. Generated practice is not an official exam or clinical reference.

## Academic resource directory — 2026-12-05

- Expanded the in-app Medical Question Resources directory with SimpleMed+, Elsevier ClinicalKey Student sample questions, Pathway to Medicine, MDnerd, DrSAQ, PYQPrep, EnterMedSchool.org, OpenStax Anatomy & Physiology (first edition), NCBI Bookshelf, PubMed Central and PubMed.
- These are external links and learning/reference destinations, not a bulk-imported question dataset. Their free access does not imply redistribution rights.
- OpenStax first-edition Anatomy & Physiology is CC BY 4.0; any adaptation must preserve attribution and identify changes. The second edition has a different CC BY-NC-SA license and is not treated as commercial-use content.
- EnterMedSchool.org's resource collection states non-commercial terms and attribution. Since RecallDose may offer paid plans, its content is link-out only unless separate written permission is obtained.
- Publisher and third-party question banks remain external practice only. The directory explicitly warns against scraping or reproducing protected questions.
- Question-bank approval remains internal admin review; no university affiliation, external academic certification or clinical validation is implied.

## Earlier baseline CI — 2026-12-05

- CI run [47542723339](https://github.com/engmariamnabil06-bit/RecallDose/actions/runs/47542723339) passed dependency installation, Prisma contract/migration validation, frontend production build, server TypeScript typecheck and source archive packaging on the earlier branch snapshot.
- That CI result predates this Egypt/medical-AI edition and is not verification of the current files.

## Important boundaries
- The 60-day trial is recorded, but feature-by-feature backend entitlement enforcement is not active.
- Prices, monthly/yearly limits and paid package quotas remain undecided.
- AI features return a setup message until a medical-model endpoint is deployed and configured; the legacy general-purpose Gemini key is intentionally ignored.
- The Oral Exam is a learning simulation, not an official viva.
- Lecture citations are only as reliable as extracted text and explicit source markers.
- Do not upload patient-identifiable information.
- The main branch has not been changed or merged by this branch's work.
