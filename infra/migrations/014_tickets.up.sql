-- 014 Help requests (support tickets) and messages (PRODUCT_BLUEPRINT §7.8, §8.7).
-- A customer or professional opens a help request, optionally about one of their bookings;
-- the system opens one when a booking becomes Payment due or a rework request is declined.
-- States: Open -> Acknowledged -> WaitingForCustomer <-> Open -> Closed. Each request carries
-- a first-response and a resolution due time from the settings; urgent ones are due in 1 hour.
-- Messages are visible to the requester and SkillSetu staff only, never to the other party.
-- Idempotent: replayed on every "up". Adds only.

CREATE TABLE IF NOT EXISTS marketplace.tickets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  ref text NOT NULL UNIQUE CHECK (ref ~ '^HR-[A-Z2-9]{6}$'),
  owner uuid NOT NULL REFERENCES identity_v3.accounts(id),
  owner_role text NOT NULL CHECK (owner_role IN ('customer','professional')),
  booking uuid REFERENCES marketplace.bookings(id),
  category text NOT NULL CHECK (category IN ('booking','payment','cancellation','rework','quality','safety','account','verification','other','payment_due','customer_absent')),
  subject text NOT NULL CHECK (length(trim(subject)) BETWEEN 3 AND 120),
  source text NOT NULL DEFAULT 'person' CHECK (source IN ('person','system')),
  urgent boolean NOT NULL DEFAULT false,
  status text NOT NULL DEFAULT 'Open' CHECK (status IN ('Open','Acknowledged','WaitingForCustomer','Closed')),
  first_response_due timestamptz NOT NULL,
  resolution_due timestamptz NOT NULL,
  acknowledged_at timestamptz,
  closed_at timestamptz,
  close_reason text CHECK (length(close_reason) <= 300),
  handled_by uuid REFERENCES identity_v3.accounts(id),
  owner_seen_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (resolution_due >= first_response_due)
);
CREATE INDEX IF NOT EXISTS tickets_owner ON marketplace.tickets(owner, created_at DESC);
CREATE INDEX IF NOT EXISTS tickets_queue ON marketplace.tickets(status, urgent DESC, first_response_due);
-- One system ticket per booking and reason, so the timer can run again safely.
CREATE UNIQUE INDEX IF NOT EXISTS tickets_system_once ON marketplace.tickets(booking, category) WHERE source = 'system';

CREATE TABLE IF NOT EXISTS marketplace.ticket_messages (
  id bigserial PRIMARY KEY,
  ticket uuid NOT NULL REFERENCES marketplace.tickets(id),
  author uuid REFERENCES identity_v3.accounts(id),
  author_role text NOT NULL CHECK (author_role IN ('customer','professional','staff','system')),
  body text NOT NULL CHECK (length(trim(body)) BETWEEN 1 AND 2000),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS ticket_messages_ticket ON marketplace.ticket_messages(ticket, id);

GRANT SELECT, INSERT ON marketplace.tickets, marketplace.ticket_messages TO skillsetu_v2_app;
GRANT UPDATE(status, acknowledged_at, closed_at, close_reason, handled_by, owner_seen_at, updated_at) ON marketplace.tickets TO skillsetu_v2_app;
GRANT USAGE ON SEQUENCE marketplace.ticket_messages_id_seq TO skillsetu_v2_app;
