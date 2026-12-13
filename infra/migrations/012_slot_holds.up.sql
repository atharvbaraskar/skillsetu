-- 012 Slot holds (PRODUCT_BLUEPRINT §7.3, §9): opening the review step holds one
-- professional's one-hour window for slot_hold_minutes, so two customers cannot pay
-- attention to the same window at once. A hold is used by the booking it becomes,
-- or simply expires. Idempotent: replayed on every "up".
CREATE TABLE IF NOT EXISTS marketplace.slot_holds (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  customer uuid NOT NULL REFERENCES identity_v3.accounts(id),
  professional uuid NOT NULL REFERENCES identity_v3.accounts(id),
  trade text NOT NULL REFERENCES identity_v3.service_categories(slug),
  slot_start timestamptz NOT NULL,
  expires_at timestamptz NOT NULL,
  booking uuid REFERENCES marketplace.bookings(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (expires_at > created_at)
);
CREATE INDEX IF NOT EXISTS slot_holds_pro ON marketplace.slot_holds(professional, slot_start, expires_at);
CREATE INDEX IF NOT EXISTS slot_holds_customer ON marketplace.slot_holds(customer, created_at DESC);

GRANT SELECT, INSERT ON marketplace.slot_holds TO skillsetu_v2_app;
GRANT UPDATE(booking, expires_at) ON marketplace.slot_holds TO skillsetu_v2_app;
