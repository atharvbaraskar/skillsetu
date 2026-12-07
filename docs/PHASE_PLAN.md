# Development phases and acceptance gates
A = web/admin UX; B = API/DB/infra/CI; C = AI. Cross-team API contract review and testing required. Branch names below are proposed; no remote access. Each phase stops for explicit confirmation. No phase can be marked green on unrun tests.

| Phase / branch suffix | Owner | Deliverable / acceptance gate |
|---|---|---|
| 0 audit | A+B+C | Audit, ADRs, risk/asset register, state, roadmap; user approves before code |
| 1 repo-foundation | B+A+C | Monorepo, pinned lockfiles, shared contracts, design tokens, Compose, health, env templates, change-aware CI, baseline lint/type/test/build/container/security checks |
| 2 public-web | A+B | All public pages, trade/coverage guides, help/CMS read path, localized SEO/PWA, policy drafts, no unlicensed photos; browser/axe tests |
| 3 auth-data | B+A | New DB migrations, PostGIS, sessions, email+phone OTP adapters, roles, admin TOTP, seed, logs/readiness; auth abuse/negative tests and restore-safe migrations |
| 4 professional-onboarding | A+B+C | Draft/resubmit, skills/coverage/availability, consent, private ID/photo/video evidence, scan/storage; cross-role isolation tests |
| 5 admin-verification | A+B+C | Separate console, four staff roles, TOTP, evidence queue/advisory, reason-required audited decisions; role matrix |
| 6 brain-v1 | C+B | Problem understanding, strict schemas, manual correction/fallback, 300+ cases and baseline vs upgrade metrics; privacy and timeout tests |
| 7 customer-matching | A+B+C | Visitor problem wizard, optional photo path, address/location, eligible explainable ranking and profile/compare; corrected category tests |
| 8 booking-dispatch | B+A | Signed-in bookings, exact statuses, slot constraints, response timeout/dispatch, cancel/reschedule, worker dashboard; concurrency/idempotency tests |
| 9 realtime-comms | B+A+C | Scoped location, stage timeline, consent, ETA, simulate travel, messages/phone masking, preferences + notifications; access/revoke tests |
| 10 billing-payments | B+A | Versioned rules, completion work items, itemized bill, invoice PDF, test Razorpay, refund/ledger/reconciliation; replay and monetary accuracy tests |
| 11 trust-support | C+B+A | Reviews, cold-start trust, disputes, tickets, earnings/reviews; completed-only one-review and human-resolution tests |
| 12 operations-ai | A+B+C | Document/video/fraud/estimate/support/ETA modules complete where not already delivered, analytics, content/templates, feature flags, AI monitoring; advisory/fairness tests |
| 13 hardening | A+B+C | ASVS threat review, scanning, WCAG, load/perf, retention/export/delete, backup/restore and failure recovery; measured evidence |
| 14 deployment | B+A+C | Vendor/cost comparison, staging then approved production, DNS/TLS/secrets, test-mode E2E, rollback/runbooks/alerts; human launch approvals |
| 15 handover | A+B+C | Complete SRS traceability, C4/ER/sequence diagrams, OpenAPI, model cards, user guides, test report, 10-min demo, limits and launch checklist |

## Planned site architecture
Public: home, how it works, services index and trade pages, coverage, safety, professional benefits, about, contact/support/help/FAQ, guides/blog, privacy/terms/cancellation/refund/community/cookies, 404/500, sitemap/robots/Open Graph/structured data. Customer: authentication, problem wizard and corrections, addresses, results/compare/profile, slots/book, timeline/map/ETA, arrival code, messages, cancel/reschedule, bill/pay/invoice, review/dispute, history/notifications/support/profile/data export/delete. Professional: join wizard with draft/consent/evidence, verification status/reasons/resubmit, online, timed requests, schedule/calendar, stage/location, work completion, earnings/ledger, trust/reviews, notifications/profile/support. Staff: separate app, no public signup or public link, mandatory 2FA, verification/evidence, fraud/disputes, users/suspension, trades/skills/rules, bookings/payment/refunds/payouts, tickets/content/templates, analytics/AI monitoring/audit/flags. Unimplemented routes never pretend functionality; hide or label coming soon.

## Phase 1 proposed repository tree
apps/web, apps/admin, services/api, services/ai, services/jobs, packages/contracts, packages/ui, packages/config, packages/i18n, infra/compose, infra/migrations, docs, tests/e2e, tests/load, .github/workflows. Exact package versions and OS support established at phase 1. No code scaffolding until approval.

## Launch dependencies
Owner: domain, sender/phone verification and India SMS registration as applicable, Razorpay account/KYC and test/live separation, photo rights, legal/privacy/refund/worker terms and tax review, pricing configuration, production credentials and budget. Dev fake providers allow local testing without these. Phase 14 researches current provider pricing and regional support; no unverified cost estimates at Phase 0.

## December 7 checkpoint

The updated brief restarts review at Phase 0. On team approval, reconcile the existing Phase 1 commit 19b549f with the remaining foundation items listed in PROJECT_AUDIT.md. Keep each subsequent phase behind its own approval. Track progress by accepted gates out of 16. Count the local Phase 1 checks as evidence while remote verification is pending.

## Presentation-aligned sequencing

Phase 1 review is active. Use [the implementation plan](IMPLEMENTATION_PLAN.md) to schedule the five research modules across the existing sixteen gates. Use [vision traceability](VISION_TRACEABILITY.md) for the slide numbers, owners, records, proposed APIs and evidence. Phase 2 begins only after the foundation checkpoint is approved.
