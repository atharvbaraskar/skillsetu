-- 007 Booking care: problem/safety reports and a simulated (no GPS) trip stage.
-- Idempotent: replayed on every "up".

-- Reports are private to the reporter and SkillSetu support. They are not written
-- to booking_events, so the other party never sees them on the shared timeline.
CREATE TABLE IF NOT EXISTS marketplace.complaints (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  booking uuid NOT NULL REFERENCES marketplace.bookings(id),
  reporter uuid NOT NULL REFERENCES identity_v3.accounts(id),
  reporter_role text NOT NULL CHECK (reporter_role IN ('customer','professional')),
  kind text NOT NULL CHECK (kind IN ('safety','no_show','quality','behaviour','billing','other')),
  urgent boolean NOT NULL DEFAULT false,
  note text NOT NULL DEFAULT '' CHECK (length(note) <= 500),
  status text NOT NULL DEFAULT 'Open' CHECK (status IN ('Open','Closed')),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS complaints_open ON marketplace.complaints(status, urgent DESC, created_at DESC);
CREATE INDEX IF NOT EXISTS complaints_booking ON marketplace.complaints(booking, created_at DESC);

-- Simulated trip progress after acceptance. The professional taps "On my way" and
-- "Arrived"; no device location is collected.
ALTER TABLE marketplace.bookings ADD COLUMN IF NOT EXISTS trip_stage text CHECK (trip_stage IN ('OnTheWay','Arrived'));
ALTER TABLE marketplace.bookings ADD COLUMN IF NOT EXISTS trip_updated_at timestamptz;

GRANT SELECT, INSERT ON marketplace.complaints TO skillsetu_v2_app;
GRANT UPDATE(status) ON marketplace.complaints TO skillsetu_v2_app;
