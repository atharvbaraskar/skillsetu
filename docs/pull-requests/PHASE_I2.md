# Phase I2: CSP and security headers, PWA, translated booking history, phone layouts, page sweep, lifecycle and performance checks, docs

**Branch** `pr/phase-i2-hardening-web` → **base** `pr/phase-i1-hardening-api`. About 1,290 changed lines (468 of them the lockfile for autocannon).

## What
- **Web headers** (`apps/web/security-headers.ts`): CSP with Razorpay and OpenStreetMap as the only outside hosts, `frame-ancestors 'none'`, nosniff, referrer policy, Permissions-Policy, COOP, HSTS; a year's cache for fonts and brand images. The pages stay statically generated, so scripts allow Next's inline bootstrap instead of a nonce (decision recorded).
- **Staff console headers** for `vite preview`: `script-src 'self'`, no referrer, `noindex`.
- **PWA**: complete manifest with shortcuts; a designed three-language offline page with Try again for every SkillSetu page; old caches cleared; nothing personal cached.
- **Booking history** in Hindi and Marathi for every event the API writes, with a unit test that scans the API.
- **Images**: header mark 68 KB → 20.5 KB; icons recompressed.
- **Staff console on phones**: wrapping button rows; audit entries as cards.
- **Tests**: `sweep` (142 pages: headers, CSP violations, 390 px, axe, screenshots), `worker-lifecycle`, `pwa`, `ai-outage`; specs share one staff session; the public spec's sitemap count is derived from the content files; `scripts/perf.mjs` (autocannon).
- **Docs**: PROJECT_STATE, TEST_REPORT, VISION_TRACEABILITY (SYS-03), PRODUCT_BLUEPRINT decisions, DEMO_SCRIPT, AI_EVALUATION_REPORT, SESSION_LOG.

## Checks run
- Stack suite: 49 passed, 2 skipped (run separately and passing: lifecycle with the scanner, AI outage with the AI stopped), `otp` 2/2 after the sign-up window. Public suite 5/5. Sweep 3/3. PWA 1/1 with no installability errors.
- `node scripts/perf.mjs` (10 connections, 20 s): p97.5 75, 87 and 112 ms for matching (anonymous, signed in) and the bookings list; target 300 ms.
- Web `next build` and admin `vite build` pass.

🤖 Generated with [Claude Code](https://claude.com/claude-code)
