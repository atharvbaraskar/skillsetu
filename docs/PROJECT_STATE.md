# SkillSetu 2.0 project state

Phases 0 through 3 are integrated. PR #22 delivered the foundation. PR #32 delivered 69 verified public pages in three languages and included the Phase 3 changes.

Phase 3 was separately approved. PR #33 merged into the Phase 2 branch. The reviewed PR #32 then merged into main at 23d3275 with a file tree identical to the verified Phase 3 commit acf57f4. Customer and professional registration, email and phone verification, password reset, revocable sessions and staff TOTP are implemented locally. OTP delivery uses a private development mailbox. Staff accounts require the provisioning CLI.

The local migration ran after a v2 backup. Seven Compose services became healthy and API readiness returned HTTP 200. A disposable PostgreSQL 16/PostGIS server passed the identity integration scenario, the preserving rollback and an actual restore of the pre-migration backup. Six Windows browser tests passed. All seven SkillSetu CI jobs also passed on main at 847d50d after the Node type-definition update. See TEST_REPORT.md, PHASE_3_AUTH.md and SYS-02 in VISION_TRACEABILITY.md.

Use MASTER_REQUIREMENTS.md and VISION_TRACEABILITY.md for scope. Staff make verification decisions. Platform billing stays separate from estimates. No core AI module has completed evaluation (0/5), and no staging journey has completed acceptance (0/10).

Phase 4 is in PR #35 on feat/phase-4-professional-onboarding. The professional wizard supports saved drafts, skill-specific private evidence, consent, submission and resubmission after an information request. The disposable PostGIS identity and onboarding suites passed locally. Chromium verified a real local submission, authenticated download and denial of anonymous object access using ClamAV and MinIO. Evidence is encrypted in private object storage after malware scanning. The first-party submission queues screening work and grants no skill approval.

The next phase requiring approval is Phase 5, the staff verification queue and human decisions. Production retention, legal review and staging acceptance remain open.
