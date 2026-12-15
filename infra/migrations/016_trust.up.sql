-- AI-05 trust-v1: explainable trust snapshots and recorded dispute outcomes.
-- Idempotent: replayed on every "up".

-- Who a staff dispute decision favoured. Only 'customer' (upheld against the professional)
-- lowers trust; 'shared' and 'professional' do not.
CREATE TABLE IF NOT EXISTS marketplace.dispute_outcomes (
  booking uuid PRIMARY KEY REFERENCES marketplace.bookings(id),
  outcome text NOT NULL CHECK (outcome IN ('customer','professional','shared')),
  decided_by uuid NOT NULL REFERENCES identity_v3.accounts(id),
  created_at timestamptz NOT NULL DEFAULT now()
);

-- One row each time a professional's recorded facts change. `facts` holds counts only
-- (no review text, no personal data) and is shown to the professional, not the public.
CREATE TABLE IF NOT EXISTS marketplace.trust_snapshots (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  professional uuid NOT NULL REFERENCES identity_v3.accounts(id),
  version text NOT NULL CHECK (version ~ '^[a-z0-9-]{1,20}$'),
  score numeric(5,1) NOT NULL CHECK (score BETWEEN 0 AND 100),
  factors jsonb NOT NULL CHECK (jsonb_typeof(factors)='array'),
  facts jsonb NOT NULL,
  fingerprint text NOT NULL,
  cause text NOT NULL CHECK (cause IN ('initial','booking_closed','review','dispute','skills','identity','reliability','method')),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS trust_snapshots_latest ON marketplace.trust_snapshots(professional, created_at DESC, id DESC);

GRANT SELECT, INSERT ON marketplace.dispute_outcomes, marketplace.trust_snapshots TO skillsetu_v2_app;
