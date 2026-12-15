-- AI-02 skill-video review (advisory). Idempotent: replayed on every "up". Adds only.
-- The analysis says whether a demonstration video is usable evidence and where to look; it
-- never judges skill. Verifiers record their own rubric marks; the case decision stays human.

-- ORB keypoints of up to 8 usable keyframes of a submitted video, for the cross-account duplicate
-- check. Derived from evidence, so sealed with the evidence key (AES-256-GCM) like
-- verification.document_signatures; they never leave the API and the internal AI service.
CREATE TABLE IF NOT EXISTS verification.video_signatures (
  evidence uuid PRIMARY KEY REFERENCES onboarding.evidence(id),
  owner uuid NOT NULL REFERENCES identity_v3.accounts(id),
  version text NOT NULL CHECK (version ~ '^[a-z0-9-]{1,20}$'),
  sealed bytea NOT NULL CHECK (octet_length(sealed) <= 32000),
  frames integer NOT NULL CHECK (frames BETWEEN 0 AND 8),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS video_signatures_owner ON verification.video_signatures(version, owner);

-- A verifier's rubric marks for one demonstration video (video-rubric-v1). Append-only: a new
-- review is a new row, so the history of who marked what, and why, is kept.
CREATE TABLE IF NOT EXISTS verification.video_reviews (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  evidence uuid NOT NULL REFERENCES onboarding.evidence(id),
  reviewer uuid NOT NULL REFERENCES identity_v3.accounts(id),
  rubric_version text NOT NULL CHECK (rubric_version ~ '^[a-z0-9-]{1,30}$'),
  -- The advisory finding the reviewer saw, if any (for agreement measurement).
  finding uuid REFERENCES verification.findings(id),
  -- {"item id": "met" | "not_met" | "unclear"}; item ids only, no free text.
  marks jsonb NOT NULL CHECK (jsonb_typeof(marks) = 'object'),
  note text NOT NULL CHECK (length(trim(note)) BETWEEN 5 AND 1000),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS video_reviews_evidence ON verification.video_reviews(evidence, created_at DESC);

-- The same footage under two accounts is also a fraud signal for staff (AI-04, advisory).
ALTER TABLE marketplace.fraud_signals DROP CONSTRAINT IF EXISTS fraud_signals_rule_check;
ALTER TABLE marketplace.fraud_signals ADD CONSTRAINT fraud_signals_rule_check
  CHECK (rule IN ('urgent_burst','repeat_cancellation','bill_outlier','review_pair','duplicate_identity','duplicate_video','location_jump'));

GRANT SELECT, INSERT ON verification.video_signatures, verification.video_reviews TO skillsetu_v2_app;
