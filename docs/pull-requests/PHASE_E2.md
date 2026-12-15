# Phase E2: live map, location consent, Simulate travel (demo), Earnings and Job history pages

**Branch** `pr/phase-e2-tracking-web` → **base** `pr/phase-e1-tracking-api`. About 980 changed lines.

## What
- **Professional "On my way"** asks, per booking, "Share your live location with this customer?" The dialog says who sees it, until when, and that points are deleted after 24 hours. The choices are **Share location** and **Go without sharing**.
- **The sharing panel** (`live-tracking.tsx`):
  - it uses `watchPosition` and sends a point every 12 s;
  - it shows "Last sent";
  - it has **Stop sharing**;
  - it covers the permission-denied and unsupported states;
  - it offers **Simulate travel (demo)** when the API allows demo tools.
- **The customer live map** uses Leaflet 1.9 with OpenStreetMap tiles:
  - attribution, the area as an 800 m circle (never the address), the marker and the trail;
  - "About x km away in a straight line. Estimated arrival around…";
  - "Live from the professional's phone" or "Simulated travel (demo), not real GPS";
  - an offline message, a tile-failure message and a stale-update note;
  - SSE with a 15-second polling fallback.

  The trip card's note no longer says no location is collected.
- **The Earnings tab** (`pro-earnings.tsx`), which also appears on the phone tab bar and in the header:
  - by week or month;
  - four stat cards, including commission ₹0;
  - a single-series column chart (`#0d9488`, checked with the dataviz palette validator against white) with hover details and a direct label on the current period only;
  - **Show as table**;
  - **Export CSV** (formula-safe cells, UTF-8 BOM).
- **Job history** lists jobs 20 at a time, with published reviews and the average.
- Everything is in en/hi/mr, with loading, empty, error-with-retry and offline states.
- **Tests:** `tests/e2e/tracking.spec.ts`. `booking-care.spec.ts` now goes through the consent dialog.
- **Docs:** project state, test report, traceability (OPS-02, OPS-03, AI-04), blueprint decisions, demo walkthrough, session log and these PR texts.

## Decisions
- **Leaflet is a new web dependency** (BSD-2, about 40 kB gzipped), loaded only when a map is shown.
- **OpenStreetMap's public tiles are fine for a demo but not for production traffic**, under their usage policy. A pilot needs a tile provider or self-hosted tiles. Phase I's CSP must allow `tile.openstreetmap.org`.
- **Sharing works only while the page is open.** A web app has no background location; this is noted in the UI and in PROJECT_STATE.
- **The phone tab bar becomes Today · Jobs · Earnings · Account** (blueprint §4). Help stays in the menu, the footer and on each job.

## Checks run
- typecheck, lint and the web `next build` pass.
- e2e (stack, tiles stubbed): `tracking.spec.ts` 1/1, `booking-care.spec.ts` 2/2, `navigation.spec.ts` 3/3. Axe is clean at 390 and 1366 px, with no horizontal scroll at 390 px and the header fitting at 1024 px.
- Found and fixed during these runs:
  - each booking card opened its own stream, which hit the rate limit;
  - Leaflet drew before the map had a view.

🤖 Generated with [Claude Code](https://claude.com/claude-code)
