# SkillSetu 2.0 project state

Updated 2026-12-07 in Pune. Phase 0 audit refreshed against the full brief. The existing Phase 1 foundation at `19b549f` passed its local Windows checks on December 6. Hosted CI and main branch protection await a Git remote. Feature work is paused for the team's “go”.

## Product and decisions

- Launch in Pune. Visitors can browse, describe a problem and see explained matches. Booking requires sign-in. Support English, Hindi and Marathi UI and Hinglish problem descriptions.
- Keep the original bridge logo. Self-host approved photos with alt text and recorded rights. The iStock asset is excluded pending a licence. Use blue for customers, accessible orange for professionals and a warm light theme.
- Use npm workspaces, Next.js web, separate Vite staff app, Express API and Python FastAPI for advisory AI. PostgreSQL/PostGIS owns business records. Redis handles transient work. Store evidence privately. Keep providers behind adapters.
- Use first-party revocable sessions, Argon2id and CSRF protection. Staff require TOTP and server-side permissions. Human verification decisions require reasons and audit records. AI can abstain. Users can correct it.
- Keep booking status, travel stage and payment state separate. Enforce transitions in the API and database. Version platform pricing and snapshot the work and rules on the bill. Customers can dispute the bill. Allow one review per completed booking.
- Exclude Aadhaar numbers. Encrypt private evidence, authorize short-lived access and process evidence locally. Share location only with the active booking's customer, with consent and expiry. Fraud signals require human review.
- Use feature branches, conventional commits and a required `ci-gate`. Team A owns web/admin, B owns API/data/infra and C owns AI/evaluation. Review shared contracts together. Record executed tests and stop at every phase.

## Evidence and next step

- December 7 audit ran four v2 contract tests, nine legacy Node tests and two legacy AI tests. The legacy classifier scored 50/50 on its bundled examples. The v2 multilingual evaluation and all three staging journeys remain pending.
- The current legacy folder matches 63 of 64 files in the inventoried foundation archive. It contains a local credential file. The original MVP ZIP was unavailable for a fresh inspection. See `docs/PROJECT_AUDIT.md` for source-specific findings.
- Preserve the December 6 verification record in `docs/FOUNDATION_VERIFICATION.md`. See `docs/ARCHITECTURE_DECISIONS.md`, `docs/DOMAIN_AND_DATA_PLAN.md`, `docs/AI_AND_QUALITY_PLAN.md` and `docs/PHASE_PLAN.md` for the design and acceptance gates.
- Open inputs are the intended GitHub remote, original MVP ZIP for independent rechecking, photo rights, launch budget and providers, and owner/legal review of pricing, privacy, worker terms, refunds and tax.
- On “go”, review the existing Phase 1 foundation against the refreshed brief and close its remaining gates. Phase 2 requires its own confirmation. Progress by fully verified phase gates is 1 of 16 (6.25%).
