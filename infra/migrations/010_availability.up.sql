-- 010 Professional availability (PRODUCT_BLUEPRINT §7.3, §8.2): weekly hours, time
-- off, online status for "as soon as possible", and a daily job cap. Matching and
-- the slot picker only offer windows inside these.
-- Idempotent: replayed on every "up"; existing rows are kept.

-- Weekly hours in IST minutes from midnight. day: 0 = Sunday ... 6 = Saturday.
CREATE TABLE IF NOT EXISTS marketplace.weekly_hours (
  owner uuid NOT NULL REFERENCES identity_v3.accounts(id),
  day smallint NOT NULL CHECK (day BETWEEN 0 AND 6),
  start_min smallint NOT NULL CHECK (start_min BETWEEN 0 AND 1439),
  end_min smallint NOT NULL CHECK (end_min BETWEEN 1 AND 1440),
  PRIMARY KEY (owner, day, start_min),
  CHECK (start_min < end_min)
);

CREATE TABLE IF NOT EXISTS marketplace.time_off (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner uuid NOT NULL REFERENCES identity_v3.accounts(id),
  starts_at timestamptz NOT NULL,
  ends_at timestamptz NOT NULL,
  note text NOT NULL DEFAULT '' CHECK (length(note) <= 120),
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (ends_at > starts_at AND ends_at - starts_at <= interval '60 days')
);
CREATE INDEX IF NOT EXISTS time_off_owner ON marketplace.time_off(owner, ends_at);

-- online: taking "as soon as possible" jobs right now. available (004) stays the
-- overall pause switch. daily_cap NULL means the platform default (settings).
ALTER TABLE marketplace.pro_profiles ADD COLUMN IF NOT EXISTS online boolean NOT NULL DEFAULT false;
ALTER TABLE marketplace.pro_profiles ADD COLUMN IF NOT EXISTS online_since timestamptz;
ALTER TABLE marketplace.pro_profiles ADD COLUMN IF NOT EXISTS daily_cap smallint CHECK (daily_cap BETWEEN 1 AND 10);

-- First run only: copy each approved professional's hours from the application they
-- were approved on, so nobody loses bookability when this table appears. Later runs
-- add nothing for professionals who already have hours.
INSERT INTO marketplace.weekly_hours (owner, day, start_min, end_min)
SELECT c.owner, (h->>'day')::smallint, (h->>'start')::smallint, (h->>'end')::smallint
FROM onboarding.cases c
JOIN onboarding.submissions s ON s.owner = c.owner AND s.revision = c.revision
CROSS JOIN LATERAL jsonb_array_elements(CASE WHEN jsonb_typeof(s.profile->'hours') = 'array' THEN s.profile->'hours' ELSE '[]'::jsonb END) AS h
WHERE c.status = 'Approved'
  AND NOT EXISTS (SELECT 1 FROM marketplace.weekly_hours w WHERE w.owner = c.owner)
  AND (h->>'day') ~ '^[0-6]$' AND (h->>'start') ~ '^[0-9]{1,4}$' AND (h->>'end') ~ '^[0-9]{1,4}$'
  AND (h->>'start')::int < (h->>'end')::int AND (h->>'end')::int <= 1440
ON CONFLICT DO NOTHING;

GRANT SELECT, INSERT, DELETE ON marketplace.weekly_hours, marketplace.time_off TO skillsetu_v2_app;
GRANT UPDATE(online, online_since, daily_cap) ON marketplace.pro_profiles TO skillsetu_v2_app;
