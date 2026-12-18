-- Payments, receipts, the earnings ledger and payouts (Phase G). Idempotent: replayed on every "up".
-- Razorpay runs in TEST MODE only: no real money moves. The server creates the order and
-- confirms a payment only after checking Razorpay's signature (and the payment itself), or a
-- signed webhook. The browser is never trusted to say a payment succeeded.

-- 1. Bookings: online payments and a platform-fee snapshot taken when the booking is created.
ALTER TABLE marketplace.bookings DROP CONSTRAINT IF EXISTS bookings_payment_method_check;
ALTER TABLE marketplace.bookings ADD CONSTRAINT bookings_payment_method_check
  CHECK (payment_method IN ('cash','upi-simulated','razorpay'));
ALTER TABLE marketplace.bookings ADD COLUMN IF NOT EXISTS platform_fee_paise integer NOT NULL DEFAULT 0
  CHECK (platform_fee_paise BETWEEN 0 AND 100000);

CREATE OR REPLACE FUNCTION marketplace.booking_fee_snapshot() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  NEW.platform_fee_paise := coalesce((SELECT value FROM marketplace.settings WHERE key='platform_fee_paise'), 0);
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS booking_fee_snapshot ON marketplace.bookings;
CREATE TRIGGER booking_fee_snapshot BEFORE INSERT ON marketplace.bookings
  FOR EACH ROW EXECUTE FUNCTION marketplace.booking_fee_snapshot();

-- 2. Online payments (one row per Razorpay order).
CREATE TABLE IF NOT EXISTS marketplace.payments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  booking uuid NOT NULL REFERENCES marketplace.bookings(id),
  customer uuid NOT NULL REFERENCES identity_v3.accounts(id),
  provider text NOT NULL CHECK (provider IN ('razorpay')),
  mode text NOT NULL CHECK (mode IN ('test')),
  purpose text NOT NULL CHECK (purpose IN ('bill','cancel_charge')),
  amount_paise integer NOT NULL CHECK (amount_paise > 0),
  currency text NOT NULL DEFAULT 'INR' CHECK (currency = 'INR'),
  order_id text NOT NULL UNIQUE CHECK (order_id ~ '^order_[A-Za-z0-9]{6,40}$'),
  payment_id text UNIQUE CHECK (payment_id ~ '^pay_[A-Za-z0-9]{6,40}$'),
  status text NOT NULL DEFAULT 'Created' CHECK (status IN ('Created','Paid','Failed')),
  confirmed_via text CHECK (confirmed_via IN ('checkout','webhook')),
  created_at timestamptz NOT NULL DEFAULT now(),
  paid_at timestamptz
);
CREATE INDEX IF NOT EXISTS payments_booking ON marketplace.payments(booking, created_at DESC);

-- Every webhook delivery, keyed by Razorpay's event id, so a repeated delivery changes nothing.
-- Only ids and the outcome are kept, never the payload (it can hold the payer's contact details).
CREATE TABLE IF NOT EXISTS marketplace.payment_webhooks (
  event_id text PRIMARY KEY CHECK (length(event_id) BETWEEN 4 AND 80),
  event text NOT NULL CHECK (length(event) <= 60),
  order_id text,
  payment_id text,
  outcome text NOT NULL CHECK (outcome IN ('settled','already_settled','failed','ignored','unknown_order','amount_mismatch')),
  received_at timestamptz NOT NULL DEFAULT now()
);

-- 3. Receipts: numbered once, with an immutable snapshot of what was billed and paid.
CREATE SEQUENCE IF NOT EXISTS marketplace.receipt_seq;
CREATE TABLE IF NOT EXISTS marketplace.receipts (
  booking uuid PRIMARY KEY REFERENCES marketplace.bookings(id),
  number text NOT NULL UNIQUE CHECK (number ~ '^SSR-[0-9]{4}-[0-9]{6}$'),
  issued_at timestamptz NOT NULL DEFAULT now(),
  snapshot jsonb NOT NULL
);

-- 4. Payouts: SkillSetu owes a professional what it collected online for their jobs.
--    No real money moves in the pilot; finance records a payout made outside SkillSetu.
CREATE TABLE IF NOT EXISTS marketplace.payouts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  ref text NOT NULL UNIQUE CHECK (ref ~ '^PO-[A-Z0-9]{6}$'),
  professional uuid NOT NULL REFERENCES identity_v3.accounts(id),
  amount_paise integer NOT NULL CHECK (amount_paise > 0),
  jobs integer NOT NULL CHECK (jobs > 0),
  status text NOT NULL DEFAULT 'Pending' CHECK (status IN ('Pending','Paid','Cancelled')),
  created_by uuid NOT NULL REFERENCES identity_v3.accounts(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  decided_by uuid REFERENCES identity_v3.accounts(id),
  decided_at timestamptz,
  reference text CHECK (length(reference) BETWEEN 3 AND 100),
  reason text CHECK (length(reason) BETWEEN 5 AND 300),
  CHECK ((status = 'Pending') = (decided_at IS NULL)),
  CHECK (status <> 'Paid' OR (reference IS NOT NULL AND reason IS NOT NULL)),
  CHECK (status <> 'Cancelled' OR reason IS NOT NULL)
);
CREATE UNIQUE INDEX IF NOT EXISTS payouts_one_pending ON marketplace.payouts(professional) WHERE status = 'Pending';

-- 5. Earnings ledger: one row per paid job (or paid late-cancellation charge), written by the
--    database when the booking closes, so every path that closes a booking is covered.
--    amount_paise is the professional's share (approved bill lines); fee_paise is the platform's.
CREATE TABLE IF NOT EXISTS marketplace.earnings_ledger (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  professional uuid NOT NULL REFERENCES identity_v3.accounts(id),
  booking uuid NOT NULL REFERENCES marketplace.bookings(id),
  kind text NOT NULL CHECK (kind IN ('job','cancel_charge')),
  amount_paise integer NOT NULL CHECK (amount_paise >= 0),
  fee_paise integer NOT NULL DEFAULT 0 CHECK (fee_paise >= 0),
  -- online: collected by SkillSetu through Razorpay (test mode) and owed to the professional;
  -- cash: the professional already holds it; simulated: the demo UPI button, nothing collected;
  -- unpaid: closed without payment (a dispute decided for the customer).
  settlement text NOT NULL CHECK (settlement IN ('online','cash','simulated','unpaid')),
  payout uuid REFERENCES marketplace.payouts(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (booking, kind)
);
CREATE INDEX IF NOT EXISTS earnings_ledger_professional ON marketplace.earnings_ledger(professional, created_at DESC);
CREATE INDEX IF NOT EXISTS earnings_ledger_unpaid ON marketplace.earnings_ledger(professional) WHERE settlement = 'online' AND payout IS NULL;

CREATE OR REPLACE FUNCTION marketplace.ledger_entry() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE settle text := CASE
    WHEN NEW.payment_status <> 'Paid' THEN 'unpaid'
    WHEN NEW.payment_method = 'razorpay' THEN 'online'
    WHEN NEW.payment_method = 'cash' THEN 'cash'
    ELSE 'simulated' END;
BEGIN
  IF NEW.status = 'Closed' AND OLD.status IS DISTINCT FROM 'Closed' THEN
    INSERT INTO marketplace.earnings_ledger(professional, booking, kind, amount_paise, fee_paise, settlement)
    SELECT NEW.professional, NEW.id, 'job',
      coalesce((SELECT sum(i.quantity * i.unit_paise) FROM marketplace.bill_items i
                WHERE i.booking = NEW.id AND i.approval IN ('Included','Approved')), 0),
      CASE WHEN NEW.payment_status = 'Paid' THEN NEW.platform_fee_paise ELSE 0 END, settle
    ON CONFLICT (booking, kind) DO NOTHING;
  ELSIF NEW.status = 'Cancelled' AND NEW.payment_status = 'Paid' AND OLD.payment_status <> 'Paid' AND coalesce(NEW.cancel_charge_paise, 0) > 0 THEN
    INSERT INTO marketplace.earnings_ledger(professional, booking, kind, amount_paise, settlement)
    VALUES (NEW.professional, NEW.id, 'cancel_charge', NEW.cancel_charge_paise, settle)
    ON CONFLICT (booking, kind) DO NOTHING;
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS ledger_entry ON marketplace.bookings;
CREATE TRIGGER ledger_entry AFTER UPDATE OF status, payment_status ON marketplace.bookings
  FOR EACH ROW EXECUTE FUNCTION marketplace.ledger_entry();

-- Bookings closed before this migration enter the ledger once (replay-safe).
INSERT INTO marketplace.earnings_ledger(professional, booking, kind, amount_paise, fee_paise, settlement, created_at)
SELECT b.professional, b.id, 'job',
  coalesce((SELECT sum(i.quantity * i.unit_paise) FROM marketplace.bill_items i WHERE i.booking = b.id AND i.approval IN ('Included','Approved')), 0),
  0,
  CASE WHEN b.payment_status <> 'Paid' THEN 'unpaid' WHEN b.payment_method = 'razorpay' THEN 'online' WHEN b.payment_method = 'cash' THEN 'cash' ELSE 'simulated' END,
  coalesce(b.closed_at, b.updated_at)
FROM marketplace.bookings b WHERE b.status = 'Closed'
ON CONFLICT (booking, kind) DO NOTHING;

GRANT SELECT, INSERT, UPDATE ON marketplace.payments TO skillsetu_v2_app;
GRANT SELECT, INSERT ON marketplace.payment_webhooks TO skillsetu_v2_app;
GRANT SELECT, INSERT ON marketplace.receipts TO skillsetu_v2_app;
GRANT USAGE ON SEQUENCE marketplace.receipt_seq TO skillsetu_v2_app;
GRANT SELECT, INSERT, UPDATE ON marketplace.payouts TO skillsetu_v2_app;
GRANT SELECT, INSERT, UPDATE ON marketplace.earnings_ledger TO skillsetu_v2_app;
