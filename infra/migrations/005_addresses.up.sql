-- 005 Saved customer addresses (owner-only). Idempotent: the migrator replays it
-- on every "up" after the marketplace schema is live.
CREATE TABLE IF NOT EXISTS marketplace.addresses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner uuid NOT NULL REFERENCES identity_v3.accounts(id),
  label text NOT NULL CHECK (length(trim(label)) BETWEEN 1 AND 40),
  line text NOT NULL CHECK (length(trim(line)) BETWEEN 3 AND 300),
  locality text REFERENCES marketplace.localities(slug),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS addresses_owner ON marketplace.addresses(owner, created_at DESC);

-- A customer removing their own address deletes it (their data, their request).
GRANT SELECT, INSERT, UPDATE, DELETE ON marketplace.addresses TO skillsetu_v2_app;
