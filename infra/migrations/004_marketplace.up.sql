-- 004 Marketplace: localities, professional service profiles, AI problem log,
-- bookings with an enforced state machine, itemised bills and reviews.
-- Eligibility for matching comes only from verification.eligible_skills
-- (human-approved, skill-specific, not revoked).
CREATE SCHEMA marketplace;

CREATE TABLE marketplace.localities (
  slug text PRIMARY KEY CHECK (slug ~ '^[a-z][a-z-]{1,39}$'),
  name text NOT NULL,
  city text NOT NULL DEFAULT 'Pune',
  lat double precision NOT NULL CHECK (lat BETWEEN -90 AND 90),
  lng double precision NOT NULL CHECK (lng BETWEEN -180 AND 180)
);
-- Approximate public locality centres for the Pune pilot (no personal data).
INSERT INTO marketplace.localities(slug,name,lat,lng) VALUES
('kothrud','Kothrud',18.5074,73.8077),('karve-nagar','Karve Nagar',18.4896,73.8202),('warje','Warje',18.4820,73.8016),
('bavdhan','Bavdhan',18.5110,73.7730),('baner','Baner',18.5590,73.7868),('aundh','Aundh',18.5580,73.8075),
('pashan','Pashan',18.5385,73.7926),('shivajinagar','Shivajinagar',18.5308,73.8475),('deccan','Deccan Gymkhana',18.5167,73.8415),
('erandwane','Erandwane',18.5100,73.8340),('sadashiv-peth','Sadashiv Peth',18.5113,73.8516),('camp','Camp',18.5146,73.8782),
('koregaon-park','Koregaon Park',18.5362,73.8940),('viman-nagar','Viman Nagar',18.5679,73.9143),('kharadi','Kharadi',18.5515,73.9348),
('wagholi','Wagholi',18.5793,73.9787),('hadapsar','Hadapsar',18.5089,73.9260),('kondhwa','Kondhwa',18.4672,73.8892),
('katraj','Katraj',18.4575,73.8677),('sinhagad-road','Sinhagad Road',18.4797,73.8197),('wakad','Wakad',18.5975,73.7700),
('hinjewadi','Hinjewadi',18.5913,73.7389),('pimple-saudagar','Pimple Saudagar',18.5980,73.8016),('pimpri','Pimpri',18.6298,73.7997),
('chinchwad','Chinchwad',18.6446,73.7930),('akurdi','Akurdi',18.6480,73.7660);

CREATE TABLE marketplace.pro_profiles (
  owner uuid PRIMARY KEY REFERENCES identity_v3.accounts(id),
  locality text NOT NULL REFERENCES marketplace.localities(slug),
  radius_km integer NOT NULL DEFAULT 8 CHECK (radius_km BETWEEN 1 AND 50),
  visit_fee_paise integer NOT NULL DEFAULT 29900 CHECK (visit_fee_paise BETWEEN 0 AND 1000000),
  available boolean NOT NULL DEFAULT true,
  bio text NOT NULL DEFAULT '' CHECK (length(bio) <= 500),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- AI-03 audit trail. Raw problem text is not stored here, only a digest.
CREATE TABLE marketplace.problem_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account uuid REFERENCES identity_v3.accounts(id),
  text_digest text NOT NULL,
  language text,
  trade text REFERENCES identity_v3.service_categories(slug),
  skills text[] NOT NULL DEFAULT '{}',
  urgency text CHECK (urgency IN ('normal','high','emergency')),
  method text NOT NULL,
  model_version text,
  confidence numeric CHECK (confidence BETWEEN 0 AND 1),
  confirmed_trade text REFERENCES identity_v3.service_categories(slug),
  latency_ms integer,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE marketplace.bookings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  ref text NOT NULL UNIQUE,
  customer uuid NOT NULL REFERENCES identity_v3.accounts(id),
  professional uuid NOT NULL REFERENCES identity_v3.accounts(id),
  trade text NOT NULL REFERENCES identity_v3.service_categories(slug),
  skills text[] NOT NULL DEFAULT '{}',
  problem text NOT NULL CHECK (length(trim(problem)) BETWEEN 3 AND 1000),
  address text NOT NULL CHECK (length(trim(address)) BETWEEN 3 AND 300),
  locality text REFERENCES marketplace.localities(slug),
  mode text NOT NULL CHECK (mode IN ('now','scheduled')),
  slot_start timestamptz NOT NULL,
  status text NOT NULL DEFAULT 'Requested'
    CHECK (status IN ('Requested','Accepted','Declined','InProgress','Completed','Closed','Cancelled','Disputed')),
  estimate_paise integer NOT NULL CHECK (estimate_paise >= 0),
  match_score integer CHECK (match_score BETWEEN 0 AND 100),
  problem_request uuid REFERENCES marketplace.problem_requests(id),
  start_code text CHECK (start_code ~ '^[0-9]{4}$'),
  start_attempts integer NOT NULL DEFAULT 0,
  payment_status text NOT NULL DEFAULT 'Unpaid' CHECK (payment_status IN ('Unpaid','Paid')),
  payment_method text CHECK (payment_method IN ('cash','upi-simulated')),
  note text CHECK (length(note) <= 500),
  idempotency_key text NOT NULL CHECK (length(idempotency_key) BETWEEN 8 AND 80),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (customer <> professional),
  UNIQUE (customer, idempotency_key)
);
-- One open job per professional per time slot (double-booking guard).
CREATE UNIQUE INDEX bookings_open_slot ON marketplace.bookings(professional, slot_start)
  WHERE status IN ('Requested','Accepted','InProgress');
CREATE INDEX bookings_customer ON marketplace.bookings(customer, created_at DESC);
CREATE INDEX bookings_professional ON marketplace.bookings(professional, created_at DESC);

CREATE FUNCTION marketplace.booking_transition() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.status = OLD.status THEN RETURN NEW; END IF;
  IF NOT ((OLD.status='Requested' AND NEW.status IN ('Accepted','Declined','Cancelled'))
      OR (OLD.status='Accepted' AND NEW.status IN ('InProgress','Cancelled'))
      OR (OLD.status='InProgress' AND NEW.status='Completed')
      OR (OLD.status='Completed' AND NEW.status IN ('Closed','Disputed'))
      OR (OLD.status='Disputed' AND NEW.status='Closed')) THEN
    RAISE EXCEPTION USING ERRCODE='22023', MESSAGE='invalid_booking_transition';
  END IF;
  IF NEW.status='Closed' AND OLD.status='Completed' AND NEW.payment_status<>'Paid' THEN
    RAISE EXCEPTION USING ERRCODE='22023', MESSAGE='payment_required';
  END IF;
  NEW.updated_at := now();
  RETURN NEW;
END $$;
CREATE TRIGGER booking_transition BEFORE UPDATE OF status ON marketplace.bookings
  FOR EACH ROW EXECUTE FUNCTION marketplace.booking_transition();

CREATE TABLE marketplace.booking_events (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  booking uuid NOT NULL REFERENCES marketplace.bookings(id),
  actor uuid REFERENCES identity_v3.accounts(id),
  event text NOT NULL,
  note text CHECK (length(note) <= 500),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX booking_events_booking ON marketplace.booking_events(booking, id);

-- Bill lines. The visit fee is agreed at booking time ('Included'); any work the
-- professional adds afterwards waits for the customer's approval (FR-29).
CREATE TABLE marketplace.bill_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  booking uuid NOT NULL REFERENCES marketplace.bookings(id),
  kind text NOT NULL CHECK (kind IN ('visit','labour','material')),
  label text NOT NULL CHECK (length(trim(label)) BETWEEN 2 AND 120),
  quantity integer NOT NULL CHECK (quantity BETWEEN 1 AND 100),
  unit_paise integer NOT NULL CHECK (unit_paise BETWEEN 0 AND 5000000),
  approval text NOT NULL CHECK (approval IN ('Included','Pending','Approved','Declined')),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX bill_items_booking ON marketplace.bill_items(booking, created_at);

CREATE TABLE marketplace.reviews (
  booking uuid PRIMARY KEY REFERENCES marketplace.bookings(id),
  customer uuid NOT NULL REFERENCES identity_v3.accounts(id),
  professional uuid NOT NULL REFERENCES identity_v3.accounts(id),
  rating integer NOT NULL CHECK (rating BETWEEN 1 AND 5),
  comment text NOT NULL DEFAULT '' CHECK (length(comment) <= 600),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX reviews_professional ON marketplace.reviews(professional, created_at DESC);

-- Public, non-sensitive summary used by matching and the public directory.
CREATE VIEW marketplace.professional_directory AS
SELECT a.id AS owner, a.display_name, s.profile, p.locality, p.radius_km, p.visit_fee_paise, p.available, p.bio,
  l.name AS locality_name, l.lat, l.lng,
  (SELECT array_agg(e.skill ORDER BY e.skill) FROM verification.eligible_skills e WHERE e.owner=a.id) AS skills,
  (SELECT count(*) FROM marketplace.reviews r WHERE r.professional=a.id)::int AS review_count,
  (SELECT coalesce(sum(r.rating),0) FROM marketplace.reviews r WHERE r.professional=a.id)::int AS rating_sum,
  (SELECT count(*) FROM marketplace.bookings b WHERE b.professional=a.id AND b.status='Closed')::int AS jobs_done,
  (SELECT count(*) FROM marketplace.bookings b WHERE b.professional=a.id AND b.status IN ('Cancelled','Declined'))::int AS jobs_dropped
FROM identity_v3.accounts a
JOIN onboarding.cases c ON c.owner=a.id AND c.status='Approved'
JOIN onboarding.submissions s ON s.owner=c.owner AND s.revision=c.revision
LEFT JOIN marketplace.pro_profiles p ON p.owner=a.id
LEFT JOIN marketplace.localities l ON l.slug=p.locality
WHERE a.enabled AND a.role='professional'
  AND EXISTS (SELECT 1 FROM verification.eligible_skills e WHERE e.owner=a.id);

GRANT USAGE ON SCHEMA marketplace TO skillsetu_v2_app;
GRANT SELECT ON ALL TABLES IN SCHEMA marketplace TO skillsetu_v2_app;
GRANT INSERT, UPDATE ON marketplace.pro_profiles, marketplace.bookings, marketplace.bill_items TO skillsetu_v2_app;
GRANT INSERT ON marketplace.problem_requests, marketplace.booking_events, marketplace.reviews TO skillsetu_v2_app;
GRANT UPDATE(confirmed_trade) ON marketplace.problem_requests TO skillsetu_v2_app;
