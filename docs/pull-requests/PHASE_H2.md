# Phase H2: staff console by role, people, physical checks, catalogue, analytics and audit pages; e2e; docs

**Branch** `pr/phase-h2-staff-console` → **base** `pr/phase-h1-staff-api`. About 1,220 changed lines.

## What
- **Menu by role**: the console reads `/staff/permissions` and shows only the pages the API allows; a page outside the role shows a plain explanation. The menu is its own row under the top bar and scrolls sideways on phones (it used to disappear at 390 px).
- **Customers and Professionals** (`People.tsx`): search, status filter, masked contacts, Synthetic tag; a record with status history, bookings, verification, visits, reports and signals; Suspend… and Reactivate… with a reason and a confirmation that states the effects and the 14-day appeal.
- **Physical verification panel** on each case (`Physical.tsx`): schedule, record Passed or Failed with notes, cancel with a reason; Approve stays disabled with an explanation until a required visit has passed.
- **Catalogue** (`CatalogueMore.tsx`): physical check per trade, skills (add, edit, retire) and Pune localities (add, edit, retire), each with a reason and confirmation when retiring.
- **Analytics** (`Analytics.tsx`): 7/30/90 days, synthetic-data notice, stat tiles, daily columns with hover and a table view, verification turnaround, fraud by type, money; empty states.
- **Audit log** (`Audit.tsx`): filters by area, person, text and dates; read only.
- **Web**: the applicant's visit on the application page and the new notices, in en/hi/mr; messages for the new errors (including `account_suspended`).
- **e2e** `tests/e2e/staff-console.spec.ts`; docs (PROJECT_STATE, TEST_REPORT, VISION_TRACEABILITY, PRODUCT_BLUEPRINT decisions, DEMO_SCRIPT, AI_EVALUATION_REPORT, SESSION_LOG).

## Checks run
- `npm run typecheck`, `npm run lint` pass; web `next build` and admin `vite build` pass.
- `npx playwright test -c playwright.stack.config.ts tests/e2e/staff-console.spec.ts` → 1/1 (axe clean on every page and dialog checked; 390 px screenshots).
- Regressions `fraud`, `payments`, `policies`, `booking-flow`, `catalogue` → 11/11. `video-review` is reported in TEST_REPORT (staff sign-in limit during back-to-back runs).

🤖 Generated with [Claude Code](https://claude.com/claude-code)
