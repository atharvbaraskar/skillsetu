-- Offline rollback keeps every payment, webhook record, receipt, payout and ledger row, and the
-- platform-fee column. It withdraws runtime access and removes the two triggers: without access to
-- the ledger, the ledger trigger would make every booking close fail.
DROP TRIGGER IF EXISTS ledger_entry ON marketplace.bookings;
DROP TRIGGER IF EXISTS booking_fee_snapshot ON marketplace.bookings;
REVOKE ALL ON marketplace.payments, marketplace.payment_webhooks, marketplace.receipts,
  marketplace.payouts, marketplace.earnings_ledger FROM skillsetu_v2_app;
REVOKE ALL ON SEQUENCE marketplace.receipt_seq FROM skillsetu_v2_app;
