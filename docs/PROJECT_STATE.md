# SkillSetu 2.0 project state

## 23 December 2026: project-wide check and corrections (feat/phase-j-deploy)

Every suite passes on the current code: lint, type checks, 31 unit tests, 18/18 integration suites and 53 browser tests (0 failed, 2 skipped). Corrected: sign-up no longer claims an account was created or a code sent when the email or phone is already registered (a hint explains the silence); receipts show the trade name, not its slug; `run-api-host.ps1 -LocalMailbox` lets the browser tests run when `.env` sends real email. Real email codes through Gmail are configured on the development laptop; delivery to an inbox is not yet confirmed. Details in TEST_REPORT.md. Deployment still waits for the Oracle machine.

## 20 December 2026: Phase K, final documentation (feat/phase-j-deploy)

| Deliverable (master brief §26) | Where | How it is kept true |
|---|---|---|
| README | README.md (rewritten for the finished project) | |
| SRS (traceable) | docs/SRS.md: 66 requirements with implementation, evidence and honest status | test names checked against the repository |
| Database documentation | docs/DATABASE_DOCUMENTATION.md: 65 tables and views, 512 columns, 107 foreign keys, ER diagram | generated from a freshly migrated database (`bash scripts/docs/make-db-doc.sh`) |
| API documentation | docs/API_DOCUMENTATION.md: every route, who may call it, why | `api-doc.test.ts` fails on an undocumented route |
| AI architecture | docs/AI_ARCHITECTURE.md | |
| Trust and matching algorithms | docs/TRUST_SCORE_ALGORITHM.md, docs/MATCHING_ALGORITHM.md | worked examples computed with the production functions |
| Security threat model | docs/SECURITY_THREAT_MODEL.md (STRIDE, with the test for each control) | |
| Setup and deployment guides | docs/SETUP_GUIDE.md (renamed from TEAM_SETUP), docs/DEPLOYMENT_GUIDE.md (renamed from DEPLOYMENT) | |
| Known limitations | docs/KNOWN_LIMITATIONS.md | |
| 15 Mermaid diagrams | docs/DIAGRAMS.md | all render with mermaid-cli; the state machines match the database triggers |
| Model cards for all five modules | docs/model-cards/AI-01 to AI-05 (AI-03 added) | |
| Ten-minute demonstration | docs/DEMO_SCRIPT.md §3 (five AI modules and the full marketplace), honest scope updated | |
| Architecture decisions | docs/ARCHITECTURE_DECISIONS.md: as-built ADRs 008–015 (PostgreSQL limits and jobs, SSE, permission matrix, Oracle deployment) | |
| Handover | docs/HANDOVER.md brought up to date | |
| Phase Q PR text | docs/pull-requests/PHASE_Q.md (outstanding since Phase Q) | |

**Found while documenting and fixed:**
- The onboarding evidence routes used a hard-coded staff role list instead of the permission matrix. They now use the matrix and are covered by the matrix test (312 checks).
- Redis was never used by the code; it is now off on the server.
- Two traceability rows (RES-01, SYS-01) were stale.

**What remains (needs the team):** deploying on Oracle, Razorpay test keys, consented real evidence for AI-01, AI-02 and AI-03, and a legal review (docs/KNOWN_LIMITATIONS.md, docs/HANDOVER.md §7).

## 20 December 2026: Phase J, deployment preparation for Oracle Always Free (feat/phase-j-deploy)

| Area | State |
|---|---|
| Choice | Oracle Cloud Always Free (ARM), free sslip.io addresses, e-mail-verified sign-up (team decisions, 20 December). |
| Public mode | `PHONE_VERIFICATION=off`: sign-up and reset by e-mail; the phone is kept and marked not verified (sign-up page and profile, en/hi/mr); `GET /policy`. The API refuses this mode without SMTP, HTTPS origins and secure cookies, and with the dev mailbox or demo tools on. Secure cookies by setting. `TRUST_PROXY`, with every rate limit using the visitor's address. |
| Deployment files | `deploy/compose.prod.yaml` (only Caddy published; restart policies; backup service), `deploy/Caddyfile` (site and staff addresses, API under /api, console headers, no access log), `deploy/db/Dockerfile` (PostGIS for ARM and x86), `deploy/backup.sh` (daily `pg_dump`, 14 days), `deploy/init-server.sh` (secrets generated on the server), docs/DEPLOYMENT_GUIDE.md (runbook, backups, restore, updates). ClamAV moved to the official multi-architecture Debian image. |
| Checks | CI job `deploy-check`; `public-deploy.integration.ts`; all 18 integration suites now run in CI through `scripts/integration.sh` (CI ran only 2 before). |
| Fixed | Reviews were stamped with the database clock but published by the application clock; a date-dependent test failure exposed it. |
| Not done | Nothing is deployed. The team creates the Oracle account and machine (steps 1–4), then I can help with the rest after confirmation. |

## 20 December 2026: Phase J, hosting research (feat/phase-j-hosting)

Six options compared with prices in docs/HOSTING_OPTIONS.md. Recommended: one 8 GB VPS in an Indian region running the existing Compose setup (E2E Networks about ₹2,800–3,400 a month plus GST, or DigitalOcean Bangalore $48), with Oracle Always Free or the Azure for Students credit as zero-cost routes. **Nothing deployed or bought; waiting for the team's choice.**

## 19 December 2026: Phase I, tests, security, performance, PWA and resilience (feat/phase-i-hardening)

| Area | State |
|---|---|
| Role isolation | Staff: `permissions.integration.ts`, 300 route × role checks. Customers and professionals: `member-isolation.integration.ts`, 259 checks (signed out, wrong role, staff, and another person's real booking). Both read the route list from the routers, so a new route without a row fails. |
| Browser tests | New: `sweep` (every page template: 116 public in three languages, 14 signed-in, 12 staff; headers present, no CSP violation, fits 390 px, axe clean, screenshots), `worker-lifecycle` (register, real scanned uploads, staff approval in the console, booking, accept, start, complete, cash), `pwa`, `ai-outage`. Existing specs for booking, fraud and payment (demo path) pass. Specs now share one staff session, so a full run respects the sign-in limit and code-replay protection. |
| Security | Web CSP and security headers on every page (Razorpay and OpenStreetMap allowed), staff console `script-src 'self'`; Helmet on the API; rate limits on every route (outside-API routes get an in-memory per-IP limit); errors logged by class and code only; upload checks (size, encoding, first-byte type, quota, ClamAV, encryption). npm audit 0 vulnerabilities; pip-audit found 79 Pillow advisories, fixed by Pillow 13 (AI tests 58/58, AI-01 tuning metrics unchanged); gitleaks over 166 commits: no leaks; dependency review added to CI. See docs/SECURITY.md. |
| Performance | p95 target 300 ms. The rate-limit counter update waited about 37 ms for a disk flush and serialised concurrent requests (p97.5 919–1,599 ms at 10 connections). Migration 023 made the counters table UNLOGGED: 3.9 ms per update, p97.5 75 ms (match, anonymous), 87 ms (match, signed in) and 112 ms (bookings list), 121–189 requests a second, no errors (`node scripts/perf.mjs`). The home page is prerendered and cached; fonts and brand images are cached for a year; the header mark went from 68 KB to 20.5 KB. |
| PWA | Complete manifest (id, description, shortcuts), service worker shows a designed three-language offline page with Try again for every SkillSetu page, caching nothing personal; Chrome reports no installability errors. |
| AI outage | With the AI service refusing or hanging, Find falls back to a manual trade choice within the time budget, matching and help keep working, screening retries later (integration test); checked on screen with the AI stopped. |
| Real upload path | `scripts/upload-check.ts`: EICAR caught by ClamAV, a mislabelled file refused, storage not directly readable, the API decrypts to the original bytes, AI-01 and AI-02 advisory findings 33 s after submission. The scanner address is configurable (`CLAMAV_HOST`, `CLAMAV_PORT`). |
| Booking history | Every event name the API writes is shown in English, Hindi and Marathi; a unit test scans the API for untranslated names. |
| Staff console on phones | Overview buttons and Catalogue headers wrap; the audit log becomes one card per entry. |
| Dev database | Migration 023 applied (counters only; no rows changed). |
| Open | Deployment must keep the console's headers and set Express `trust proxy` for the real proxy (Phase J). The Razorpay online branch still awaits test keys. Webhooks need a public URL. |

Phase J research followed; deployment waits for the team's choice.

## 19 December 2026: Phase H, staff roles, people, physical verification, catalogue, analytics and audit (feat/phase-h-staff)

| Area | State |
|---|---|
| Roles on the API | `services/api/src/permissions.ts` is the one permission matrix (blueprint §7.11): super_admin everything; verifier verification, physical checks, professionals (read), fraud; support bookings, disputes, dispute chats, reports, tickets, fraud, customers and professionals with suspension, receipts; finance bookings (read), receipts, payouts, money analytics. Every staff route takes its roles from it; `GET /staff/permissions` returns the role's permissions and the matrix, and the console builds its menu from that. **Changed:** verifiers no longer read the bookings list, which the matrix never gave them. `permissions.integration.ts` checks every staff route for every role (300 route × role checks) and fails if a staff route has no row. |
| People | Customers and Professionals pages: search by name, e-mail, the last phone digits or a booking reference; masked contact details; "Synthetic" marked for demo, test and scenario accounts. The record shows status history, the last 30 bookings, verification decisions, physical visits, reports and fraud signals. |
| Suspension | Support or super admin only, with a reason (5–500 characters) and a confirmation that says what will happen. Sessions end at once; a suspended person who signs in with the right password is told the account is suspended and how to appeal within 14 days (anyone else sees the ordinary error). A professional goes offline, open offers are withdrawn and accepted jobs go to the next best match, and customers get "Your professional is no longer available". A customer's bookings that have not started are cancelled with no charge, and professionals are told. Work in progress is left for support. Reactivation needs a reason. Everything is kept in `identity_v3.account_actions` (migration 022) with the effects. Nothing is automatic. |
| Physical verification (FR-14/15) | A trade can require a physical check (Catalogue; electrical is the pilot default). The case page has a Physical verification panel: schedule (time from 7 days ago to 60 days ahead, a short place description), record Passed or Failed with notes and the staff member, or cancel with a reason; one open visit per revision. Approval is blocked until a passed visit is recorded for this revision: the button is disabled with an explanation, and a database trigger on skill confirmation enforces the same rule for the running application (409 `physical_check_required`). The applicant sees the time, place and result (not the notes) in en/hi/mr. |
| Catalogue | Super admin adds or edits skills (name, safe demonstration, offered or retired) and Pune localities (name, centre inside the Pune area, served or retired), and switches the physical-check rule per trade. Nothing is deleted: retired skills and areas disappear from new choices, while existing claims, bookings and profiles keep working. Every change needs a reason and is in the catalogue history. |
| Analytics | `GET /staff/analytics` (7, 30 or 90 days, India time), counted from the database only: bookings per day, offer acceptance, completion and cancellation rates, AI requests per day and the correction rate, verification turnaround (median and 90th percentile from submission to the first approve or reject), physical checks, fraud signals by rule, and money by payment method with payouts. Finance sees bookings and money; only the super admin sees AI, verification and fraud. The page states how many bookings come from demo, test or synthetic-scenario accounts (in the dev database 244 of 245 in the last 30 days), shows "—" for an empty rate and an empty state when nothing happened, and has a table view for each chart. |
| Audit log | One read-only view (`marketplace.audit_log`, migration 022) over account events and suspensions, verification decisions, physical visits, catalogue and settings changes, fraud actions, payouts, dispute resolutions and dispute-chat reads, with who, when and why. Super admin only. Filters by area, person, text and date range; sign-ins only when asked for. |
| Staff console on phones | The staff menu is now its own row under the top bar, scrolling sideways at 390 px instead of disappearing (the gap noted in Phase G). |
| Dev database | Migration 022 applied; 307 bookings and 122 accounts kept. |
| Open | Appeals go through the ordinary support route; there is no separate appeal form. Staff accounts themselves are still provisioned by script, not from the console. Seeded demo approvals have no real turnaround (0 h), and the analytics page says the data is synthetic. |

Phase I followed (tests, security, performance, PWA and resilience).

## 18 December 2026: Phase G, payments, receipts and payouts (feat/phase-g-payments)

| Area | State |
|---|---|
| Online payments (FR-28) | Razorpay **test mode** only. The server creates the order and decides the amount: approved and included bill lines plus the platform fee for a finished job, or the visit charge after a late cancellation. Extra work still pending gives 409 `items_pending`. Checkout runs in the browser. The server then checks the checkout signature (HMAC-SHA256 with timing-safe compare), fetches the payment from Razorpay, checks order, amount and INR, captures it if only authorised, and closes the booking. A signed webhook (`POST /api/v1/webhooks/razorpay`, mounted outside the session routes because Razorpay cannot send our headers) settles the same way. Settlement is idempotent: row lock on the payment, unique event id, a duplicate event answers `duplicate`, a second payment for a closed booking is recorded and flagged for refund. The browser is never trusted to say a payment succeeded. The API refuses to start with a non-test key (`test_keys_only`). Customers' phone and e-mail are not prefilled into Checkout. |
| Payment choices | "I paid cash" stays. "Pay with UPI (demo)" is shown only while no test keys are set; with keys, "Pay online (test mode)" replaces it and the API refuses `upi-simulated` (409 `use_online_payment`). `GET /market/payments/config` tells the page which to show. Checkout's script loads only when someone chooses to pay online. |
| Receipts (FR-29) | `GET /bookings/:id/receipt` and `/receipt.pdf` for the customer, the professional, and finance, support or super admin staff (others 404). Only for a paid, closed job or a paid cancellation charge (else 409 `no_receipt`). Numbered once (`SSR-YYYY-NNNNNN`) with an immutable snapshot: the approved and included lines only, the platform fee line ("none in the pilot" when 0), the total, the method and the Razorpay payment id. The PDF (pdfkit, Noto Sans and Noto Sans Devanagari, OFL) renders Hindi and Marathi labels, says "test mode, no real money moved" when relevant, and states it is not a tax invoice (no GST registration). Buttons: customer bookings, professional job history, staff bookings. |
| Platform fee | `bookings.platform_fee_paise` is fixed from the `platform_fee_paise` setting when a booking is made (database trigger), so a later change never alters an existing bill. It is 0 in the pilot. It is kept apart from advisory estimates and from the professional's earnings. |
| Earnings ledger (FR-30) | Migration 021 `earnings_ledger`: one row per paid job (and per paid cancellation charge), written by a database trigger when the booking closes, so every path (online, cash, demo, auto-confirm, dispute resolution) is covered. UNIQUE(booking, kind) makes it idempotent. Settlement is `online`, `cash`, `simulated` or `unpaid`. The 130 existing closed bookings were backfilled (cash 120, simulated 9, unpaid 1). |
| Payouts (FR-31) | Migration 021 `payouts`. Only `online` money is owed to a professional (cash is already with them; the demo button collected nothing). Staff console **Payouts** tab (finance and super admin; others 403): owed per professional, **Prepare payout** (one pending payout per professional), **Mark paid** with a transfer reference and a reason, **Cancel** with a reason and a confirmation (its jobs become owed again). Each decision keeps who and when and writes `payout_prepared`, `payout_marked_paid` or `payout_cancelled` to `auth_audit`. The professional's Earnings page shows owed, paid out, cash collected, demo UPI and recent payouts. **No real money moves.** |
| Dev database | Migration 021 applied; 299 bookings and 121 accounts kept. |
| Open | The live test-mode check with the team's own Razorpay **test** keys has not been run: no keys are in `.env` yet. A webhook cannot reach 127.0.0.1 without a tunnel (an external service, needs approval); checkout verification alone closes the booking. The strict CSP must allow `checkout.razorpay.com` and its frames (Phase I). Refunds are recorded as a booking event for support, not automated. The staff console has no menu at 390 px (it existed before this phase; Phase H/I). |

Phase H followed (staff roles, people, physical verification, catalogue, analytics and audit).

## 16 December 2026: Phase F, voice input, booking chat and help assistant (feat/phase-f-voice-chat)

| Area | State |
|---|---|
| Voice input (AI-03 pathway) | A 44 px microphone on the Find problem box, the booking "Describe the problem" box and the help assistant. It uses the browser's own Web Speech API in the page language (`en-IN`, `hi-IN`, `mr-IN`) and types what it hears into the box, which the person can edit before sending. SkillSetu never receives or uploads audio. The note says so, and also that the browser's own speech service does the conversion. Browsers without the API (for example Firefox) get a polite note when the microphone is tapped and typing works as before; blocked permission, no speech and an unsupported language each have their own message. No recognition accuracy is claimed: the recogniser is the browser's, not ours. |
| Booking chat | Migration 020: `booking_messages`, `chat_reads`, `chat_access_log` and the setting `chat_messages_per_minute` (10). The chat opens at acceptance; text only, at most 1,000 characters. Sending is allowed while Accepted, In progress, Completed, Payment due or Disputed; after that it is read-only. Phone numbers (10 or more digits, Latin or Devanagari, with spaces, dashes, dots or brackets), e-mail addresses and UPI IDs are replaced by "[phone hidden]" and similar **before storage**, so the original is never kept. Each person is limited to 10 messages a minute. Only the booking's customer and its current professional can read it; if the job passes to another professional, that professional starts a fresh conversation and the earlier one loses access. Professionals see only the customer's first name. The web app checks every 10 s while the chat is open and shows unread badges on booking and job cards. |
| Staff access | Support and super admin can read a chat only while the booking is **Disputed** (otherwise 403 `chat_private`). The console asks for confirmation, logs every read in `chat_access_log`, and the first read by each person adds "Support read the chat for the dispute" to the booking history both sides see. |
| Translation | Not offered: the chat shows "Translation coming soon". No free, offline model covering en ↔ hi and en ↔ mr fits this machine (Argos has no Marathi; IndicTrans2 needs 1–2 GB more than the 1.7 GB free; Ollama is not installed and its Marathi quality is unmeasured). Nothing is sent to an external service. See docs/TRANSLATION_FEASIBILITY.md. |
| Help assistant | On the Help centre: a rule-based FAQ (`help-faq-v1`) in en/hi/mr with 10 topics (booking, start code, payment, cancelling, disputes, verification, safety and SOS, messages, working with SkillSetu, talking to a person) and topic chips. Each answer links to the right page, and live setting numbers are filled in. Medical and legal questions get a fixed refusal (112/108 for injuries; a qualified lawyer for legal questions). Danger words (gas, fire, shock, sparking) always get the safety answer first. Works signed out; questions are not stored. Optional `HELP_REPHRASE=on` lets the local Ollama model reword a FAQ answer. The API keeps a rewording only if it keeps exactly the same numbers, adds no links, stays within 0.5–1.6× the length, stays in the page's script and adds no medical or legal words; it is labelled "Reworded by a local AI model". Safety, refusal and fallback answers are never reworded. Off by default and untested against a real model (Ollama not installed). |
| Dev database | Migration 020 applied (291 bookings and 120 accounts kept). |
| Open | Contact masking is best effort: numbers written in words ("nine eight seven…") or split by letters are not caught. A long run of digits separated by spaces (for example a date followed by a time) can be over-masked. The chat polls; Phase E's in-process event hub could push messages later. Translation waits for a machine with more memory (a Phase J decision). Booking history event names are shown in English on every page language; this predates Phase F and is listed for Phase I. Before/after photos were not part of the Phase F work order and remain open. |

Phase G followed (Razorpay test mode, PDF receipts and payouts).

## 16 December 2026: Phase E, earnings, job history and live tracking (feat/phase-e-earnings-tracking)

| Area | State |
|---|---|
| Live tracking (OPS-02) | Migration 019: `worker_locations`. At "On my way" the professional is asked, per booking, whether to share their location. If they agree, the phone sends a point every 12 s (the server keeps at most one every 4 s) while the booking is On the way. Only that booking's customer and professional can read it, nothing is accepted or shown after "Arrived", and every point is deleted 24 hours after it was recorded (purge job every 10 minutes). The customer follows it over Server-Sent Events (falling back to asking every 15 s) on a Leaflet + OpenStreetMap map. The map shows attribution, the customer's area as an 800 m circle (never the exact address), the marker, the trail and a straight-line ETA labelled "estimated". The stage buttons and the area-distance estimate still work without sharing. |
| Simulate travel (demo) | With `DEMO_TOOLS=on` (host script and local compose only; never in production) the professional's card offers "Simulate travel (demo)". The server moves a marker in 15 steps towards the customer's area. It is stored as simulated, labelled "Simulated travel (demo), not real GPS" for the customer, and ignored by the fraud rules. |
| AI-04 location jumps | Rule `location_jump` (fraud-rules-v1): accurate device points (200 m or better) at least 3 km apart at over 150 km/h. Back-to-back jumps count as one event, so a single GPS spike counts once; a signal needs 2 events in 24 hours. Thresholds are in settings. The evidence holds no coordinates. Checked on constructed cases only; no labelled evaluation (model card AI-04). |
| Earnings and job history | A new Earnings tab on the phone tab bar and in the header. It covers closed bookings by IST week or month (12 periods), a column chart with hover details and a "Show as table" view, CSV export (formula-safe), "waiting for the customer" shown separately, disputed jobs not counted, and commission ₹0. Job history lists finished, closed and cancelled-after-accept jobs with published reviews and the average, 20 at a time. |
| Phase Q rules respected | Offers still need the professional online, inside their hours, not on time off and under the daily cap (dispatch tests). Tracking is tied to an accepted booking, not to the online toggle, so going offline does not cut off a trip in progress. |
| Migrations fixed | 011 and 017 are replayed on every `up`. Each re-created a check with an older list (011 without `PaymentDue`, 017 without the new setting units), so `migrate up` would have failed on any database holding a PaymentDue booking. Both lists now match the newest. The dev database had no PaymentDue booking, which is why it never failed here. |
| Dev database | Migration 019 applied (291 bookings and 120 accounts kept). The location points from test runs are purged within 24 hours. |
| Open | Sharing works only while the professional's page is open (a web app has no background location; a native app or PWA background sync is future work). Events are in-process, so more than one API process needs LISTEN/NOTIFY. OpenStreetMap's public tiles suit a demo, not production traffic (their usage policy): a pilot needs a tile provider or self-hosted tiles. When Phase I adds a CSP, it must allow `tile.openstreetmap.org` images. Payouts and receipts are Phase G. |

Phase F followed (voice, chat, translation decision and help assistant).

## 16 December 2026: Phase D, AI-02 skill-video review assistant (feat/phase-d-video)

| Area | State |
|---|---|
| AI service (`video-v2`) | `POST /v1/videos/analyze` checks size, duration and resolution. It then measures per-frame lighting and detail on contrast-stretched frames, camera shake (phase correlation), hands-on activity (picture change after removing camera movement), a still picture or slideshow, and repeated footage (fingerprints at a fixed offset during activity). It returns one of AI-01's four labels with reasons, a heuristic quality score, timeline segments, up to 8 moments to check and 5 rubric suggestions. `POST /v1/videos/compare` matches still-scene ORB keyframe signatures across accounts. Trade is **not assessed**: COCO has none of the trades' tools, so no detector was added (model card). Audio is never analysed; videos never leave the machine. |
| API | Migration 018: sealed `video_signatures`, append-only `video_reviews`, fraud rule `duplicate_video`. The worker analyses videos next to documents (120 s timeout) and compares other accounts' sealed signatures. A match sets "Suspicious anomaly" (same footage or scene) and raises an advisory `duplicate_video` fraud signal. `video-rubric-v1`: 5 machine items + 5 reviewer items per trade (safe setup named). Staff routes: the video review, a rubric review (every item and a note required, finding must match), and AI–reviewer agreement. No status changes. `EVIDENCE_ENDPOINT` makes the storage address configurable (the host-run API had been unable to reach `storage:9000`). |
| Staff console | Findings show the video label and "does not judge skill". **Watch and mark the rubric** opens the player (signed link) with a timeline and click-to-seek moments. It shows near-duplicate cases with **Open that case**, "Trade compatibility: not assessed", the 10-item rubric with a required note, and earlier reviews. Fraud signals show `duplicate_video` with case links. |
| Web | Four recording tips in en/hi/mr on the demonstration step (light, steady, hands and tools in view, show the result). |
| Evaluation | Synthetic clips only. Blind v1 (`video-v1`, run once): 34/36 labels, copies 1/3. The method was changed on a new tuning set only; then a fresh blind v2 (`video-v2`, run once): 37/37 labels, every measurable item agrees, copies 4/4, 0 of 662 false pairs. The weakest copy sat exactly at the threshold. Median 662 ms per clip. See docs/model-cards/AI-02.md. |
| Dev database | Migration 018 applied (existing bookings and cases kept). `scripts/run-api-host.ps1 -SeedVideo` adds three synthetic applicants (V0001 good, V0002 partly dark, V0003 a copy of V0001), sealed into local storage. Their virus scan is skipped and labelled; dev only. |
| Open | No consented real clips (the brief asks for at least 20). No measured reviewer agreement or review time. The duplicate check compares the scene, so two honest people at one training bench can match. The weakest true copy has no margin. AI-01's real upload through MinIO + ClamAV in a browser is still Phase I. The AI image is rebuilt in CI. |

Next phase: E (earnings, job history and live tracking).

## 15 December 2026: Phase Q core product complete (feat/phase-q-core-product)

All nine Q steps are built, tested and pushed. Decisions are in the PRODUCT_BLUEPRINT decision log; test results are in TEST_REPORT.

| Step | What exists now | Main files |
|---|---|---|
| Q1 consistency | One format for dates, prices and statuses; confirm dialogs; Try again everywhere; phone tab bar | packages/ui/src/format.ts, kit.tsx |
| Q2 catalogue | Settings with audit (008), visit bands and price cards (009), staff Catalogue editor | services/api/src/catalogue.ts, apps/admin/src/Catalogue.tsx |
| Q3 booking flow | Three-step booking (details, time, review) with a 10-minute slot hold; Book best match offers one verified professional at a time (up to 3 a round), with timeouts and reassignment; Search again | migrations 010–012, dispatch.ts, booking-modal.tsx, slot-picker.tsx |
| Q4 availability | Online/offline, weekly hours, daily cap and time off; only free one-hour windows are offered | pro-availability.tsx, availability.ts |
| Q5 policies | Cancellation terms and visit charge after "On my way", lateness and no-show, professional cancel with re-offer, auto-confirm and Payment due, cash recorded, rework once, two-way ratings with publish rule and edit window | migration 013, policies.ts, booking-policy.tsx |
| Q6 help | Help centre with 12 articles in en/hi/mr and live rule numbers; help requests (014) with private messages, due times and closing with a reason; system requests for Payment due, declined rework and Customer not available; staff Support queue | tickets.ts, help-centre.tsx, apps/admin/src/Support.tsx |
| Q7 legal | Terms, Privacy, Cancellation and refunds, Partner terms, Community, Cookies in en/hi/mr, marked "Draft for an academic project; not legal advice" | content/legal.ts |
| Q8 SEO | 26 Pune locality hubs and 208 locality × trade pages per language with live verified-professional counts, canonical, hreflang, JSON-LD and sitemap; unknown areas return 404 | app/[locale]/pune, proxy.ts, content/localities.json |
| Q9 consistency | API error messages in en/hi/mr following the page language; stale "not open yet" texts replaced; content test keeps localities in step with the database seed | packages/ui/src/api.ts, tests/content.test.mjs |

**Known limits:** payments are simulated (Phase G); before/after photos and chat wait for Phase F; reply and resolution due times count wall-clock hours; the legal pages have had no legal review.

**Next:** Phase B (AI-01 document authenticity check).

### Q1 and Q2 detail (13 December 2026)

**Q1 consistency pass: done.**
- One date, time, price and status format in en/hi/mr (`packages/ui/src/format.ts`).
- Confirm dialogs before cancel, decline, address removal, sign-out and closing a report. Try again on every load error.
- Phone tab bar: Home, Bookings, Help, Account for customers; Today, Jobs, Help, Account for professionals (Earnings arrives in Phase E).
- One word, "professional / पेशेवर / व्यावसायिक".
- One button hierarchy (`btn-dark` retired). 38 of 41 inline styles moved to shared classes.

**Q2 catalogue and price cards: done.**
- Migrations 008 (`marketplace.settings` with audit) and 009 (visit bands, services with en/hi/mr names, minimum labour charge, catalogue audit). Down scripts keep every row.
- `GET /market/catalogue` and `/market/settings` are public. Edits under `/market/staff/*` are super_admin only and need a reason.
- A professional's visit charge must sit inside the band of each verified trade.
- A price card on every service page. A staff Catalogue page edits bands, jobs and rule settings.
- Prices are labelled "indicative, set by SkillSetu staff for the pilot, not market rates".


## 9 December 2026: Phase 0 stabilisation and Phase P blueprint (feat/phase-0-stabilise)

Branched from `feat/ui-polish-and-otp` (PR #36: all 7 CI checks green on `4c5c1b4`, waiting for one teammate approval). Progress per task is in `docs/SESSION_LOG.md`.

**Phase 0, done:**
- **0.2 Images in CI.** `.github/workflows/images.yml` builds the api, web, admin and ai images on every push to `main` and `feat/**` and publishes them to `ghcr.io/atharvbaraskar/skillsetu-*`. Tags are `sha-<7>`, the branch name, and `latest` on main. Four runs succeeded, and all four images pull without a login. `compose.images.yaml` uses them instead of local builds; the host-run path is unchanged.
- **0.3 Blind AI-03 set.** `services/ai/data/problems_blind_v1.jsonl` has 312 cases (en 82, Hinglish 80, hi 75, mr 75). It was committed before its first run and shares no text with the older sets.
- **0.4 Trained comparator.** `problem-ml-v1` (TF-IDF char n-grams + logistic regression) was compared once on the blind set:
  - lexicon 0.867;
  - ML 0.670;
  - hybrid 0.889, **not shipped**.

  Details are in AI_EVALUATION_REPORT.
- **0.5 Real-provider checks and configuration.**
  - `scripts/check-smtp.ps1` and `scripts/check-ollama.ps1` run with the user's own settings.
  - Rate limits are now per account + IP for signed-in traffic and per IP for anonymous traffic, configurable through `RATE_LIMIT_*`.
  - `SUPPORT_EMAIL` and `SUPPORT_PHONE` appear on the Contact page; when unset it shows "Support contact coming soon".

**Not yet verified:** the database-backed checks. Docker on the development laptop stopped responding (the database container hung). Waiting on Docker:
- the new rate-limit integration test;
- `tests/marketplace/flow.mjs`;
- the full-stack and public Playwright suites;
- the browser check of the Contact page.

**Phase P:** `docs/PRODUCT_BLUEPRINT.md` draft v0.1 contains:
- the pattern study;
- 17 ranked audit findings (code review; a fresh browser pass is pending);
- personas, sitemap, screen inventory and journeys;
- business rules with numbers;
- state machines, edge cases and design rules;
- SEO and the gap list.

It is waiting for team approval before Phase Q.

## 9 December 2026: UI polish, OTP and booking care (feat/ui-polish-and-otp)

This branch builds on the UI-alignment slice below. One commit per work item:

| Item | Commit | What changed |
|---|---|---|
| 1. Area selector | b07f8fd | A header "Select area" button and modal shared by Home and Find. The chosen Pune locality persists. |
| 2. Email codes | 2be5d5b | SMTP delivery when `SMTP_HOST` is set, a clearer development mailbox, a resend timer and specific code errors. Phone codes stay local because SMS needs a paid provider. |
| 3. Public professional profile | d62073a | `/[locale]/professionals/[id]` shows verified skills, reviews and a Book button. |
| 4. Customer profile | c4146b0 | Display name and up to 10 saved addresses (migration 005). The booking form can pick a saved address. |
| 5. Notifications | 055ba50 | Header bell built from booking events, polled every 20 s, with "Mark all read" (migration 006). |
| 6. Booking care | b417606 | Reschedule; "Report a problem / SOS", which shows 112 and claims no dispatch; staff Reports tab; trip stages "On my way" and "Arrived" with an ETA labelled "Estimated without GPS" (migration 007). |
| 9. AI-03 round 2 | debc6d6 | Lexicon v2, motor/pump rule, three trade choices on every answer, and an optional Ollama stage off by default. See AI_EVALUATION_REPORT.md. |
| 7. Accessibility audit | 8f01f04 | Three axe findings fixed: the area button's spoken name, the "View & book" button name, and the rating colour contrast. The Find page shows trade names in Hindi and Marathi. Opening `localhost:3000` redirects to `127.0.0.1:3000` in local development. |

**Team setup:** `scripts/setup-dev.ps1` and `scripts/start-dev.ps1` take a fresh clone to a running stack (docs/SETUP_GUIDE.md). A fresh clone from GitHub was checked end to end against an empty database.

Migrations 005 to 007 only add tables and columns. Their down scripts revoke access and keep the rows.

**Measured:**

- Lint, type checks and unit tests pass. AI has 28 unit tests.
- The public Playwright suite passes 5/5. Its axe sweep covers 11 pages at 390 px.
- Find AI browser tests pass 4/4.
- The full stack suite passes 24/24 with no retries, including the signed-in axe checks.
- A flaky test exposed a real bug: any `/me` failure, such as a 429, showed a signed-in user as signed out. It is fixed in `session.tsx` and covered by a new test. See TEST_REPORT.md.

**Not done or not verified:**

- **Ollama.** Tested only against a fake server.
- **SMTP.** Tested only against a fake local SMTP server.
- **Docker images.** The api, web and admin images were not rebuilt: `npm ci` inside the image build runs out of memory on this laptop. Those apps run on the host instead (DEMO_SCRIPT.md §1b).
- **Per-IP throttle.** The limits were kept, but customers behind one mobile-carrier IP (CGNAT) share them. Revisit before a pilot.
- **Support contact.** There is no real support phone number or email address yet.

## 15 December 2026: Phase C, AI-05 trust and ranking, AI-04 fraud signals (feat/phase-c-trust-fraud)

| Area | State |
|---|---|
| trust-v1 (AI-05) | Migration 016: `trust_snapshots` and `dispute_outcomes`. The score has six factors (identity 10, confirmed skills 15, completion 25, Bayesian rating 30, heuristic review tone 10, upheld disputes 10) with newcomer priors. A snapshot is stored only when the facts change, after closed jobs, reviews, ratings, reliability events, verification or dispute decisions. It never uses fraud signals, demographics or location. |
| Trust UI | The professional dashboard shows the breakdown, "why it changed" and a history chart. The public page `/[locale]/professionals/[id]/trust` (en/hi/mr) shows public facts only and says it is not a government certificate. Profile chip. Staff record who a dispute decision favoured. |
| match-v2 (AI-05) | The trust part uses the trust-v1 score; reasons are kept; newcomers start from the neutral prior. |
| Ranking evaluation | 64 synthetic requests and 455 candidates with rubric labels written before any run. match-v2 against distance-only and skill-only is significantly better on NDCG@3; against match-v1 it is +0.007 (not significant). Top-1 suitable rises from 0.828 to 0.906 and the newcomer share in the top 3 from 0.531 to 0.641. Weights unchanged. See docs/model-cards/AI-05.md. |
| AI-04 fraud signals | Migration 017: `fraud_signals` and `fraud_actions`. Thresholds sit in settings (staff-only). Five rules (urgent bursts, repeated cancellations and no-shows, bill against the trade median, review pairs, AI-01 duplicate identity) run every 10 minutes. No automatic suspension. |
| Fraud console | A queue (escalated first, then severity), evidence bookings and figures, case links, and Investigate / Note / Escalate / Dismiss / Resolve, each with a reason and an audit trail. An escalated signal waits for a super-admin. Thresholds can be changed with a reason. |
| Fraud evaluation | Synthetic set run on a disposable database: precision 0.761, recall 0.854, ordinary false-alarm rate 0.049. bill_outlier is weak (precision 0.5). Thresholds are not tuned on this set. Isolation Forest was not attempted because there is no real data. See docs/model-cards/AI-04.md. |
| Dev database | Migrations 016 and 017 applied. The synthetic demo fraud scenarios are inserted (47 accounts named "Synthetic …" with @synthetic.skillsetu.invalid emails; these are not in the public directory). The earlier per-booking bill signals were dismissed with a recorded reason after the rule was grouped per professional. |
| Open | The labels in both evaluations are developer-written and synthetic; no real outcomes exist yet. Location-jump rule waits for Phase E. The bill rule needs a per-service median (a new blind set is needed before retuning). |

Next phase: D (AI-02 video analysis).

## 15 December 2026: Phase B, AI-01 document screening (advisory)

| Area | State |
|---|---|
| AI service | `POST /v1/documents/analyze` checks quality, noise inconsistency, copy-move, ELA, JPEG tables, double compression and EXIF editor tags. `POST /v1/documents/compare` compares straightened-card signatures. The output is one of four labels and never says "genuine" or "fake". The image moves to python:3.13-slim with OpenCV, NumPy and Pillow pinned. |
| API | Migration 015 (preserving rollback). Worker every 15 s with 3 attempts and back-off. PDFs and unreadable images are recorded as abstentions. Card signatures and heat maps are sealed with the evidence key. Staff-only heat-map route. The queue orders suspicious cases first. No status changes. |
| Staff console | Queue tags. Findings panel with plain meaning, reasons, near-duplicate links, on-demand heat map and scores. The decision still needs a reason. |
| Evaluation | Synthetic only. Blind set (310 images) run once: precision 0.960, recall 0.800, F1 0.873, clean FPR 0.008. Duplicate recall dropped to 0.767 on the blind set. See docs/model-cards/AI-01.md. |
| Open | Not validated on real documents. Reviewer time is not measured. No browser test with a real upload (needs MinIO and ClamAV in memory). The running API must be restarted to start the worker, and storage must be up or the 4 pending dev jobs fail after 3 attempts. The AI container must be rebuilt in CI; the host runs `services/ai` from its venv. |

Next phase: C (AI-05 trust and match v2, AI-04 fraud signals).

## 9 December 2026 — UI alignment and working marketplace (feat/phase-5-staff-verification working tree)

The web and staff apps now use the Review-2 prototype's design (teal and cream, Manrope and DM Sans), shared through `packages/ui` (`skillsetu.css`, `kit.tsx`, `icons.tsx`, `api.ts`). The phases 3 and 4 identity, onboarding and verification APIs were kept unchanged. A marketplace slice was added around them to match the Phase-I report (FR-05 to FR-10, FR-17, FR-19, FR-22, FR-23, FR-25 to FR-31, FR-36, FR-37, FR-39 and FR-40):

- **AI-03**: multilingual problem-to-trade service (`services/ai`) with safety guidance and fallback to manual trade selection.
- **Matching**: explainable `match-v1` ranking over human-approved, skill-specific eligibility only.
- **Bookings**: a database-enforced state machine (Requested, Accepted, Declined, InProgress, Completed, Closed, Cancelled, Disputed), a double-booking guard, idempotent creation, a 4-digit start code at the door, extra work that needs customer approval, an itemised bill, cash or simulated UPI payment, one review per paid job and staff dispute resolution.
- **Professional workspace**: summary, jobs and service profile.
- **Staff console**: TOTP sign-in, overview, verification queue and decisions, bookings and directory.
- **Migration 004** (`marketplace` schema) with a preserving rollback, plus a development-only demo seed and mailbox.

**Verified in a Linux container on PostgreSQL 16 and PostGIS 3:**

- lint (0 warnings), type checks, unit tests (API 5, AI 12), both existing PostGIS integration suites
- the 14-step marketplace flow (`tests/marketplace/flow.mjs`)
- 5 public Playwright tests, including axe on 8 pages
- 2 staff preview tests
- Next and Vite production builds

Not yet verified on the Windows Docker stack. Payments are simulated; no gateway is connected. AI-01, AI-02, AI-04 and live tracking are not implemented. See DEMO_SCRIPT.md for how to run it.

## Earlier record

Phases 0 through 3 are integrated. PR #22 delivered the foundation. PR #32 delivered 69 verified public pages in three languages and included the Phase 3 changes.

Phase 3 was separately approved. PR #33 merged into the Phase 2 branch. The reviewed PR #32 then merged into main at 23d3275 with a file tree identical to the verified Phase 3 commit acf57f4. Customer and professional registration, email and phone verification, password reset, revocable sessions and staff TOTP are implemented locally. OTP delivery uses a private development mailbox. Staff accounts require the provisioning CLI.

The local migration ran after a v2 backup. Seven Compose services became healthy and API readiness returned HTTP 200. A disposable PostgreSQL 16/PostGIS server passed the identity integration scenario, the preserving rollback and an actual restore of the pre-migration backup. Six Windows browser tests passed. All seven SkillSetu CI jobs also passed on main at 847d50d after the Node type-definition update. See TEST_REPORT.md, PHASE_3_AUTH.md and SYS-02 in VISION_TRACEABILITY.md.

Use MASTER_REQUIREMENTS.md and VISION_TRACEABILITY.md for scope. Staff make verification decisions. Platform billing stays separate from estimates. No core AI module has completed evaluation (0/5), and no staging journey has completed acceptance (0/10).

Phase 4 is in PR #35 on feat/phase-4-professional-onboarding. The professional wizard supports saved drafts, skill-specific private evidence, consent, submission and resubmission after an information request. The disposable PostGIS identity and onboarding suites passed locally. Chromium verified a real local submission, authenticated download and denial of anonymous object access using ClamAV and MinIO. Evidence is encrypted in private object storage after malware scanning. The first-party submission queues screening work and grants no skill approval.

The next phase requiring approval is Phase 5, the staff verification queue and human decisions. Production retention, legal review and staging acceptance remain open.
