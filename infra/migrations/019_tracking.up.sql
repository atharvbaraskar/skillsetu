-- Live tracking (Phase E). Idempotent: replayed on every "up". Adds only.
-- A point is accepted only while the professional is on the way to an accepted booking
-- (stage OnTheWay). Only that booking's customer and professional can read it. The API
-- deletes every point 24 hours after it was recorded (purgeLocations, every 10 minutes).
CREATE TABLE IF NOT EXISTS marketplace.worker_locations (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  booking uuid NOT NULL REFERENCES marketplace.bookings(id),
  professional uuid NOT NULL REFERENCES identity_v3.accounts(id),
  lat double precision NOT NULL CHECK (lat BETWEEN -90 AND 90),
  lng double precision NOT NULL CHECK (lng BETWEEN -180 AND 180),
  -- Reported by the device (metres); null for simulated points.
  accuracy_m real CHECK (accuracy_m IS NULL OR accuracy_m BETWEEN 0 AND 100000),
  -- 'device' is the phone's location; 'simulated' comes from "Simulate travel (demo)" and is
  -- shown as simulated everywhere. The location-jump rule ignores simulated points.
  source text NOT NULL CHECK (source IN ('device','simulated')),
  recorded_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS worker_locations_booking ON marketplace.worker_locations(booking, recorded_at DESC);
CREATE INDEX IF NOT EXISTS worker_locations_professional ON marketplace.worker_locations(professional, recorded_at);
CREATE INDEX IF NOT EXISTS worker_locations_age ON marketplace.worker_locations(recorded_at);

-- AI-04 location jump (fraud-rules-v1): thresholds next to the other rules. Units for speed and distance.
ALTER TABLE marketplace.settings DROP CONSTRAINT IF EXISTS settings_unit_check;
ALTER TABLE marketplace.settings ADD CONSTRAINT settings_unit_check
  CHECK (unit IN ('minutes','hours','days','count','paise','percent','km_per_hour','metres'));
INSERT INTO marketplace.settings (key, value, unit, min_value, max_value) VALUES
  ('fraud_jump_speed_kmh', 150, 'km_per_hour', 60, 1000),
  ('fraud_jump_min_metres', 3000, 'metres', 500, 50000),
  ('fraud_jump_accuracy_metres', 200, 'metres', 20, 2000),
  ('fraud_jump_count', 2, 'count', 1, 20)
ON CONFLICT (key) DO NOTHING;

GRANT SELECT, INSERT, DELETE ON marketplace.worker_locations TO skillsetu_v2_app;
