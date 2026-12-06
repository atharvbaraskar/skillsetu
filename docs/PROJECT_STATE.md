# SkillSetu 2.0 — PROJECT_STATE
Date: 2026-12-06
Specification: latest 17-section master prompt (Pasted text(1).txt); supersedes earlier implementation direction. Phase 0 audit/planning only. No feature code written.

## Decisions
- Greenfield TypeScript web/admin/API and Python AI, preserving only approved visual assets; legacy code is reference only. Keep legacy installation/data unchanged. New workspace and isolated database/volumes/ports; no destructive reset or import without explicit approval and tested restore.
- Next.js web/PWA, Vite React staff app, Express REST /api/v1 + Zod/OpenAPI, PostgreSQL 16 + PostGIS, Redis/BullMQ, Socket.IO, private S3-compatible storage, FastAPI/Pydantic, provider adapters. Pin versions and confirm compatibility in Phase 1.
- Blue customer, orange worker, warm light UI; English/Hindi/Marathi; Hinglish problem text. No external image hotlinks; iStock prohibited pending licence. Logo retained, other photo rights documented before public release.
- Visitors browse and see matches; sign-in required for booking. Staff separate domain and mandatory TOTP; role/permission and ownership checks server-side. Argon2id, secure cookie sessions with CSRF protection; local fake providers explicit and disabled in production.
- Booking statuses exactly Requested, Accepted, Declined, Scheduled, InProgress, Completed, Cancelled, Disputed, Closed. Travel stages separate. Verification statuses exactly Draft, Submitted, UnderReview, AdditionalInformationRequired, Approved, Rejected. Human decisions with mandatory reason, audit. Platform-calculated versioned bill after completion, estimates informational, customer can dispute but does not set/approve final price.
- No Aadhaar numbers, evidence private and encrypted, signed short-lived role-checked URLs, no evidence to third-party AI. Active booking only location sharing with consent and expiry. Fraud AI advisory, never automatic sanctions. One review per completed booking.
- Nine AI modules, stable advisory/abstention contract, deterministic baseline, optional upgrades with measured comparison; 300+ labelled examples, top-1/top-3, urgency F1, abstention and latency.
- Feature branch/PR, required ci-gate, no direct main pushes; phase gate and user confirmation before next phase. Team A web/admin, B API/DB/infra, C AI; shared contract reviews.

## Evidence and state
- Inspected three source archives (22, 35, 64 files) and Git bundle refs; all archive entries readable. Latest baseline tests executed in isolated temporary directory: backend 8/8, AI 2/2 with 50/50 authored examples, web static 1/1. User previously reported running homepage and services; live repository, GitHub settings, build logs and migration/audit output not independently verified. No current new-system tests exist.
- Phase 0 planning delivered; Phase 1–15 not started. 1/16 planned phase deliverables = 6.25% phase-count progress (not effort-weighted or production functionality). New-system feature implementation 0%; launch readiness unverified.
- Blockers/open items: remote pipeline repo not supplied; live database and local modifications not accessible; licence of non-logo photos unclear; production vendor/account choices, domain, SMS registration, Razorpay KYC, legal review, payment/tax rules remain; no real external credentials required for Phase 1. Exact pricing rules to be configured with owner and finance/legal review in Phase 10; no invented production fees.
- Proposed Phase 0 branch feat/phase-0-audit; proposed commit docs: audit legacy SkillSetu and plan v2 architecture. Not created on user's remote; no push or PR.

## Next step
Wait for user to say "go". Phase 1: establish isolated monorepo, dependency locks, shared contracts, design tokens, basic CI including change detection and always-reporting gate, env templates, service skeletons and local infrastructure. Do not start Phase 2 until Phase 1 tests and CI pass and user confirms.
