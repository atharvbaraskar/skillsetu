# Phase G1: Razorpay test-mode payments, receipts, earnings ledger and payouts API (migration 021)

**Branch** `pr/phase-g1-payments-api` → **base** `pr/phase-f2-voice-chat-web`. About 1,350 changed lines (93 of them the font licence, 181 the lockfile).

## What
- **Migration 021** (the rollback drops the two triggers and withdraws access; every row is kept):
  - `bookings.payment_method` may be `razorpay`; `bookings.platform_fee_paise` is fixed from the `platform_fee_paise` setting by a BEFORE INSERT trigger (0 in the pilot);
  - `payments` (one row per Razorpay order: purpose bill or cancel_charge, amount, order and payment ids, Created/Paid/Failed, checkout or webhook), `payment_webhooks` (event id, event, ids, outcome only: no payload);
  - `receipts` (number `SSR-YYYY-NNNNNN` from a sequence, immutable JSON snapshot);
  - `earnings_ledger` (one row per paid job or paid cancellation charge, written by an AFTER UPDATE trigger when the booking closes; UNIQUE booking and kind; settlement online, cash, simulated or unpaid) with a backfill of closed bookings;
  - `payouts` (ref `PO-XXXXXX`, professional, amount, jobs, Pending/Paid/Cancelled, who prepared, who decided, transfer reference, reason; one pending payout per professional).
- **`services/api/src/payments.ts`:**
  - a Razorpay provider (orders, payment fetch, capture; HMAC-SHA256 checks with timing-safe compare) that throws on any key that is not `rzp_test_`; errors log only the status and a redacted path;
  - `GET /payments/config` (online or demo UPI, cash always);
  - `POST /bookings/:id/pay/order` (customer only; the server decides the amount; reuses an open order for the same amount);
  - `POST /bookings/:id/pay/verify` (signature, then fetch the payment, check order, amount and INR, capture if authorised, then settle);
  - `POST /api/v1/webhooks/razorpay` (raw body, own signature, 64 kb, rate limited per IP hash, event-id dedupe under an advisory lock; `payment.captured` and `order.paid` settle, `payment.failed` marks the order Failed).
  - `settle()` locks the payment row and is idempotent; a payment for an already-closed booking is recorded with a "support will refund it" event.
- **`services/api/src/receipts.ts`:** `GET /bookings/:id/receipt` and `/receipt.pdf` for the customer, the professional and finance, support or super admin staff; 409 `no_receipt` until paid. pdfkit with Noto Sans and Noto Sans Devanagari (OFL, in `services/api/assets/fonts`), script-run rendering for Hindi and Marathi labels.
- **`services/api/src/payouts.ts`:** `GET /pro/payouts`; `GET/POST /staff/payouts`, `POST /staff/payouts/:id/paid` (reference 3–100, reason 5–300), `POST /staff/payouts/:id/cancel` (reason) for finance and super admin only. Each decision writes `payout_prepared`, `payout_marked_paid` or `payout_cancelled` to `auth_audit`.
- **`marketplace.ts`:** `upi-simulated` is refused (409 `use_online_payment`) when test keys are set; booking totals include the platform fee snapshot.
- **`server.ts`:** `RAZORPAY_KEY_ID` (must be `rzp_test_…`), `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`, all three or none; an invalid config prints variable names only. `.env.example` and `compose.yaml` gain the empty entries.

## Decisions
- **The frontend is never trusted.** A booking closes only after the server checks the signature and Razorpay's own record of the payment (or a signed webhook).
- **The webhook lives outside `/api/v1/auth`.** Razorpay cannot send our Origin or `X-SkillSetu-Request` header; it authenticates with its own HMAC and is rate limited.
- **The ledger is written by the database**, so every way a booking closes is covered exactly once.
- **Only online money is owed.** Cash is already with the professional; the demo button collected nothing.
- **No payer details go to Razorpay or our logs.** Checkout is not prefilled; webhook payloads are not stored.

## Checks run
- `npm run typecheck`, `npm run lint` and `npm test` (9/9 + 19/19) pass.
- Integration, all 13 together on a disposable PostGIS 16: `node node_modules/tsx/dist/cli.mjs --test --test-concurrency=1 services/api/test/*.integration.ts` → 13/13. The new `payments.integration.ts` runs against a local stand-in for Razorpay's API (no keys, no internet): signatures, mismatch, capture, idempotent checkout plus webhook, duplicate, unknown and failed events, cash, fee snapshot, receipts and access, payouts, roles, audit rows, rollback and re-apply.
- `npm run build --workspace @skillsetu/api` passes.

## Not done here
- A real Razorpay test payment: the team adds its own **test** keys to `.env`. Webhooks need a public URL (a tunnel is an external service and needs approval).
- The CSP entries for `checkout.razorpay.com` come with the strict CSP in Phase I.

## Dev-database note
021 was applied with `scripts/run-api-host.ps1 -Migrate`; 299 bookings and 121 accounts were kept, and 130 ledger rows were backfilled.

🤖 Generated with [Claude Code](https://claude.com/claude-code)
