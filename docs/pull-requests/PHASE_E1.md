# Phase E1: live tracking API, 24-hour purge, location-jump rule, earnings API (migration 019)

**Branch** `pr/phase-e1-tracking-api` → **base** `pr/phase-d3-video-review`. About 820 changed lines.

## What
- **Migration 019**:
  - `marketplace.worker_locations`: booking, professional, latitude and longitude, accuracy, source `device` or `simulated`, time;
  - four `fraud_jump_*` thresholds and two new setting units.
- **`services/api/src/tracking.ts`**:
  - `POST /pro/bookings/:id/location` accepts a point only from that booking's professional, only while it is Accepted and On the way, at most one every 4 s (429 `too_fast`); otherwise it returns 409 `tracking_closed`;
  - `GET /bookings/:id/track` and `GET /bookings/:id/track/stream` (Server-Sent Events): only the booking's customer and professional, 404 for everyone else; the stream ends at Arrived, the job start or a cancellation, or after 15 minutes, and allows at most 4 open streams per account;
  - `POST /pro/bookings/:id/simulate-travel` only with `DEMO_TOOLS=on` (403 `demo_only` otherwise), which is never on in production;
  - `purgeLocations` deletes points older than 24 hours, every 10 minutes.
- **Stage changes notify open streams**: on the way, arrived, start, cancel and no-show.
- **AI-04 `location_jump`** (`fraud.ts`):
  - counts accurate device points ≥ 3 km apart at > 150 km/h;
  - back-to-back jumps count as one event, and a signal needs 2 events in 24 hours;
  - simulated points never count, and the evidence holds no coordinates.

  The model card and evaluation register are updated.
- **`services/api/src/earnings.ts`**:
  - `GET /pro/earnings?period=week|month` covers 12 IST periods from Closed bookings (visit charge plus approved extra work), with waiting work and disputed jobs reported separately and commission 0;
  - `GET /pro/history` lists finished jobs with reviews, using the 48-hour publish rule.
- **The Overview "Earned" figure** now uses the same Closed definition; it used "paid" before.
- **The fraud console** gets a map-pin icon for the new rule.

## Decisions
- **SSE, not Socket.IO.** Updates only flow one way, SSE adds no dependency, and it uses less memory. Events are in-process: one API process serves the pilot, and several would need LISTEN/NOTIFY.
- **24 hours is a constant, not a staff setting.** It is a privacy promise.
- **The 019 rollback deletes location points** (everything else is kept). Without runtime access the purge cannot run, and points may never outlive 24 hours.
- **A pre-existing migration bug is fixed.** 011 and 017 are replayed on every `up` and re-created a check with an older list (011 without `PaymentDue`, 017 without new units), so `migrate up` failed on a database holding a PaymentDue booking. Both lists now match the newest. Found by the rollback-then-up step of the new test.
- **One GPS spike counts once.** Without this, a single accurate-looking glitch would have produced two jumps and flagged an honest professional.

## Checks run
- `npm run typecheck`, `npm run lint` and `npm test` (9/9 + 16/16) pass.
- Integration, all 11 together on a disposable PostGIS 16: `node node_modules/tsx/dist/cli.mjs --test --test-concurrency=1 services/api/test/*.integration.ts`. The new `tracking.integration.ts` covers access, the stage window, the stream, simulation, the purge, jumps, earnings, history and the rollback.

## Dev-database note
019 was applied with `scripts/run-api-host.ps1 -Migrate`; 291 bookings and 120 accounts were kept.

🤖 Generated with [Claude Code](https://claude.com/claude-code)
