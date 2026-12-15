-- Booking chat (Phase F). Idempotent: replayed on every "up". Adds only.
-- Text only, between one booking's customer and professional. Phone numbers, e-mail
-- addresses and UPI IDs are masked by the API before a message is stored, so the original
-- contact detail is never kept. Support staff can read a chat only while that booking is
-- Disputed, and every such read is recorded in chat_access_log.
CREATE TABLE IF NOT EXISTS marketplace.booking_messages (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  booking uuid NOT NULL REFERENCES marketplace.bookings(id),
  -- The professional this conversation is with. If the job passes to another professional,
  -- the new one starts a fresh conversation and never sees the earlier one.
  professional uuid NOT NULL REFERENCES identity_v3.accounts(id),
  author uuid NOT NULL REFERENCES identity_v3.accounts(id),
  author_role text NOT NULL CHECK (author_role IN ('customer','professional')),
  body text NOT NULL CHECK (char_length(body) BETWEEN 1 AND 1000),
  -- True when the API hid a phone number, e-mail address or UPI ID in this message.
  masked boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS booking_messages_booking ON marketplace.booking_messages(booking, professional, id);
CREATE INDEX IF NOT EXISTS booking_messages_author ON marketplace.booking_messages(author, created_at);

-- How far each side has read, for the unread count on booking cards.
CREATE TABLE IF NOT EXISTS marketplace.chat_reads (
  booking uuid NOT NULL REFERENCES marketplace.bookings(id),
  account uuid NOT NULL REFERENCES identity_v3.accounts(id),
  last_read bigint NOT NULL DEFAULT 0,
  PRIMARY KEY (booking, account)
);

-- Every time a staff member opens a chat inside a dispute.
CREATE TABLE IF NOT EXISTS marketplace.chat_access_log (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  booking uuid NOT NULL REFERENCES marketplace.bookings(id),
  staff uuid NOT NULL REFERENCES identity_v3.accounts(id),
  accessed_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS chat_access_log_booking ON marketplace.chat_access_log(booking, accessed_at);

-- Messages one person may send per minute, across all their bookings (editable by staff).
INSERT INTO marketplace.settings (key, value, unit, min_value, max_value) VALUES
  ('chat_messages_per_minute', 10, 'count', 3, 60)
ON CONFLICT (key) DO NOTHING;

GRANT SELECT, INSERT ON marketplace.booking_messages TO skillsetu_v2_app;
GRANT SELECT, INSERT, UPDATE ON marketplace.chat_reads TO skillsetu_v2_app;
GRANT SELECT, INSERT ON marketplace.chat_access_log TO skillsetu_v2_app;
