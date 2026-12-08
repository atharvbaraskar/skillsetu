# SkillSetu 2.0 project state

## 9 December 2026 — UI alignment and working marketplace (feat/phase-5-staff-verification working tree)

The web and staff apps now use the Review-2 prototype's design (teal and cream, Manrope and DM Sans), shared through `packages/ui` (`skillsetu.css`, `kit.tsx`, `icons.tsx`, `api.ts`). The phases 3 and 4 identity, onboarding and verification APIs were kept unchanged. A marketplace slice was added around them to match the Phase-I report (FR-05 to FR-10, FR-17, FR-19, FR-22, FR-23, FR-25 to FR-31, FR-36, FR-37, FR-39 and FR-40):

- **AI-03**: multilingual problem-to-trade service (`services/ai`) with safety guidance and fallback to manual trade selection.
- **Matching**: explainable `match-v1` ranking over human-approved, skill-specific eligibility only.
- **Bookings**: a database-enforced state machine (Requested, Accepted, Declined, InProgress, Completed, Closed, Cancelled, Disputed), a double-booking guard, idempotent creation, a 4-digit start code at the door, extra work that needs customer approval, an itemised bill, cash or simulated UPI payment, one review per paid job and staff dispute resolution.
- **Professional workspace**: summary, jobs and service profile.
- **Staff console**: TOTP sign-in, overview, verification queue and decisions, bookings and directory.
- **Migration 004** (`marketplace` schema) with a preserving rollback, plus a development-only demo seed and mailbox.

**Verified in a Linux container on PostgreSQL 16 and PostGIS 3:**

- lint (0 warnings), type checks, unit tests (API 5, AI 12), both existing PostGIS integration suites
- the 14-step marketplace flow (`tests/marketplace/flow.mjs`)
- 5 public Playwright tests, including axe on 8 pages
- 2 staff preview tests
- Next and Vite production builds

Not yet verified on the Windows Docker stack. Payments are simulated; no gateway is connected. AI-01, AI-02, AI-04 and live tracking are not implemented. See DEMO_SCRIPT.md for how to run it.

## Earlier record

Phases 0 through 3 are integrated. PR #22 delivered the foundation. PR #32 delivered 69 verified public pages in three languages and included the Phase 3 changes.

Phase 3 was separately approved. PR #33 merged into the Phase 2 branch. The reviewed PR #32 then merged into main at 23d3275 with a file tree identical to the verified Phase 3 commit acf57f4. Customer and professional registration, email and phone verification, password reset, revocable sessions and staff TOTP are implemented locally. OTP delivery uses a private development mailbox. Staff accounts require the provisioning CLI.

The local migration ran after a v2 backup. Seven Compose services became healthy and API readiness returned HTTP 200. A disposable PostgreSQL 16/PostGIS server passed the identity integration scenario, the preserving rollback and an actual restore of the pre-migration backup. Six Windows browser tests passed. All seven SkillSetu CI jobs also passed on main at 847d50d after the Node type-definition update. See TEST_REPORT.md, PHASE_3_AUTH.md and SYS-02 in VISION_TRACEABILITY.md.

Use MASTER_REQUIREMENTS.md and VISION_TRACEABILITY.md for scope. Staff make verification decisions. Platform billing stays separate from estimates. No core AI module has completed evaluation (0/5), and no staging journey has completed acceptance (0/10).

Phase 4 is in PR #35 on feat/phase-4-professional-onboarding. The professional wizard supports saved drafts, skill-specific private evidence, consent, submission and resubmission after an information request. The disposable PostGIS identity and onboarding suites passed locally. Chromium verified a real local submission, authenticated download and denial of anonymous object access using ClamAV and MinIO. Evidence is encrypted in private object storage after malware scanning. The first-party submission queues screening work and grants no skill approval.

The next phase requiring approval is Phase 5, the staff verification queue and human decisions. Production retention, legal review and staging acceptance remain open.
