CREATE SCHEMA verification;

CREATE TABLE verification.events (
  id uuid PRIMARY KEY,
  owner uuid NOT NULL,
  revision integer NOT NULL,
  actor uuid NOT NULL REFERENCES identity_v3.accounts(id),
  role text NOT NULL CHECK(role IN ('verifier','super_admin')),
  action text NOT NULL CHECK(action IN ('Start','Approve','Reject','RequestInformation','RevokeSkill')),
  reason text NOT NULL CHECK(length(trim(reason)) BETWEEN 1 AND 1000),
  details jsonb NOT NULL,
  base_version integer NOT NULL,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  UNIQUE(owner,base_version),
  FOREIGN KEY(owner,revision) REFERENCES onboarding.submissions(owner,revision)
);
CREATE INDEX verification_history ON verification.events(owner,created_at DESC);
CREATE TABLE verification.revoked_skills (
  owner uuid NOT NULL, revision integer NOT NULL, skill text NOT NULL,
  event uuid NOT NULL REFERENCES verification.events(id),
  PRIMARY KEY(owner,revision,skill),
  FOREIGN KEY(owner,revision,skill) REFERENCES onboarding.claims(owner,revision,skill)
);
CREATE TABLE verification.findings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  evidence uuid NOT NULL REFERENCES onboarding.evidence(id),
  model_version text NOT NULL,
  reason text NOT NULL CHECK(length(trim(reason)) BETWEEN 1 AND 1000),
  flagged boolean NOT NULL,
  confidence numeric CHECK(confidence BETWEEN 0 AND 1),
  abstained boolean NOT NULL,
  advisory boolean NOT NULL DEFAULT true CHECK(advisory),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX verification_findings_evidence ON verification.findings(evidence);
CREATE INDEX onboarding_identity_digest ON onboarding.evidence(digest,owner) WHERE kind='identity' AND ready;
CREATE INDEX onboarding_submitted_file ON onboarding.submitted_evidence(evidence);
CREATE VIEW verification.evidence_summary AS
SELECT s.owner,s.revision,e.id,e.kind,e.mime,e.size,e.skill,e.id_type,j.state AS analysis_state,
  e.kind='identity' AND EXISTS(
    SELECT 1 FROM onboarding.evidence other
    WHERE other.kind='identity' AND other.ready AND other.digest=e.digest AND other.owner<>s.owner
    AND EXISTS(SELECT 1 FROM onboarding.submitted_evidence submitted WHERE submitted.evidence=other.id)
  ) AS duplicate_identity,
  EXISTS(SELECT 1 FROM verification.findings f WHERE f.evidence=e.id AND f.flagged AND NOT f.abstained) AS flagged
FROM onboarding.submitted_evidence s JOIN onboarding.evidence e ON e.id=s.evidence
LEFT JOIN onboarding.analysis_jobs j ON j.evidence=e.id;
CREATE VIEW verification.eligible_skills AS
SELECT c.owner,c.revision,k.skill FROM onboarding.cases c
JOIN identity_v3.accounts a ON a.id=c.owner AND a.enabled AND a.role='professional'
JOIN onboarding.claims k USING(owner,revision)
WHERE c.status='Approved' AND k.outcome='Confirmed'
AND NOT EXISTS(SELECT 1 FROM verification.revoked_skills r WHERE (r.owner,r.revision,r.skill)=(k.owner,k.revision,k.skill));

-- The API role may submit a professional's own application. Staff transitions run
-- only through the restricted function below, with the authenticated session.
CREATE FUNCTION verification.guard_status() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF current_user='skillsetu_v2_app' AND OLD.status<>NEW.status AND NEW.status<>'Submitted' THEN
    RAISE EXCEPTION 'staff transition requires audited procedure';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER guard_staff_status BEFORE UPDATE OF status ON onboarding.cases
FOR EACH ROW EXECUTE FUNCTION verification.guard_status();

CREATE FUNCTION verification.decide(session_hash text, target uuid, expected integer, event_id uuid,
    decision text, explanation text, outcomes jsonb) RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE
  staff identity_v3.accounts%ROWTYPE;
  c onboarding.cases%ROWTYPE;
  prior verification.events%ROWTYPE;
  next_status text;
  total integer;
BEGIN
  SELECT a.* INTO staff FROM identity_v3.sessions s JOIN identity_v3.accounts a ON a.id=s.account_id
    WHERE s.token_hash=session_hash AND s.expires_at>clock_timestamp() AND a.enabled
    AND a.role IN ('verifier','super_admin') FOR SHARE OF s,a;
  IF NOT FOUND THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='role_denied'; END IF;
  SELECT * INTO c FROM onboarding.cases WHERE owner=target AND revision>0 FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION USING ERRCODE='P0002',MESSAGE='case_missing'; END IF;
  SELECT * INTO prior FROM verification.events WHERE id=event_id;
  IF FOUND THEN
    IF prior.owner=target AND prior.actor=staff.id AND prior.base_version=expected
       AND prior.action=decision AND prior.reason=trim(explanation) AND prior.details=outcomes
    THEN RETURN expected+1; END IF;
    RAISE EXCEPTION USING ERRCODE='40001',MESSAGE='request_conflict';
  END IF;
  IF expected<>c.version THEN RAISE EXCEPTION USING ERRCODE='40001',MESSAGE='version_conflict'; END IF;
  IF explanation IS NULL OR length(trim(explanation)) NOT BETWEEN 1 AND 1000 OR jsonb_typeof(outcomes) IS DISTINCT FROM 'array' THEN
    RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='invalid_decision'; END IF;
  next_status:=CASE
    WHEN decision='Start' AND c.status='Submitted' THEN 'UnderReview'
    WHEN decision='RequestInformation' AND c.status='UnderReview' THEN 'AdditionalInformationRequired'
    WHEN decision='Approve' AND c.status='UnderReview' THEN 'Approved'
    WHEN decision='Reject' AND c.status='UnderReview' THEN 'Rejected'
    WHEN decision='RevokeSkill' AND c.status='Approved' THEN 'Approved' END;
  IF next_status IS NULL THEN RAISE EXCEPTION USING ERRCODE='40001',MESSAGE='illegal_transition'; END IF;
  IF decision IN ('Approve','Reject','RevokeSkill') THEN
    SELECT count(*) INTO total FROM onboarding.claims WHERE owner=target AND revision=c.revision;
    IF (decision='RevokeSkill' AND jsonb_array_length(outcomes)<>1)
      OR (decision<>'RevokeSkill' AND (total=0 OR jsonb_array_length(outcomes)<>total))
      OR (SELECT count(DISTINCT d->>'skill') FROM jsonb_array_elements(outcomes) d)<>jsonb_array_length(outcomes)
      OR EXISTS (SELECT 1 FROM jsonb_to_recordset(outcomes) d(skill text,outcome text,reason text)
        WHERE d.reason IS NULL OR length(trim(d.reason)) NOT BETWEEN 1 AND 1000
        OR d.outcome IS NULL OR d.outcome NOT IN ('Confirmed','Rejected','Revoked')
        OR NOT EXISTS (SELECT 1 FROM onboarding.claims k WHERE k.owner=target AND k.revision=c.revision AND k.skill=d.skill)
        OR (decision='Approve' AND d.outcome='Revoked') OR (decision='Reject' AND d.outcome<>'Rejected')
        OR (decision='RevokeSkill' AND (d.outcome<>'Revoked' OR NOT EXISTS (
          SELECT 1 FROM verification.eligible_skills es WHERE es.owner=target AND es.skill=d.skill))))
      OR (decision='Approve' AND NOT EXISTS(SELECT 1 FROM jsonb_array_elements(outcomes) d WHERE d->>'outcome'='Confirmed'))
    THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='invalid_skill_decisions'; END IF;
  ELSIF jsonb_array_length(outcomes)<>0 THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='unexpected_skills'; END IF;
  INSERT INTO verification.events(id,owner,revision,actor,role,action,reason,details,base_version)
    VALUES(event_id,target,c.revision,staff.id,staff.role,decision,trim(explanation),outcomes,expected);
  IF decision='RevokeSkill' THEN
    INSERT INTO verification.revoked_skills VALUES(target,c.revision,outcomes->0->>'skill',event_id);
  ELSIF decision IN ('Approve','Reject') THEN
    UPDATE onboarding.claims k SET outcome=d.outcome FROM jsonb_to_recordset(outcomes) d(skill text,outcome text)
      WHERE k.owner=target AND k.revision=c.revision AND k.skill=d.skill;
  END IF;
  UPDATE onboarding.cases SET status=next_status,version=version+1,updated_at=clock_timestamp(),
    reason=CASE WHEN decision IN ('Approve','Reject','RequestInformation') THEN trim(explanation) ELSE reason END
    WHERE owner=target;
  RETURN expected+1;
END $$;
CREATE VIEW verification.skill_results AS
SELECT k.owner,k.revision,k.skill,s.label,
  CASE WHEN r.event IS NULL THEN k.outcome ELSE 'Revoked' END AS outcome,
  (SELECT d->>'reason' FROM verification.events e CROSS JOIN LATERAL jsonb_array_elements(e.details) d
    WHERE e.owner=k.owner AND e.revision=k.revision AND d->>'skill'=k.skill ORDER BY e.base_version DESC LIMIT 1) AS reason
FROM onboarding.claims k JOIN onboarding.skills s ON s.slug=k.skill
LEFT JOIN verification.revoked_skills r USING(owner,revision,skill);
REVOKE ALL ON FUNCTION verification.decide(text,uuid,integer,uuid,text,text,jsonb) FROM PUBLIC;
GRANT USAGE ON SCHEMA verification TO skillsetu_v2_app;
GRANT SELECT ON ALL TABLES IN SCHEMA verification TO skillsetu_v2_app;
GRANT EXECUTE ON FUNCTION verification.decide(text,uuid,integer,uuid,text,text,jsonb) TO skillsetu_v2_app;
