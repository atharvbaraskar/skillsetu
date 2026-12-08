CREATE SCHEMA onboarding;
CREATE TABLE onboarding.skills (
  slug text PRIMARY KEY, trade text NOT NULL REFERENCES identity_v3.service_categories(slug),
  service text NOT NULL, label text NOT NULL, instruction text NOT NULL
);
INSERT INTO onboarding.skills VALUES
('electrical-tools','electrician','Electrical inspection','Tool identification','Identify insulated hand tools on a disconnected training board.'),
('switch-fitting','electrician','Switch fitting','Switch fitting','Use a disconnected practice board. Explain the steps without live electricity.'),
('pipe-fitting','plumber','Pipe repair','Pipe fitting','Fit and separate a dry practice pipe.'),
('tap-washer','plumber','Tap repair','Washer replacement','Identify and replace a washer on a loose practice tap.'),
('wood-joint','carpenter','Woodwork','Marking a joint','Measure and mark a joint on scrap wood.'),
('hinge-fitting','carpenter','Furniture repair','Hinge alignment','Show hinge alignment on a loose wooden sample.'),
('surface-prep','painter','Interior painting','Surface preparation','Show how to prepare a small sample panel.'),
('paint-finish','painter','Interior painting','Finish selection','Compare finish samples on a practice board.'),
('filter-care','ac-technician','AC maintenance','Filter care','Demonstrate filter care using a detached spare filter.'),
('ac-parts','ac-technician','AC maintenance','Component identification','Identify spare parts without opening a powered or pressurized unit.'),
('appliance-parts','appliance-technician','Appliance service','Part identification','Identify detached spare parts on a work surface.'),
('appliance-inspection','appliance-technician','Appliance service','External inspection','Explain an external inspection on an unplugged appliance.'),
('tyre-inspection','mechanic','Vehicle inspection','Tyre inspection','Show tread and pressure checks on a loose wheel.'),
('hand-tools','mechanic','Workshop service','Tool selection','Explain tool selection using loose fasteners.'),
('brick-layout','mason','Masonry','Brick layout','Arrange a dry sample course at ground level.'),
('mortar-joint','mason','Masonry','Joint finishing','Show a finishing tool on a small practice sample.');
CREATE TABLE onboarding.cases (
  owner uuid PRIMARY KEY REFERENCES identity_v3.accounts(id),
  status text NOT NULL DEFAULT 'Draft' CHECK(status IN ('Draft','Submitted','UnderReview','AdditionalInformationRequired','Approved','Rejected')),
  version integer NOT NULL DEFAULT 0, revision integer NOT NULL DEFAULT 0,
  draft jsonb NOT NULL DEFAULT '{}', reason text,
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE FUNCTION onboarding.transition() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.status = OLD.status THEN RETURN NEW; END IF;
  IF NOT ((OLD.status IN ('Draft','AdditionalInformationRequired') AND NEW.status='Submitted')
      OR (OLD.status='Submitted' AND NEW.status='UnderReview')
      OR (OLD.status='UnderReview' AND NEW.status IN ('Approved','Rejected','AdditionalInformationRequired'))) THEN
    RAISE EXCEPTION 'invalid verification transition'; END IF;
  IF NEW.status IN ('Approved','Rejected','AdditionalInformationRequired') AND nullif(trim(NEW.reason),'') IS NULL THEN
    RAISE EXCEPTION 'human decision reason required'; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER transition BEFORE UPDATE OF status ON onboarding.cases FOR EACH ROW EXECUTE FUNCTION onboarding.transition();
CREATE TABLE onboarding.evidence (
  id uuid PRIMARY KEY, owner uuid NOT NULL REFERENCES onboarding.cases(owner),
  kind text NOT NULL CHECK(kind IN ('photo','identity','certificate','video')),
  skill text REFERENCES onboarding.skills(slug), mime text NOT NULL, size integer NOT NULL CHECK(size>0),
  id_type text CHECK(id_type IN ('voter-id','driving-licence')), CHECK((kind='identity')=(id_type IS NOT NULL)),
  digest text NOT NULL, ready boolean NOT NULL DEFAULT false, created_at timestamptz NOT NULL DEFAULT now(),
  CHECK((kind IN ('certificate','video'))=(skill IS NOT NULL)), UNIQUE(owner,id)
);
CREATE INDEX evidence_owner ON onboarding.evidence(owner,created_at DESC);
CREATE TABLE onboarding.submissions (
  owner uuid NOT NULL REFERENCES onboarding.cases(owner), revision integer NOT NULL,
  profile jsonb NOT NULL, consent_version text NOT NULL, submitted_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(owner,revision)
);
CREATE TABLE onboarding.claims (
  owner uuid NOT NULL, revision integer NOT NULL, skill text NOT NULL REFERENCES onboarding.skills(slug),
  outcome text NOT NULL DEFAULT 'Claimed' CHECK(outcome IN ('Claimed','Confirmed','Rejected','Expired')),
  PRIMARY KEY(owner,revision,skill), FOREIGN KEY(owner,revision) REFERENCES onboarding.submissions(owner,revision)
);
CREATE TABLE onboarding.submitted_evidence (
  owner uuid NOT NULL, revision integer NOT NULL, evidence uuid NOT NULL,
  PRIMARY KEY(owner,revision,evidence), FOREIGN KEY(owner,revision) REFERENCES onboarding.submissions(owner,revision),
  FOREIGN KEY(owner,evidence) REFERENCES onboarding.evidence(owner,id)
);
CREATE TABLE onboarding.analysis_jobs (
  evidence uuid PRIMARY KEY REFERENCES onboarding.evidence(id),
  state text NOT NULL DEFAULT 'Pending' CHECK(state IN ('Pending','Running','Completed','Failed')),
  queued_at timestamptz NOT NULL DEFAULT now()
);
GRANT USAGE ON SCHEMA onboarding TO skillsetu_v2_app;
GRANT SELECT ON ALL TABLES IN SCHEMA onboarding TO skillsetu_v2_app;
GRANT INSERT ON onboarding.cases,onboarding.evidence,onboarding.submissions,onboarding.claims,onboarding.submitted_evidence,onboarding.analysis_jobs TO skillsetu_v2_app;
GRANT UPDATE(status,version,revision,draft,updated_at) ON onboarding.cases TO skillsetu_v2_app;
GRANT UPDATE(ready) ON onboarding.evidence TO skillsetu_v2_app;
