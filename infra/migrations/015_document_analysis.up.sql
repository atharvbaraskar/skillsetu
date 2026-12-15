-- AI-01 document screening (advisory). Idempotent: replayed on every "up".
-- Results are advice for a human verifier; nothing here changes a case status.

ALTER TABLE onboarding.analysis_jobs
  ADD COLUMN IF NOT EXISTS attempts integer NOT NULL DEFAULT 0 CHECK (attempts BETWEEN 0 AND 20),
  ADD COLUMN IF NOT EXISTS next_at timestamptz NOT NULL DEFAULT now(),
  ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now(),
  ADD COLUMN IF NOT EXISTS last_error text CHECK (last_error IS NULL OR length(last_error) <= 200);
CREATE INDEX IF NOT EXISTS analysis_jobs_due ON onboarding.analysis_jobs(next_at) WHERE state IN ('Pending','Running');

ALTER TABLE verification.findings
  ADD COLUMN IF NOT EXISTS label text CHECK (label IS NULL OR label IN ('No obvious anomaly','Needs manual inspection','Suspicious anomaly','Insufficient quality')),
  ADD COLUMN IF NOT EXISTS details jsonb,
  -- Storage key of the ELA heat map: sealed like evidence, served only to verification staff.
  ADD COLUMN IF NOT EXISTS heatmap uuid;

-- Straightened, contrast-normalised 192x120 card picture used only for the cross-worker
-- near-duplicate check. It is derived from an identity document, so it is sealed with the
-- evidence key (AES-256-GCM) and never leaves the API and the internal AI service.
CREATE TABLE IF NOT EXISTS verification.document_signatures (
  evidence uuid PRIMARY KEY REFERENCES onboarding.evidence(id),
  owner uuid NOT NULL REFERENCES identity_v3.accounts(id),
  version text NOT NULL CHECK (version ~ '^[a-z0-9-]{1,20}$'),
  sealed bytea NOT NULL CHECK (octet_length(sealed) <= 40000),
  card_found boolean NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS document_signatures_owner ON verification.document_signatures(version, owner);

GRANT UPDATE(state, attempts, next_at, updated_at, last_error) ON onboarding.analysis_jobs TO skillsetu_v2_app;
GRANT SELECT, INSERT ON verification.findings, verification.document_signatures TO skillsetu_v2_app;
