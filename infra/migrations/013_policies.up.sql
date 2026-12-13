-- 013 Policies in code (PRODUCT_BLUEPRINT §7.4–§7.8, §8.1).
-- Cancellation and lateness, professional cancellation and no-show (re-offered), completion
-- with a 24-hour confirm window and Payment due, cash recorded by the professional,
-- rework claims, private ratings of customers, review edits and the publish rule.
-- Idempotent: replayed on every "up". Adds only; nothing existing is removed.

-- New status PaymentDue: confirmed (or auto-confirmed) work that is still unpaid.
ALTER TABLE marketplace.bookings DROP CONSTRAINT IF EXISTS bookings_status_check;
ALTER TABLE marketplace.bookings ADD CONSTRAINT bookings_status_check CHECK (status IN
  ('Requested','Accepted','Declined','Unassigned','InProgress','Completed','PaymentDue','Closed','Cancelled','Disputed'));

ALTER TABLE marketplace.bookings ADD COLUMN IF NOT EXISTS completed_at timestamptz;
ALTER TABLE marketplace.bookings ADD COLUMN IF NOT EXISTS confirmed_at timestamptz;
ALTER TABLE marketplace.bookings ADD COLUMN IF NOT EXISTS cash_reported_at timestamptz;
ALTER TABLE marketplace.bookings ADD COLUMN IF NOT EXISTS closed_at timestamptz;
-- Set only when a customer cancels after the professional set out (§7.4); NULL means free.
ALTER TABLE marketplace.bookings ADD COLUMN IF NOT EXISTS cancel_charge_paise integer CHECK (cancel_charge_paise BETWEEN 0 AND 5000000);

-- Existing completed or closed bookings get their times from the timeline (once).
UPDATE marketplace.bookings b SET completed_at = coalesce(
  (SELECT max(e.created_at) FROM marketplace.booking_events e WHERE e.booking=b.id AND e.event='Work completed'), b.updated_at)
WHERE b.completed_at IS NULL AND b.status IN ('Completed','Closed','Disputed');
UPDATE marketplace.bookings b SET closed_at = coalesce(
  (SELECT max(e.created_at) FROM marketplace.booking_events e WHERE e.booking=b.id AND e.event IN ('Paid in cash','Paid (simulated UPI, no money moved)','Dispute resolved by staff')), b.updated_at)
WHERE b.closed_at IS NULL AND b.status='Closed';

CREATE OR REPLACE FUNCTION marketplace.booking_transition() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.status = OLD.status THEN RETURN NEW; END IF;
  IF NOT ((OLD.status='Requested' AND NEW.status IN ('Accepted','Declined','Unassigned','Cancelled'))
      OR (OLD.status='Unassigned' AND NEW.status IN ('Requested','Cancelled'))
      OR (OLD.status='Accepted' AND NEW.status IN ('InProgress','Cancelled','Requested','Unassigned'))
      OR (OLD.status='InProgress' AND NEW.status='Completed')
      OR (OLD.status='Completed' AND NEW.status IN ('Closed','Disputed','PaymentDue'))
      OR (OLD.status='PaymentDue' AND NEW.status IN ('Closed','Disputed'))
      OR (OLD.status='Disputed' AND NEW.status='Closed')) THEN
    RAISE EXCEPTION USING ERRCODE='22023', MESSAGE='invalid_booking_transition';
  END IF;
  IF NEW.status='Closed' AND OLD.status IN ('Completed','PaymentDue') AND NEW.payment_status<>'Paid' THEN
    RAISE EXCEPTION USING ERRCODE='22023', MESSAGE='payment_required';
  END IF;
  NEW.updated_at := now();
  RETURN NEW;
END $$;

-- Reliability facts about professionals (operations and the future trust model only;
-- never shown publicly and never used to act on anyone automatically).
CREATE TABLE IF NOT EXISTS marketplace.reliability_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  professional uuid NOT NULL REFERENCES identity_v3.accounts(id),
  booking uuid NOT NULL REFERENCES marketplace.bookings(id),
  kind text NOT NULL CHECK (kind IN ('cancelled_after_accept','late','no_show')),
  note text CHECK (length(note) <= 300),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (booking, professional, kind)
);
CREATE INDEX IF NOT EXISTS reliability_professional ON marketplace.reliability_events(professional, created_at DESC);

-- Rework or warranty claim: once per booking, within rework_claim_days of Closed.
CREATE TABLE IF NOT EXISTS marketplace.rework_claims (
  booking uuid PRIMARY KEY REFERENCES marketplace.bookings(id),
  customer uuid NOT NULL REFERENCES identity_v3.accounts(id),
  professional uuid NOT NULL REFERENCES identity_v3.accounts(id),
  note text NOT NULL CHECK (length(trim(note)) BETWEEN 5 AND 500),
  status text NOT NULL DEFAULT 'Open' CHECK (status IN ('Open','Accepted','Declined','Done')),
  response text CHECK (length(response) <= 500),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- The professional's private rating of the customer (operations only, never public).
CREATE TABLE IF NOT EXISTS marketplace.customer_ratings (
  booking uuid PRIMARY KEY REFERENCES marketplace.bookings(id),
  professional uuid NOT NULL REFERENCES identity_v3.accounts(id),
  customer uuid NOT NULL REFERENCES identity_v3.accounts(id),
  rating integer NOT NULL CHECK (rating BETWEEN 1 AND 5),
  note text NOT NULL DEFAULT '' CHECK (length(note) <= 300),
  created_at timestamptz NOT NULL DEFAULT now()
);

-- Reviews: reason tags for low ratings, and one edit window.
ALTER TABLE marketplace.reviews ADD COLUMN IF NOT EXISTS tags text[] NOT NULL DEFAULT '{}';
ALTER TABLE marketplace.reviews ADD COLUMN IF NOT EXISTS edited_at timestamptz;

INSERT INTO marketplace.settings (key, value, unit, min_value, max_value) VALUES
  ('no_show_minutes', 45, 'minutes', 15, 180)
ON CONFLICT (key) DO NOTHING;

-- Publish rule (§7.7): a review counts publicly once the professional has rated the
-- customer or 48 hours have passed, whichever is first, so neither side can retaliate.
CREATE OR REPLACE VIEW marketplace.published_reviews AS
SELECT r.* FROM marketplace.reviews r
WHERE r.created_at <= now() - interval '48 hours'
   OR EXISTS (SELECT 1 FROM marketplace.customer_ratings c WHERE c.booking=r.booking);

CREATE OR REPLACE VIEW marketplace.professional_directory AS
SELECT a.id AS owner, a.display_name, s.profile, p.locality, p.radius_km, p.visit_fee_paise, p.available, p.bio,
  l.name AS locality_name, l.lat, l.lng,
  (SELECT array_agg(e.skill ORDER BY e.skill) FROM verification.eligible_skills e WHERE e.owner=a.id) AS skills,
  (SELECT count(*) FROM marketplace.published_reviews r WHERE r.professional=a.id)::int AS review_count,
  (SELECT coalesce(sum(r.rating),0) FROM marketplace.published_reviews r WHERE r.professional=a.id)::int AS rating_sum,
  (SELECT count(*) FROM marketplace.bookings b WHERE b.professional=a.id AND b.status='Closed')::int AS jobs_done,
  (SELECT count(*) FROM marketplace.bookings b WHERE b.professional=a.id AND b.status IN ('Cancelled','Declined'))::int AS jobs_dropped
FROM identity_v3.accounts a
JOIN onboarding.cases c ON c.owner=a.id AND c.status='Approved'
JOIN onboarding.submissions s ON s.owner=c.owner AND s.revision=c.revision
LEFT JOIN marketplace.pro_profiles p ON p.owner=a.id
LEFT JOIN marketplace.localities l ON l.slug=p.locality
WHERE a.enabled AND a.role='professional'
  AND EXISTS (SELECT 1 FROM verification.eligible_skills e WHERE e.owner=a.id);

GRANT SELECT ON marketplace.published_reviews, marketplace.professional_directory TO skillsetu_v2_app;
GRANT SELECT, INSERT ON marketplace.reliability_events, marketplace.customer_ratings TO skillsetu_v2_app;
GRANT SELECT, INSERT ON marketplace.rework_claims TO skillsetu_v2_app;
GRANT UPDATE(status, response, updated_at) ON marketplace.rework_claims TO skillsetu_v2_app;
GRANT UPDATE(rating, comment, tags, edited_at) ON marketplace.reviews TO skillsetu_v2_app;
