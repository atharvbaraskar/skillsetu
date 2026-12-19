-- Staff operations (Phase H). Idempotent: replayed on every "up".
-- Suspension and reactivation with reasons, physical verification visits (FR-14/15) that gate
-- approval for trades that require one, skills and Pune localities managed from the console,
-- and one read-only audit log over every staff decision. Nothing here is automatic: a person
-- decides, with a recorded reason.

-- 1. Suspend or reactivate an account. accounts.enabled is the switch; this is the history.
CREATE TABLE IF NOT EXISTS identity_v3.account_actions (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  account uuid NOT NULL REFERENCES identity_v3.accounts(id),
  action text NOT NULL CHECK (action IN ('suspend','reactivate')),
  reason text NOT NULL CHECK (length(trim(reason)) BETWEEN 5 AND 500),
  actor uuid NOT NULL REFERENCES identity_v3.accounts(id),
  -- What the suspension did to open work, for the record (counts only).
  effects jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (account <> actor)
);
CREATE INDEX IF NOT EXISTS account_actions_account ON identity_v3.account_actions(account, created_at DESC);

-- 2. Physical verification visits, per application revision.
CREATE TABLE IF NOT EXISTS verification.site_visits (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner uuid NOT NULL REFERENCES identity_v3.accounts(id),
  revision integer NOT NULL,
  scheduled_for timestamptz NOT NULL,
  -- Where: a short place description (for example "Applicant's workshop, Katraj"), not a full address.
  place text NOT NULL CHECK (length(trim(place)) BETWEEN 3 AND 200),
  status text NOT NULL DEFAULT 'Scheduled' CHECK (status IN ('Scheduled','Completed','Cancelled')),
  outcome text CHECK (outcome IN ('Passed','Failed')),
  notes text CHECK (length(notes) <= 1000),
  scheduled_by uuid NOT NULL REFERENCES identity_v3.accounts(id),
  recorded_by uuid REFERENCES identity_v3.accounts(id),
  recorded_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (owner, revision) REFERENCES onboarding.submissions(owner, revision),
  CHECK ((status = 'Completed') = (outcome IS NOT NULL)),
  CHECK (status = 'Scheduled' OR (recorded_by IS NOT NULL AND recorded_at IS NOT NULL AND length(trim(coalesce(notes, ''))) >= 5))
);
CREATE INDEX IF NOT EXISTS site_visits_owner ON verification.site_visits(owner, revision, created_at DESC);
-- At most one open visit per application revision.
CREATE UNIQUE INDEX IF NOT EXISTS site_visits_one_open ON verification.site_visits(owner, revision) WHERE status = 'Scheduled';

-- 3. Which trades need a physical check before a skill can be confirmed. Electrical work is the
-- pilot's default (a team decision, recorded in the blueprint); super admins change it in the console.
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='marketplace' AND table_name='trade_fees' AND column_name='physical_check') THEN
    ALTER TABLE marketplace.trade_fees ADD COLUMN physical_check boolean NOT NULL DEFAULT false;
    UPDATE marketplace.trade_fees SET physical_check = true WHERE trade = 'electrician';
  END IF;
END $$;

-- Confirming a skill in such a trade needs a completed, passed visit for the same revision.
-- Applies to every change made by the running application (verification.decide included);
-- owner-run maintenance such as the demo seed is not the application.
CREATE OR REPLACE FUNCTION verification.physical_check_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF session_user = 'skillsetu_v2_app' AND NEW.outcome = 'Confirmed' AND OLD.outcome IS DISTINCT FROM 'Confirmed'
     AND EXISTS (SELECT 1 FROM onboarding.skills s JOIN marketplace.trade_fees f ON f.trade = s.trade
                 WHERE s.slug = NEW.skill AND f.physical_check)
     AND NOT EXISTS (SELECT 1 FROM verification.site_visits v
                     WHERE v.owner = NEW.owner AND v.revision = NEW.revision AND v.status = 'Completed' AND v.outcome = 'Passed')
  THEN
    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'physical_check_required';
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS physical_check_guard ON onboarding.claims;
CREATE TRIGGER physical_check_guard BEFORE UPDATE OF outcome ON onboarding.claims
  FOR EACH ROW EXECUTE FUNCTION verification.physical_check_guard();

-- 4. Skills and localities are retired, never deleted: existing claims, bookings and profiles keep them.
ALTER TABLE onboarding.skills ADD COLUMN IF NOT EXISTS active boolean NOT NULL DEFAULT true;
ALTER TABLE marketplace.localities ADD COLUMN IF NOT EXISTS active boolean NOT NULL DEFAULT true;
ALTER TABLE marketplace.catalogue_audit DROP CONSTRAINT IF EXISTS catalogue_audit_entity_check;
ALTER TABLE marketplace.catalogue_audit ADD CONSTRAINT catalogue_audit_entity_check
  CHECK (entity IN ('trade_fee','service','skill','locality','physical_check'));

-- 5. One read-only audit log over every staff decision and account event (newest first in queries).
CREATE OR REPLACE VIEW marketplace.audit_log AS
SELECT 'auth-' || x.id AS id, x.created_at AS at,
  CASE WHEN x.event = 'session_started' THEN 'sign-in' ELSE 'account' END AS area,
  x.event AS action, x.account_id AS actor, NULL::text AS subject, NULL::text AS reason
FROM identity_v3.auth_audit x WHERE x.event NOT LIKE 'payout\_%'
UNION ALL
SELECT 'acct-' || x.id, x.created_at, 'account', x.action, x.actor, s.display_name || ' (' || s.role || ')', x.reason
FROM identity_v3.account_actions x JOIN identity_v3.accounts s ON s.id = x.account
UNION ALL
SELECT 'ver-' || x.id, x.created_at, 'verification', x.action, x.actor, s.display_name, x.reason
FROM verification.events x JOIN identity_v3.accounts s ON s.id = x.owner
UNION ALL
SELECT 'visit-' || x.id || '-s', x.created_at, 'physical-check', 'visit_scheduled', x.scheduled_by, s.display_name, x.place
FROM verification.site_visits x JOIN identity_v3.accounts s ON s.id = x.owner
UNION ALL
SELECT 'visit-' || x.id || '-r', x.recorded_at, 'physical-check',
  CASE WHEN x.status = 'Cancelled' THEN 'visit_cancelled' ELSE 'visit_' || lower(x.outcome) END, x.recorded_by, s.display_name, x.notes
FROM verification.site_visits x JOIN identity_v3.accounts s ON s.id = x.owner WHERE x.status <> 'Scheduled'
UNION ALL
SELECT 'cat-' || x.id, x.changed_at, 'catalogue', x.entity || '_changed', x.changed_by, x.entity_key, x.reason
FROM marketplace.catalogue_audit x
UNION ALL
SELECT 'set-' || x.id, x.changed_at, 'settings', 'setting_changed', x.changed_by, x.key || ': ' || x.old_value || ' → ' || x.new_value, x.reason
FROM marketplace.settings_audit x
UNION ALL
SELECT 'fraud-' || x.id, x.created_at, 'fraud', x.action, x.actor, sig.rule || ' · ' || s.display_name, x.reason
FROM marketplace.fraud_actions x JOIN marketplace.fraud_signals sig ON sig.id = x.signal JOIN identity_v3.accounts s ON s.id = sig.subject
UNION ALL
SELECT 'po-' || x.id || '-c', x.created_at, 'payouts', 'payout_prepared', x.created_by, x.ref || ' · ' || s.display_name, NULL
FROM marketplace.payouts x JOIN identity_v3.accounts s ON s.id = x.professional
UNION ALL
SELECT 'po-' || x.id || '-d', x.decided_at, 'payouts', 'payout_' || lower(x.status), x.decided_by, x.ref || ' · ' || s.display_name, x.reason
FROM marketplace.payouts x JOIN identity_v3.accounts s ON s.id = x.professional WHERE x.decided_at IS NOT NULL
UNION ALL
SELECT 'disp-' || e.id, e.created_at, 'disputes', 'dispute_resolved', e.actor, b.ref, e.note
FROM marketplace.booking_events e JOIN marketplace.bookings b ON b.id = e.booking WHERE e.event = 'Dispute resolved by staff'
UNION ALL
SELECT 'chat-' || x.id, x.accessed_at, 'chat-access', 'dispute_chat_read', x.staff, b.ref, NULL
FROM marketplace.chat_access_log x JOIN marketplace.bookings b ON b.id = x.booking;

-- 6. Runtime access.
GRANT SELECT, INSERT ON identity_v3.account_actions TO skillsetu_v2_app;
GRANT SELECT, INSERT ON verification.site_visits TO skillsetu_v2_app;
GRANT UPDATE (status, outcome, notes, recorded_by, recorded_at) ON verification.site_visits TO skillsetu_v2_app;
GRANT UPDATE (physical_check) ON marketplace.trade_fees TO skillsetu_v2_app;
GRANT INSERT, UPDATE (label, instruction, active) ON onboarding.skills TO skillsetu_v2_app;
GRANT INSERT, UPDATE (name, lat, lng, active) ON marketplace.localities TO skillsetu_v2_app;
GRANT SELECT ON marketplace.audit_log TO skillsetu_v2_app;
