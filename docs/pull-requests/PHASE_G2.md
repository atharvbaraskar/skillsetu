# Phase G2: pay online, receipts and payouts in the web app and staff console, e2e, docs

**Branch** `pr/phase-g2-payments-web` → **base** `pr/phase-g1-payments-api`. About 780 changed lines.

## What
- **`apps/web/app/payments.tsx`:**
  - `usePaymentConfig()` (cash only until the server answers);
  - **Pay online (test mode)**: loads Razorpay Checkout only when tapped, asks the server for the order, opens Checkout without prefilled contact details, and sends the result to `/pay/verify`. Dismissing or failing shows a toast; a missing script shows "payment service not reachable";
  - **Receipt (PDF)**: fetched with the session and saved from a blob (plain links fail the API's origin check).
- **Customer bookings:** the online button replaces **Pay with UPI (demo)** when test keys are set; **I paid cash** stays; the cancellation-charge payment uses the same buttons; the bill shows a separate "SkillSetu platform fee" line when above 0 and "paid online, Razorpay test mode" when paid that way; a receipt button on paid bookings.
- **Professional:** a **Payouts** panel on Earnings (owed from online payments, paid out, cash collected, demo UPI, recent payouts); a receipt button in Job history; "paid by" knows online payments; the "payouts come later" note is gone.
- **Staff console:** a **Payouts** tab (finance and super admin): owed per professional with **Prepare payout** (confirm), payouts with **Mark paid** (transfer reference and reason) and **Cancel** (reason and confirm), "No real money moves" stated at the top; **Receipt** download on paid bookings for finance, support and super admin.
- **Shared:** `downloadFile()` and 12 new error messages in en/hi/mr in `packages/ui/src/api.ts`; a `CreditCard` icon.
- **e2e `tests/e2e/payments.spec.ts`:** demo payment, receipt download and PDF header, Hindi label, professional Payouts panel and Job history receipt, staff Payouts page and staff receipt; axe at 390 and 1366 px. With test keys set it stubs Checkout and dismisses it, so no payment is attempted.
- **Docs:** PROJECT_STATE, TEST_REPORT, VISION_TRACEABILITY (OPS-03, OPS-05), PRODUCT_BLUEPRINT decisions, DEMO_SCRIPT (Phase G walkthrough), AI_EVALUATION_REPORT (no AI change), SESSION_LOG.

## Checks run
- `npm run typecheck`, `npm run lint`, `npm test` pass.
- `npx playwright test -c playwright.stack.config.ts tests/e2e/payments.spec.ts` → 2/2 (without keys).
- Regressions `policies`, `tracking`, `booking-flow`, `a11y-signed-in`, `fraud` → 10/10.
- Web `next build` and admin `vite build` pass.

## Known gaps
- Not yet run with real Razorpay test keys (none in `.env`).
- The staff console shows no menu at 390 px; this existed before Phase G and is left for Phase H/I.

🤖 Generated with [Claude Code](https://claude.com/claude-code)
