-- 011 Offers and dispatch (PRODUCT_BLUEPRINT §7.2, §8.1, §8.2).
-- A booking is offered to one professional at a time. "Book best match" moves to the
-- next eligible professional when an offer is declined or expires, up to the
-- max_offers_per_booking setting; "choose a professional" makes one offer. When
-- nobody accepts, the booking becomes Unassigned and the customer is told honestly.
-- bookings.professional is the professional currently offered or assigned.
-- Idempotent: replayed on every "up".

ALTER TABLE marketplace.bookings ADD COLUMN IF NOT EXISTS dispatch text NOT NULL DEFAULT 'chosen' CHECK (dispatch IN ('chosen','best_match'));
ALTER TABLE marketplace.bookings ADD COLUMN IF NOT EXISTS dispatch_round smallint NOT NULL DEFAULT 1 CHECK (dispatch_round BETWEEN 1 AND 50);
ALTER TABLE marketplace.bookings ADD COLUMN IF NOT EXISTS service text REFERENCES marketplace.services(slug);

-- New status Unassigned. Declined stays valid so existing rows remain readable; new
-- bookings never enter it (a decline is now an offer outcome).
ALTER TABLE marketplace.bookings DROP CONSTRAINT IF EXISTS bookings_status_check;
-- This file is replayed on every "up", after later migrations ran: the list must include every
-- status added since (013: PaymentDue), or a database holding such bookings could not migrate.
ALTER TABLE marketplace.bookings ADD CONSTRAINT bookings_status_check CHECK (status IN
  ('Requested','Accepted','Declined','Unassigned','InProgress','Completed','PaymentDue','Closed','Cancelled','Disputed'));

CREATE OR REPLACE FUNCTION marketplace.booking_transition() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.status = OLD.status THEN RETURN NEW; END IF;
  IF NOT ((OLD.status='Requested' AND NEW.status IN ('Accepted','Declined','Unassigned','Cancelled'))
      OR (OLD.status='Unassigned' AND NEW.status IN ('Requested','Cancelled'))
      OR (OLD.status='Accepted' AND NEW.status IN ('InProgress','Cancelled','Requested'))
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

CREATE TABLE IF NOT EXISTS marketplace.offers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  booking uuid NOT NULL REFERENCES marketplace.bookings(id),
  professional uuid NOT NULL REFERENCES identity_v3.accounts(id),
  round smallint NOT NULL DEFAULT 1,
  status text NOT NULL DEFAULT 'Offered' CHECK (status IN ('Offered','Accepted','Declined','Expired','Withdrawn')),
  offered_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  responded_at timestamptz,
  reason text CHECK (length(reason) <= 300),
  CHECK (expires_at > offered_at),
  UNIQUE (booking, round, professional)
);
-- At most one live offer per booking.
CREATE UNIQUE INDEX IF NOT EXISTS offers_one_live ON marketplace.offers(booking) WHERE status = 'Offered';
CREATE INDEX IF NOT EXISTS offers_due ON marketplace.offers(expires_at) WHERE status = 'Offered';
CREATE INDEX IF NOT EXISTS offers_professional ON marketplace.offers(professional, offered_at DESC);

-- Bookings that were waiting for a reply before offers existed get one offer to their
-- professional, open for 24 hours, so nothing in flight is lost. Runs once in effect:
-- every later booking is created with its offer.
INSERT INTO marketplace.offers (booking, professional, round, status, offered_at, expires_at)
SELECT b.id, b.professional, 1, 'Offered', b.created_at, greatest(b.created_at, now()) + interval '24 hours'
FROM marketplace.bookings b
WHERE b.status = 'Requested' AND NOT EXISTS (SELECT 1 FROM marketplace.offers o WHERE o.booking = b.id);

GRANT SELECT, INSERT ON marketplace.offers TO skillsetu_v2_app;
GRANT UPDATE(status, responded_at, reason) ON marketplace.offers TO skillsetu_v2_app;
