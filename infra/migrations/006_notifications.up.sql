-- 006 In-app notifications. Notifications are derived from marketplace.booking_events
-- (no copy of the event data is kept); this table only remembers, per account, the
-- newest event id the person has marked as read. Idempotent: replayed on every "up".
CREATE TABLE IF NOT EXISTS marketplace.notification_reads (
  account uuid PRIMARY KEY REFERENCES identity_v3.accounts(id),
  seen_until bigint NOT NULL DEFAULT 0 CHECK (seen_until >= 0),
  updated_at timestamptz NOT NULL DEFAULT now()
);
-- Event ids for one participant come from these two indexes plus booking_events(booking,id).
GRANT SELECT, INSERT, UPDATE ON marketplace.notification_reads TO skillsetu_v2_app;
