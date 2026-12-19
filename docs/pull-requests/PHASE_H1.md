# Phase H1: staff permission matrix, people and suspension, physical verification, catalogue, analytics and audit API (migration 022)

**Branch** `pr/phase-h1-staff-api` → **base** `pr/phase-g2-payments-web`. About 1,190 changed lines.

## What
- **`services/api/src/permissions.ts`**: one matrix for the four staff roles (blueprint §7.11). Every staff route now takes its roles from it (marketplace, catalogue, fraud, tickets, chat, receipts, payouts, verification, staff ops). `GET /staff/permissions` returns the role's permissions and the matrix.
- **Migration 022** (the rollback removes the approval guard and withdraws access; every row is kept):
  - `identity_v3.account_actions`: suspend or reactivate, reason, staff member, effects;
  - `verification.site_visits`: per application revision; scheduled time, place, status, outcome, notes, who scheduled and who recorded; one open visit per revision;
  - `trade_fees.physical_check` (electrical on by default, set once), and a trigger on `onboarding.claims` that refuses to confirm a skill in such a trade without a passed visit for that revision, for every change made by the running application;
  - `active` on skills and localities (retired, never deleted); catalogue history accepts skill, locality and physical-check entries;
  - `marketplace.audit_log`: a read-only view over account events, suspensions, verification decisions, visits, catalogue and settings changes, fraud actions, payouts, dispute resolutions and dispute-chat reads.
- **`services/api/src/staff-ops.ts`**:
  - `GET /staff/accounts` (search by name, e-mail, phone digits or booking ref; masked contacts; synthetic flag) and `GET /staff/accounts/:id` (history, bookings, verification, visits, reports, signals);
  - `POST /staff/accounts/:id/suspend` and `/reactivate` with a reason: sessions end; a professional's offers are withdrawn and accepted jobs re-offered with a customer notice; a customer's not-started bookings are cancelled with no charge and the professional is told; work in progress is left for support;
  - `GET /staff/cases/:owner/physical`, `POST /staff/cases/:owner/visits`, `POST /staff/visits/:id/record`, `POST /staff/visits/:id/cancel`;
  - `GET /staff/analytics` (bookings per day, acceptance, completion and cancellation; money by method; AI requests and correction rate; verification turnaround; visits; fraud by rule; synthetic share), sections by role;
  - `GET /staff/audit` with area, person, text and date filters.
- **Catalogue**: `PATCH /staff/catalogue/trades/:trade/physical-check`, `POST/PATCH /staff/catalogue/skills`, `POST/PATCH /staff/catalogue/localities` (centres inside Pune), all with reasons and history. Public lists, bookings, profiles and applications offer only active skills and localities.
- **Sign-in**: a suspended customer or professional who enters the right password gets 403 `account_suspended`; anyone else gets the ordinary error.
- **Notifications**: "Professional no longer available" (customer) and "Cancelled by SkillSetu support".
- **Applicants** see their visit's time, place and result (not staff notes) in the onboarding response.

## Decisions
- Verifiers no longer read the bookings list (§7.11 never gave it to them).
- Suspension moves open work instead of stranding it; nothing is suspended automatically.
- The physical-check rule is enforced twice: in the console and by the database.
- The audit log is a view over existing records, so it cannot drift.

## Checks run
- `npm run typecheck`, `npm run lint`, `npm test` (9/9 + 19/19) pass.
- Integration, all 15 together on a disposable PostGIS 16 → 15/15, including `permissions.integration.ts` (300 route × role checks, route coverage read from the routers) and `staff-ops.integration.ts`.
- `npm run build --workspace @skillsetu/api` passes.

## Dev-database note
022 was applied with `scripts/run-api-host.ps1 -Migrate`; 307 bookings and 122 accounts were kept.

🤖 Generated with [Claude Code](https://claude.com/claude-code)
