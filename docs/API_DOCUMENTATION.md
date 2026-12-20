# API documentation

The SkillSetu API is an Express 5 service (`services/api`). Every route is listed below; `services/api/test/api-doc.test.ts` fails if the routers serve a route this page does not list. Request and response shapes are defined by the zod schemas next to each route in the source. The database is described in docs/DATABASE_DOCUMENTATION.md, the security controls in docs/SECURITY.md.

## Conventions
- **Base path:** `/api/v1/auth` for everything a person calls. On the public server the API is served under `/api` on both the site address and the staff address (docs/DEPLOYMENT_GUIDE.md).
- **Origin:** every request must carry the exact web origin (customers and professionals) or staff origin (staff), for GET too. Wrong or missing origin: 403.
- **State changes** (POST, PATCH) need `X-SkillSetu-Request: 1` and a JSON body. Professional uploads are the one exception: they send `application/octet-stream`.
- **Sessions:**
  - customers and professionals: HTTP-only cookie `skillsetu_session` (8 h);
  - staff: `skillsetu_staff` (1 h, password plus authenticator code);
  - both are `SameSite=Strict`, and `Secure` on the public server.
- **Errors:** `{"error": "<reason>"}`, with HTTP 400 for validation (`invalid_request`), 401, 403 (`role_denied`, `request_denied`), 404, 409 (state conflicts such as `booking_state`), 413, 429 (`try_later`), 502 or 503 (`unavailable`). The web app turns each reason into a message in English, Hindi or Marathi (`packages/ui/src/api.ts`).
- **Rate limits:**
  - signed in: per account and IP (120 a minute), with an IP ceiling of 1,200 a minute;
  - signed out: 120 a minute per IP;
  - sign-up, codes, verification and sign-in have tighter limits;
  - routes outside `/api/v1/auth`: 300 a minute per IP.

**Who column:**
- **public**: anyone with the right origin;
- **signed in**: any signed-in person;
- **customer**, **professional**, **member** (customer or professional);
- **staff: `permission`**: staff roles holding that permission in `services/api/src/permissions.ts`. Roles are super_admin, verifier, finance and support; super_admin holds every permission.

Booking-scoped routes answer 404 (not 403) to anyone who is not a party to the booking, so they never reveal that a booking exists.

## Service
| Method | Path | Who | Purpose |
|---|---|---|---|
| GET | `/api/v1/health` | public | Process liveness. |
| GET | `/api/v1/ready` | public | Database reachable (503 if not). |
| POST | `/api/v1/webhooks/razorpay` | Razorpay | Signed payment webhook (HMAC on the raw body, idempotent by event id). Only mounted with Razorpay test keys. |

## Accounts and sessions
| Method | Path | Who | Purpose |
|---|---|---|---|
| POST | `/api/v1/auth/register` | public | Create a customer or professional account (always 202, so existence is not revealed). |
| POST | `/api/v1/auth/challenge` | public | Send a 6-digit code: `email`, `phone` (only where phone verification is on) or `reset`. |
| POST | `/api/v1/auth/verify` | public | Check a code; verifies the e-mail or phone, or sets a new password (`reset`). |
| POST | `/api/v1/auth/login` | public | Sign in. Staff also send `totp`. A suspended account gets 403 `account_suspended` after the right password. |
| POST | `/api/v1/auth/logout` | signed in | End the session. |
| GET | `/api/v1/auth/me` | signed in | Who is signed in (members also get `phoneVerified`). |
| PATCH | `/api/v1/auth/me` | signed in | Change the display name. |
| GET | `/api/v1/auth/policy` | public | `phoneVerification`: `required` (local) or `off` (public pilot without SMS). |
| GET | `/api/v1/auth/staff/permissions` | staff: overview.read | The role's permissions and the whole matrix (the console builds its menu from it). |
| GET | `/api/v1/auth/market/dev/mailbox` | development only | Latest code for a test account; only exists when `DEV_MAILBOX=on` outside production. |

## Professional onboarding (`/api/v1/auth/onboarding`)
| Method | Path | Who | Purpose |
|---|---|---|---|
| GET | `/api/v1/auth/onboarding/` | professional | The application: draft, evidence, skills, per-skill results, physical visits. |
| PATCH | `/api/v1/auth/onboarding/draft` | professional | Save the draft profile (area, radius, years, languages, skills, hours); version-checked. |
| POST | `/api/v1/auth/onboarding/uploads/:id` | professional | Upload one file (identity, photo, certificate or skill video): size, type from the file's first bytes, quota, virus scan, encryption. |
| POST | `/api/v1/auth/onboarding/evidence/:id/link` | professional, staff: verification.review | A 60-second signed link to read one evidence file. |
| GET | `/api/v1/auth/onboarding/evidence/:id/content` | the same signed-in person, with an unexpired link | The decrypted file, as a sandboxed download. |
| POST | `/api/v1/auth/onboarding/submit` | professional | Submit with consent; queues AI-01 and AI-02 screening. |

## Verification (`/api/v1/auth/verification`, staff: verification.review)
| Method | Path | Purpose |
|---|---|---|
| GET | `/api/v1/auth/verification/cases` | Queue (open or history); AI-flagged cases first, advisory only. |
| GET | `/api/v1/auth/verification/cases/:owner` | One case: profile, evidence, findings, skills, history. |
| POST | `/api/v1/auth/verification/cases/:owner/decisions` | Start, Approve, Reject, RequestInformation or RevokeSkill, with per-skill outcomes and a reason (through `verification.decide`). Approval of a trade that needs a physical check is refused until a passed visit exists (409 `physical_check_required`). |
| GET | `/api/v1/auth/verification/findings/:id/heatmap` | AI-01 error-level heat map image. |
| GET | `/api/v1/auth/verification/evidence/:id/video-review` | AI-02 findings, timeline and rubric for one video. |
| POST | `/api/v1/auth/verification/evidence/:id/video-reviews` | The verifier's own rubric marks (kept; the AI never decides). |
| GET | `/api/v1/auth/verification/video-agreement` | How often verifiers agreed with AI-02 per rubric item. |

## Discovery, matching and catalogue (`/api/v1/auth/market`)
| Method | Path | Who | Purpose |
|---|---|---|---|
| GET | `/api/v1/auth/market/catalog` | public | Trades, offered skills and served Pune localities. |
| GET | `/api/v1/auth/market/catalogue` | public | Price cards and visit-charge bands (indicative pilot prices). |
| GET | `/api/v1/auth/market/settings` | public | Public rule numbers (fraud thresholds are hidden). |
| POST | `/api/v1/auth/market/interpret` | public | AI-03: problem text to trade, skills, urgency and safety advice; `available:false` when the AI is down. |
| POST | `/api/v1/auth/market/match` | public | AI-05 match-v2 ranking for a trade, skills and locality, with reasons. |
| GET | `/api/v1/auth/market/professionals` | public | Verified-professional directory by trade or locality. |
| GET | `/api/v1/auth/market/professionals/:id` | public | Public profile. |
| GET | `/api/v1/auth/market/professionals/:id/trust` | public | Public trust page data (trust-v1 factors). |
| GET | `/api/v1/auth/market/slots` | public | Free one-hour windows for a trade, locality and optionally a professional. |
| GET | `/api/v1/auth/market/help/assistant` | public | Help assistant topics (`help-faq-v1`). |
| POST | `/api/v1/auth/market/help/assistant` | public | Answer a help question or topic in the page language (rule-based; medical and legal questions refused). |
| GET | `/api/v1/auth/market/payments/config` | signed in | Which payment choices are on (Razorpay test mode, demo UPI, cash). |

## Customer
| Method | Path | Who | Purpose |
|---|---|---|---|
| GET | `/api/v1/auth/market/addresses` | customer | Saved addresses. |
| POST | `/api/v1/auth/market/addresses` | customer | Save an address. |
| POST | `/api/v1/auth/market/addresses/:id/remove` | customer | Remove an address. |
| POST | `/api/v1/auth/market/holds` | customer | Hold a slot for 10 minutes while booking. |
| GET | `/api/v1/auth/market/bookings` | customer | The customer's bookings with bill, history, tracking state and review. |
| POST | `/api/v1/auth/market/bookings` | customer | Book (best match or a chosen professional); idempotent by key. |
| POST | `/api/v1/auth/market/bookings/:id/cancel` | customer | Cancel; a visit charge applies after "On my way". |
| POST | `/api/v1/auth/market/bookings/:id/no-show` | customer | Report that the professional did not come. |
| POST | `/api/v1/auth/market/bookings/:id/retry` | customer | Search again after no one accepted. |
| POST | `/api/v1/auth/market/bookings/:id/reschedule` | customer | Move to another free window. |
| POST | `/api/v1/auth/market/bookings/:id/items/:item` | customer | Approve or decline proposed extra work. |
| POST | `/api/v1/auth/market/bookings/:id/pay` | customer | Pay in cash, or demo UPI when no Razorpay keys are set. |
| POST | `/api/v1/auth/market/bookings/:id/pay/order` | customer | Create a Razorpay order; the server decides the amount. |
| POST | `/api/v1/auth/market/bookings/:id/pay/verify` | customer | Verify the checkout signature and the payment, then close the booking. |
| POST | `/api/v1/auth/market/bookings/:id/dispute` | customer | Raise a dispute with a reason. |
| POST | `/api/v1/auth/market/bookings/:id/review` | customer | Rate a closed job (a low rating needs a reason). |
| POST | `/api/v1/auth/market/bookings/:id/review/edit` | customer | Edit within 48 hours. |
| POST | `/api/v1/auth/market/bookings/:id/rework` | customer | Ask for rework within 7 days. |

## Shared by customers and professionals
| Method | Path | Who | Purpose |
|---|---|---|---|
| POST | `/api/v1/auth/market/bookings/:id/report` | member | Report a problem or SOS (always shows 112 guidance). |
| GET | `/api/v1/auth/market/bookings/:id/chat` | member (party) | Booking chat (contact details masked before storage). |
| POST | `/api/v1/auth/market/bookings/:id/chat` | member (party) | Send a message (10 a minute). |
| GET | `/api/v1/auth/market/chats/unread` | member | Unread counts. |
| GET | `/api/v1/auth/market/bookings/:id/track` | member (party) | Trip stage and latest location (shared only on the way). |
| GET | `/api/v1/auth/market/bookings/:id/track/stream` | member (party) | Server-sent events for live tracking. |
| GET | `/api/v1/auth/market/bookings/:id/receipt` | member (party), staff: receipts.read | Receipt data (numbered once, immutable snapshot). |
| GET | `/api/v1/auth/market/bookings/:id/receipt.pdf` | member (party), staff: receipts.read | Receipt PDF. |
| GET | `/api/v1/auth/market/notifications` | member | Notifications derived from booking events. |
| POST | `/api/v1/auth/market/notifications/read` | member | Mark all read. |
| GET | `/api/v1/auth/market/tickets` | member | The person's help requests. |
| POST | `/api/v1/auth/market/tickets` | member | Open a help request. |
| GET | `/api/v1/auth/market/tickets/:id` | member (owner) | One request with messages. |
| POST | `/api/v1/auth/market/tickets/:id/messages` | member (owner) | Reply. |
| POST | `/api/v1/auth/market/tickets/:id/close` | member (owner) | Close. |

## Professional
| Method | Path | Who | Purpose |
|---|---|---|---|
| GET | `/api/v1/auth/market/pro/summary` | professional | Dashboard: application, skills, profile, counts. |
| PATCH | `/api/v1/auth/market/pro/profile` | professional | Base locality, radius, visit charge (inside the trade band), availability, bio. |
| GET | `/api/v1/auth/market/pro/availability` | professional | Weekly hours, time off, daily cap, online state. |
| PATCH | `/api/v1/auth/market/pro/availability` | professional | Change weekly hours and daily cap. |
| POST | `/api/v1/auth/market/pro/time-off` | professional | Add time off. |
| POST | `/api/v1/auth/market/pro/time-off/:id/remove` | professional | Remove time off. |
| POST | `/api/v1/auth/market/pro/online` | professional | Go online or offline. |
| GET | `/api/v1/auth/market/pro/bookings` | professional | Offers and jobs. |
| POST | `/api/v1/auth/market/pro/bookings/:id/:action` | professional (assigned) | `accept`, `decline`, `on-the-way`, `arrived`, `start` (customer's code), `items` (propose extra work), `complete`, `cancel` (with reason), `cash-received`, `rate-customer`, `rework` (answer), `customer-absent`, `absent-cancel`. |
| POST | `/api/v1/auth/market/pro/bookings/:id/location` | professional (assigned) | Share a location point while on the way (consent asked first; points deleted after 24 h). |
| POST | `/api/v1/auth/market/pro/bookings/:id/simulate-travel` | professional (assigned) | Demo-only simulated trip (`DEMO_TOOLS=on`, never in production). |
| GET | `/api/v1/auth/market/pro/earnings` | professional | Earnings by week or month from closed jobs. |
| GET | `/api/v1/auth/market/pro/history` | professional | Finished jobs with published reviews. |
| GET | `/api/v1/auth/market/pro/payouts` | professional | Owed from online payments, paid out, cash, payouts. |
| GET | `/api/v1/auth/market/pro/trust` | professional | Own trust-v1 breakdown and history. |

## Staff (`/api/v1/auth/market/staff`)
| Method | Path | Who | Purpose |
|---|---|---|---|
| GET | `/api/v1/auth/market/staff/overview` | staff: overview.read | Platform counts. |
| GET | `/api/v1/auth/market/staff/bookings` | staff: bookings.read | All bookings. |
| POST | `/api/v1/auth/market/staff/bookings/:id/resolve` | staff: disputes.resolve | Resolve a dispute with a reason and an outcome. |
| GET | `/api/v1/auth/market/staff/bookings/:id/chat` | staff: chat.dispute_read | Read a booking chat, only while disputed (logged, shown to both sides). |
| GET | `/api/v1/auth/market/staff/complaints` | staff: reports.manage | Problem reports, urgent first. |
| POST | `/api/v1/auth/market/staff/complaints/:id/close` | staff: reports.manage | Close a report. |
| GET | `/api/v1/auth/market/staff/tickets` | staff: tickets.manage | Support queue. |
| GET | `/api/v1/auth/market/staff/tickets/:id` | staff: tickets.manage | One request. |
| POST | `/api/v1/auth/market/staff/tickets/:id/messages` | staff: tickets.manage | Reply. |
| POST | `/api/v1/auth/market/staff/tickets/:id/close` | staff: tickets.manage | Close with a reason. |
| GET | `/api/v1/auth/market/staff/fraud/signals` | staff: fraud.read | AI-04 signal queue (advisory). |
| GET | `/api/v1/auth/market/staff/fraud/signals/:id` | staff: fraud.read | One signal with evidence and trail. |
| POST | `/api/v1/auth/market/staff/fraud/signals/:id/actions` | staff: fraud.read | Note, investigate, escalate, dismiss or resolve, with a reason. |
| POST | `/api/v1/auth/market/staff/fraud/run` | staff: fraud.run | Run the rules now. |
| GET | `/api/v1/auth/market/staff/professionals` | staff: professionals.read | Professional directory. |
| GET | `/api/v1/auth/market/staff/accounts` | staff: customers.read or professionals.read | Search people (contacts masked). |
| GET | `/api/v1/auth/market/staff/accounts/:id` | staff: customers.read or professionals.read | One person's history. |
| POST | `/api/v1/auth/market/staff/accounts/:id/suspend` | staff: accounts.suspend | Suspend with a reason (sessions end; open work moved). |
| POST | `/api/v1/auth/market/staff/accounts/:id/reactivate` | staff: accounts.suspend | Reactivate with a reason. |
| GET | `/api/v1/auth/market/staff/cases/:owner/physical` | staff: verification.review | Physical-check state and visits for a case. |
| POST | `/api/v1/auth/market/staff/cases/:owner/visits` | staff: verification.review | Schedule a visit. |
| POST | `/api/v1/auth/market/staff/visits/:id/record` | staff: verification.review | Record Passed or Failed with notes. |
| POST | `/api/v1/auth/market/staff/visits/:id/cancel` | staff: verification.review | Cancel with a reason. |
| GET | `/api/v1/auth/market/staff/payouts` | staff: payouts.manage | Owed amounts and payouts. |
| POST | `/api/v1/auth/market/staff/payouts` | staff: payouts.manage | Prepare a payout for a professional. |
| POST | `/api/v1/auth/market/staff/payouts/:id/paid` | staff: payouts.manage | Mark paid with a transfer reference and reason (no money moves). |
| POST | `/api/v1/auth/market/staff/payouts/:id/cancel` | staff: payouts.manage | Cancel with a reason. |
| GET | `/api/v1/auth/market/staff/analytics` | staff: analytics.money or analytics.operations | Counts from real rows; sections by role. |
| GET | `/api/v1/auth/market/staff/audit` | staff: audit.read | Audit log with filters. |
| GET | `/api/v1/auth/market/staff/catalogue` | staff: catalogue.manage | Full catalogue including retired items. |
| GET | `/api/v1/auth/market/staff/catalogue/audit` | staff: catalogue.manage | Recent catalogue changes. |
| PATCH | `/api/v1/auth/market/staff/catalogue/trades/:trade` | staff: catalogue.manage | Visit-charge band. |
| PATCH | `/api/v1/auth/market/staff/catalogue/trades/:trade/physical-check` | staff: catalogue.manage | Require a physical check for the trade. |
| POST | `/api/v1/auth/market/staff/catalogue/services` | staff: catalogue.manage | Add a price card. |
| PATCH | `/api/v1/auth/market/staff/catalogue/services/:slug` | staff: catalogue.manage | Edit a price card. |
| POST | `/api/v1/auth/market/staff/catalogue/skills` | staff: catalogue.manage | Add a skill. |
| PATCH | `/api/v1/auth/market/staff/catalogue/skills/:slug` | staff: catalogue.manage | Edit or retire a skill. |
| POST | `/api/v1/auth/market/staff/catalogue/localities` | staff: catalogue.manage | Add a Pune locality. |
| PATCH | `/api/v1/auth/market/staff/catalogue/localities/:slug` | staff: catalogue.manage | Edit or retire a locality. |
| PATCH | `/api/v1/auth/market/staff/settings/:key` | staff: settings.edit | Change a rule number within its range, with a reason. |

## AI service (internal, `services/ai`, port 8100)
Called only by the API over the private network; never from a browser.

| Method | Path | Purpose |
|---|---|---|
| GET | `/health` | Liveness. |
| GET | `/v1/models` | Module versions and status (all advisory). |
| POST | `/v1/classify` | AI-03 `problem-lexicon-v2`. |
| POST | `/v1/help/rephrase` | Optional local-model rewording of a fixed help answer (off by default). |
| POST | `/v1/documents/analyze` | AI-01 `doc-v1` screening of one image. |
| POST | `/v1/documents/compare` | AI-01 near-duplicate check against signatures. |
| POST | `/v1/videos/analyze` | AI-02 `video-v2` screening of one clip. |
| POST | `/v1/videos/compare` | AI-02 duplicate-video check. |
