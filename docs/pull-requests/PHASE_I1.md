# Phase I1: API hardening, UNLOGGED rate-limit counters, configurable virus scanner, role-isolation and AI-outage tests

**Branch** `pr/phase-i1-hardening-api` → **base** `pr/phase-h2-staff-console`. About 490 changed lines.

## What
- **Rate limits on every route**: routes outside `/api/v1/auth` (health, readiness, webhooks, unknown paths) get an in-memory 300 a minute per IP; the authenticated API keeps its database limits.
- **Errors**: unexpected errors are logged by class and database code only (never the message or stack) and answered with `unavailable`; a final handler means nothing reaches Express's default stack printer.
- **Migration 023**: the rate-limit counters table is UNLOGGED. A counter update took about 37 ms waiting for a disk flush and serialised concurrent requests; now 3.9 ms. The rollback makes it logged again.
- **Virus scanner** address from `CLAMAV_HOST` and `CLAMAV_PORT` (Compose default `scanner:3310`; the scanner port is published on loopback for the host-run API, set by `scripts/run-api-host.ps1`).
- **Pillow 13.0.0** in the AI service (79 advisories in 12.0.0).
- **CI**: dependency review on pull requests (fails on high); the gate accepts it being skipped on pushes.
- **Tests**:
  - `member-isolation.integration.ts`: every customer and professional route for signed-out, customer, professional and staff callers, and on another person's real booking (259 checks; route list read from the routers);
  - `ai-outage.integration.ts`: real AI clients against a refused and a hanging AI service;
  - `staff-ops.integration.ts` checks the 023 rollback;
  - `scripts/upload-check.ts`: the real evidence path on the local stack (ClamAV, encrypted storage, AI-01 and AI-02 findings).
- **docs/SECURITY.md**: every control, its test, and what deployment must keep.

## Checks run
- `npm run typecheck`, `npm run lint`, `npm test` pass; AI tests 58/58 on Pillow 13; AI-01 tuning metrics unchanged.
- Integration, all 17 on a disposable PostGIS 16 → 17/17.
- `npm audit --audit-level=high` 0; `pip-audit` none after the upgrade; gitleaks over 166 commits: no leaks.
- `scripts/upload-check.ts` passed in 33 s with storage, scanner and AI running.

## Dev-database note
023 was applied with `scripts/run-api-host.ps1 -Migrate` (it changes only how counters are written).

🤖 Generated with [Claude Code](https://claude.com/claude-code)
