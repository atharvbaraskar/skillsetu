-- 008 Platform settings: the business-rule numbers of PRODUCT_BLUEPRINT §7, in one
-- place, editable by a super-admin with a reason. Every change is kept in
-- settings_audit. Idempotent: replayed on every "up"; existing values are kept.
CREATE TABLE IF NOT EXISTS marketplace.settings (
  key text PRIMARY KEY CHECK (key ~ '^[a-z][a-z0-9_]{2,60}$'),
  value integer NOT NULL CHECK (value BETWEEN 0 AND 100000000),
  unit text NOT NULL CHECK (unit IN ('minutes','hours','days','count','paise')),
  min_value integer NOT NULL,
  max_value integer NOT NULL,
  updated_by uuid REFERENCES identity_v3.accounts(id),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (min_value <= max_value AND value BETWEEN min_value AND max_value)
);

CREATE TABLE IF NOT EXISTS marketplace.settings_audit (
  id bigserial PRIMARY KEY,
  key text NOT NULL REFERENCES marketplace.settings(key),
  old_value integer NOT NULL,
  new_value integer NOT NULL,
  changed_by uuid NOT NULL REFERENCES identity_v3.accounts(id),
  reason text NOT NULL CHECK (length(reason) BETWEEN 5 AND 300),
  changed_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS settings_audit_key ON marketplace.settings_audit(key, changed_at DESC);

-- Values approved by the team on 9 Dec 2026 (blueprint §7, §15). Bounds stop an
-- accidental edit from making a rule meaningless (for example a 0-minute offer).
INSERT INTO marketplace.settings (key, value, unit, min_value, max_value) VALUES
  ('offer_window_asap_minutes', 10, 'minutes', 2, 60),
  ('offer_window_scheduled_minutes', 30, 'minutes', 5, 240),
  ('max_offers_per_booking', 3, 'count', 1, 10),
  ('slot_hold_minutes', 10, 'minutes', 2, 60),
  ('late_arrival_free_cancel_minutes', 30, 'minutes', 5, 180),
  ('auto_complete_hours', 24, 'hours', 1, 168),
  ('rework_claim_days', 7, 'days', 1, 30),
  ('review_edit_hours', 48, 'hours', 0, 168),
  ('dispute_first_response_hours', 24, 'hours', 1, 168),
  ('dispute_resolution_hours', 72, 'hours', 1, 720),
  ('daily_job_cap_default', 6, 'count', 1, 20),
  ('platform_fee_paise', 0, 'paise', 0, 100000)
ON CONFLICT (key) DO NOTHING;

GRANT SELECT ON marketplace.settings TO skillsetu_v2_app;
GRANT UPDATE(value, updated_by, updated_at) ON marketplace.settings TO skillsetu_v2_app;
GRANT SELECT, INSERT ON marketplace.settings_audit TO skillsetu_v2_app;
GRANT USAGE ON SEQUENCE marketplace.settings_audit_id_seq TO skillsetu_v2_app;
