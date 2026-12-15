-- AI-04 fraud signals (fraud-rules-v1). Idempotent: replayed on every "up". Adds only.
-- A signal is an explainable pattern found in recorded events. It is advice for staff:
-- nothing here suspends, blocks, penalises or changes anyone's trust score. Staff decide
-- (Investigate / Dismiss / Resolve / Escalate), and every action needs a reason.

-- Rule thresholds live in the existing settings table (super-admin edits them with a reason;
-- settings_audit keeps every change). Percent is a new unit for the bill rule.
ALTER TABLE marketplace.settings DROP CONSTRAINT IF EXISTS settings_unit_check;
-- This file is replayed on every "up", after later migrations ran: the list must include every
-- unit added since (019: km_per_hour, metres), or existing settings would fail the check.
ALTER TABLE marketplace.settings ADD CONSTRAINT settings_unit_check
  CHECK (unit IN ('minutes','hours','days','count','paise','percent','km_per_hour','metres'));

INSERT INTO marketplace.settings (key, value, unit, min_value, max_value) VALUES
  ('fraud_urgent_burst_count', 4, 'count', 2, 50),
  ('fraud_urgent_burst_minutes', 60, 'minutes', 10, 1440),
  ('fraud_cancel_count', 3, 'count', 2, 30),
  ('fraud_cancel_days', 30, 'days', 1, 180),
  ('fraud_bill_median_percent', 250, 'percent', 120, 1000),
  ('fraud_bill_min_samples', 5, 'count', 3, 500),
  ('fraud_bill_window_days', 90, 'days', 7, 365),
  ('fraud_review_pair_count', 3, 'count', 2, 30),
  ('fraud_review_pair_days', 30, 'days', 1, 365)
ON CONFLICT (key) DO NOTHING;

CREATE TABLE IF NOT EXISTS marketplace.fraud_signals (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  rule text NOT NULL CHECK (rule IN ('urgent_burst','repeat_cancellation','bill_outlier','review_pair','duplicate_identity','location_jump')),
  rule_version text NOT NULL CHECK (rule_version ~ '^[a-z0-9-]{1,24}$'),
  subject uuid NOT NULL REFERENCES identity_v3.accounts(id),
  subject_role text NOT NULL CHECK (subject_role IN ('customer','professional')),
  -- What one signal is about beyond the person: a booking, the other party of a review pair,
  -- an evidence file, or '' when the pattern is about the person as a whole.
  scope text NOT NULL DEFAULT '' CHECK (length(scope) <= 80),
  severity text NOT NULL CHECK (severity IN ('low','medium','high')),
  summary text NOT NULL CHECK (length(trim(summary)) BETWEEN 5 AND 400),
  -- Counts, thresholds and record ids only; no free text from customers or documents.
  evidence jsonb NOT NULL CHECK (jsonb_typeof(evidence)='object'),
  status text NOT NULL DEFAULT 'Open' CHECK (status IN ('Open','Investigating','Escalated','Dismissed','Resolved')),
  latest_event_at timestamptz NOT NULL,
  first_seen timestamptz NOT NULL DEFAULT now(),
  last_seen timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
-- At most one open signal per rule, person and scope; a closed one can be followed by a new
-- signal only when newer events arrive.
CREATE UNIQUE INDEX IF NOT EXISTS fraud_signals_open ON marketplace.fraud_signals(rule, subject, scope)
  WHERE status IN ('Open','Investigating','Escalated');
CREATE INDEX IF NOT EXISTS fraud_signals_queue ON marketplace.fraud_signals(status, severity, last_seen DESC);

-- Every staff action on a signal, with its reason: the signal's audit trail.
CREATE TABLE IF NOT EXISTS marketplace.fraud_actions (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  signal uuid NOT NULL REFERENCES marketplace.fraud_signals(id),
  actor uuid NOT NULL REFERENCES identity_v3.accounts(id),
  action text NOT NULL CHECK (action IN ('note','investigate','escalate','dismiss','resolve')),
  from_status text NOT NULL,
  to_status text NOT NULL,
  reason text NOT NULL CHECK (length(trim(reason)) BETWEEN 5 AND 500),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS fraud_actions_signal ON marketplace.fraud_actions(signal, id);

GRANT SELECT, INSERT ON marketplace.fraud_signals TO skillsetu_v2_app;
GRANT UPDATE(severity, summary, evidence, status, latest_event_at, last_seen, updated_at) ON marketplace.fraud_signals TO skillsetu_v2_app;
GRANT SELECT, INSERT ON marketplace.fraud_actions TO skillsetu_v2_app;
