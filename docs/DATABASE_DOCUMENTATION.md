# Database documentation

Generated from a freshly migrated database by `bash scripts/docs/make-db-doc.sh` (23 migrations, 001_identity.up.sql to 023_performance.up.sql). PostgreSQL 16.9, PostGIS 3.5. Do not edit by hand: change a migration and regenerate.

**Roles.** Migrations run as the owner `skillsetu_v2`. The API connects as `skillsetu_v2_app` with only the privileges listed per table. Staff verification decisions go through the SECURITY DEFINER function `verification.decide`. Migrations only add; every `down` file withdraws access and removes triggers but keeps data.

**Personal data.** Accounts hold e-mail, phone and an Argon2id password hash. Session tokens (random 256-bit) are stored only as SHA-256 hashes; one-time codes and problem-text digests are keyed HMAC-SHA-256. Identity numbers are never stored, and only voter ID or driving licence images are accepted (never Aadhaar). Evidence files live encrypted in object storage, not in the database. Live locations (`marketplace.worker_locations`) are deleted after 24 hours. Problem descriptions are stored only as a keyed digest.

## Contents

- **identity_v3**: [account_actions](#identityv3accountactions), [accounts](#identityv3accounts), [auth_audit](#identityv3authaudit), [challenges](#identityv3challenges), [consent_logs](#identityv3consentlogs), [service_categories](#identityv3servicecategories), [sessions](#identityv3sessions), [throttle](#identityv3throttle)
- **onboarding**: [analysis_jobs](#onboardinganalysisjobs), [cases](#onboardingcases), [claims](#onboardingclaims), [evidence](#onboardingevidence), [skills](#onboardingskills), [submissions](#onboardingsubmissions), [submitted_evidence](#onboardingsubmittedevidence)
- **verification**: [document_signatures](#verificationdocumentsignatures), [eligible_skills](#verificationeligibleskills), [events](#verificationevents), [evidence_summary](#verificationevidencesummary), [findings](#verificationfindings), [revoked_skills](#verificationrevokedskills), [site_visits](#verificationsitevisits), [skill_results](#verificationskillresults), [video_reviews](#verificationvideoreviews), [video_signatures](#verificationvideosignatures)
- **marketplace**: [addresses](#marketplaceaddresses), [audit_log](#marketplaceauditlog), [bill_items](#marketplacebillitems), [booking_events](#marketplacebookingevents), [booking_messages](#marketplacebookingmessages), [bookings](#marketplacebookings), [catalogue_audit](#marketplacecatalogueaudit), [chat_access_log](#marketplacechataccesslog), [chat_reads](#marketplacechatreads), [complaints](#marketplacecomplaints), [customer_ratings](#marketplacecustomerratings), [dispute_outcomes](#marketplacedisputeoutcomes), [earnings_ledger](#marketplaceearningsledger), [fraud_actions](#marketplacefraudactions), [fraud_signals](#marketplacefraudsignals), [localities](#marketplacelocalities), [notification_reads](#marketplacenotificationreads), [offers](#marketplaceoffers), [payment_webhooks](#marketplacepaymentwebhooks), [payments](#marketplacepayments), [payouts](#marketplacepayouts), [pro_profiles](#marketplaceproprofiles), [problem_requests](#marketplaceproblemrequests), [professional_directory](#marketplaceprofessionaldirectory), [published_reviews](#marketplacepublishedreviews), [receipts](#marketplacereceipts), [reliability_events](#marketplacereliabilityevents), [reviews](#marketplacereviews), [rework_claims](#marketplacereworkclaims), [services](#marketplaceservices), [settings](#marketplacesettings), [settings_audit](#marketplacesettingsaudit), [slot_holds](#marketplaceslotholds), [ticket_messages](#marketplaceticketmessages), [tickets](#marketplacetickets), [time_off](#marketplacetimeoff), [trade_fees](#marketplacetradefees), [trust_snapshots](#marketplacetrustsnapshots), [weekly_hours](#marketplaceweeklyhours), [worker_locations](#marketplaceworkerlocations)

## Schema `identity_v3`

<a id="identityv3accountactions"></a>
### identity_v3.account_actions

API access: INSERT, SELECT

| Column | Type | Null | Default |
|---|---|---|---|
| id | bigint | no |  |
| account | uuid | no |  |
| action | text | no |  |
| reason | text | no |  |
| actor | uuid | no |  |
| effects | jsonb | no | '{}'::jsonb |
| created_at | timestamp with time zone | no | now() |

Constraints:

- check: `CHECK ((action = ANY (ARRAY['suspend'::text, 'reactivate'::text])))`
- check: `CHECK ((account <> actor))`
- check: `CHECK (((length(TRIM(BOTH FROM reason)) >= 5) AND (length(TRIM(BOTH FROM reason)) <= 500)))`
- foreign key: `FOREIGN KEY (account) REFERENCES identity_v3.accounts(id)`
- foreign key: `FOREIGN KEY (actor) REFERENCES identity_v3.accounts(id)`
- primary key: `PRIMARY KEY (id)`

Indexes: `btree (account, created_at DESC)`

<a id="identityv3accounts"></a>
### identity_v3.accounts

API access: INSERT, SELECT, UPDATE

| Column | Type | Null | Default |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| email | text | no |  |
| phone | text | yes |  |
| password_hash | text | no |  |
| role | text | no |  |
| enabled | boolean | no | true |
| email_verified | boolean | no | false |
| phone_verified | boolean | no | false |
| display_name | text | no |  |
| totp_cipher | text | yes |  |
| last_totp_step | bigint | no | '-1'::integer |
| created_at | timestamp with time zone | no | now() |

Constraints:

- check: `CHECK ((((role = ANY (ARRAY['customer'::text, 'professional'::text])) AND (phone IS NOT NULL) AND (totp_cipher IS NULL)) OR ((role <> ALL (ARRAY['customer'::text, 'professional'::text])) AND (totp_cipher IS NOT NULL))))`
- check: `CHECK (((length(display_name) >= 1) AND (length(display_name) <= 100)))`
- check: `CHECK ((email = lower(email)))`
- check: `CHECK ((role = ANY (ARRAY['customer'::text, 'professional'::text, 'super_admin'::text, 'verifier'::text, 'support'::text, 'finance'::text])))`
- primary key: `PRIMARY KEY (id)`
- unique: `UNIQUE (email)`
- unique: `UNIQUE (phone)`

<a id="identityv3authaudit"></a>
### identity_v3.auth_audit

API access: INSERT

| Column | Type | Null | Default |
|---|---|---|---|
| id | bigint | no |  |
| account_id | uuid | yes |  |
| event | text | no |  |
| created_at | timestamp with time zone | no | now() |

Constraints:

- foreign key: `FOREIGN KEY (account_id) REFERENCES identity_v3.accounts(id)`
- primary key: `PRIMARY KEY (id)`

Indexes: `btree (account_id, created_at)`

<a id="identityv3challenges"></a>
### identity_v3.challenges

API access: DELETE, INSERT, SELECT, UPDATE

| Column | Type | Null | Default |
|---|---|---|---|
| account_id | uuid | no |  |
| purpose | text | no |  |
| digest | text | no |  |
| expires_at | timestamp with time zone | no |  |
| sent_at | timestamp with time zone | no | now() |
| attempts | integer | no | 0 |

Constraints:

- check: `CHECK ((purpose = ANY (ARRAY['email'::text, 'phone'::text, 'reset'::text])))`
- foreign key: `FOREIGN KEY (account_id) REFERENCES identity_v3.accounts(id)`
- primary key: `PRIMARY KEY (account_id, purpose)`

<a id="identityv3consentlogs"></a>
### identity_v3.consent_logs

API access: INSERT

| Column | Type | Null | Default |
|---|---|---|---|
| id | bigint | no |  |
| account_id | uuid | no |  |
| notice_version | text | no |  |
| created_at | timestamp with time zone | no | now() |

Constraints:

- foreign key: `FOREIGN KEY (account_id) REFERENCES identity_v3.accounts(id)`
- primary key: `PRIMARY KEY (id)`

<a id="identityv3servicecategories"></a>
### identity_v3.service_categories

API access: SELECT

| Column | Type | Null | Default |
|---|---|---|---|
| slug | text | no |  |
| name | text | no |  |

Constraints:

- primary key: `PRIMARY KEY (slug)`

<a id="identityv3sessions"></a>
### identity_v3.sessions

API access: DELETE, INSERT, SELECT, UPDATE

| Column | Type | Null | Default |
|---|---|---|---|
| token_hash | text | no |  |
| account_id | uuid | no |  |
| expires_at | timestamp with time zone | no |  |

Constraints:

- foreign key: `FOREIGN KEY (account_id) REFERENCES identity_v3.accounts(id)`
- primary key: `PRIMARY KEY (token_hash)`

Indexes: `btree (account_id)`; `btree (expires_at)`

<a id="identityv3throttle"></a>
### identity_v3.throttle (unlogged)

API access: DELETE, INSERT, SELECT, UPDATE

| Column | Type | Null | Default |
|---|---|---|---|
| bucket | text | no |  |
| count | integer | no |  |
| until_time | timestamp with time zone | no |  |

Constraints:

- primary key: `PRIMARY KEY (bucket)`

Indexes: `btree (until_time)`

## Schema `onboarding`

<a id="onboardinganalysisjobs"></a>
### onboarding.analysis_jobs

API access: INSERT, SELECT

| Column | Type | Null | Default |
|---|---|---|---|
| evidence | uuid | no |  |
| state | text | no | 'Pending'::text |
| queued_at | timestamp with time zone | no | now() |
| attempts | integer | no | 0 |
| next_at | timestamp with time zone | no | now() |
| updated_at | timestamp with time zone | no | now() |
| last_error | text | yes |  |

Constraints:

- check: `CHECK (((attempts >= 0) AND (attempts <= 20)))`
- check: `CHECK (((last_error IS NULL) OR (length(last_error) <= 200)))`
- check: `CHECK ((state = ANY (ARRAY['Pending'::text, 'Running'::text, 'Completed'::text, 'Failed'::text])))`
- foreign key: `FOREIGN KEY (evidence) REFERENCES onboarding.evidence(id)`
- primary key: `PRIMARY KEY (evidence)`

Indexes: `btree (next_at) WHERE (state = ANY (ARRAY['Pending'::text, 'Running'::text]))`

<a id="onboardingcases"></a>
### onboarding.cases

API access: INSERT, SELECT

| Column | Type | Null | Default |
|---|---|---|---|
| owner | uuid | no |  |
| status | text | no | 'Draft'::text |
| version | integer | no | 0 |
| revision | integer | no | 0 |
| draft | jsonb | no | '{}'::jsonb |
| reason | text | yes |  |
| updated_at | timestamp with time zone | no | now() |

Constraints:

- check: `CHECK ((status = ANY (ARRAY['Draft'::text, 'Submitted'::text, 'UnderReview'::text, 'AdditionalInformationRequired'::text, 'Approved'::text, 'Rejected'::text])))`
- foreign key: `FOREIGN KEY (owner) REFERENCES identity_v3.accounts(id)`
- primary key: `PRIMARY KEY (owner)`

Triggers: `guard_staff_status` → `guard_status()`, `transition` → `transition()`

<a id="onboardingclaims"></a>
### onboarding.claims

API access: INSERT, SELECT

| Column | Type | Null | Default |
|---|---|---|---|
| owner | uuid | no |  |
| revision | integer | no |  |
| skill | text | no |  |
| outcome | text | no | 'Claimed'::text |

Constraints:

- check: `CHECK ((outcome = ANY (ARRAY['Claimed'::text, 'Confirmed'::text, 'Rejected'::text, 'Expired'::text])))`
- foreign key: `FOREIGN KEY (owner, revision) REFERENCES onboarding.submissions(owner, revision)`
- foreign key: `FOREIGN KEY (skill) REFERENCES onboarding.skills(slug)`
- primary key: `PRIMARY KEY (owner, revision, skill)`

Triggers: `physical_check_guard` → `physical_check_guard()`

<a id="onboardingevidence"></a>
### onboarding.evidence

API access: INSERT, SELECT

| Column | Type | Null | Default |
|---|---|---|---|
| id | uuid | no |  |
| owner | uuid | no |  |
| kind | text | no |  |
| skill | text | yes |  |
| mime | text | no |  |
| size | integer | no |  |
| id_type | text | yes |  |
| digest | text | no |  |
| ready | boolean | no | false |
| created_at | timestamp with time zone | no | now() |

Constraints:

- check: `CHECK (((kind = 'identity'::text) = (id_type IS NOT NULL)))`
- check: `CHECK (((kind = ANY (ARRAY['certificate'::text, 'video'::text])) = (skill IS NOT NULL)))`
- check: `CHECK ((id_type = ANY (ARRAY['voter-id'::text, 'driving-licence'::text])))`
- check: `CHECK ((kind = ANY (ARRAY['photo'::text, 'identity'::text, 'certificate'::text, 'video'::text])))`
- check: `CHECK ((size > 0))`
- foreign key: `FOREIGN KEY (owner) REFERENCES onboarding.cases(owner)`
- foreign key: `FOREIGN KEY (skill) REFERENCES onboarding.skills(slug)`
- primary key: `PRIMARY KEY (id)`
- unique: `UNIQUE (owner, id)`

Indexes: `btree (owner, created_at DESC)`; `btree (digest, owner) WHERE ((kind = 'identity'::text) AND ready)`

<a id="onboardingskills"></a>
### onboarding.skills

API access: INSERT, SELECT

| Column | Type | Null | Default |
|---|---|---|---|
| slug | text | no |  |
| trade | text | no |  |
| service | text | no |  |
| label | text | no |  |
| instruction | text | no |  |
| active | boolean | no | true |

Constraints:

- foreign key: `FOREIGN KEY (trade) REFERENCES identity_v3.service_categories(slug)`
- primary key: `PRIMARY KEY (slug)`

<a id="onboardingsubmissions"></a>
### onboarding.submissions

API access: INSERT, SELECT

| Column | Type | Null | Default |
|---|---|---|---|
| owner | uuid | no |  |
| revision | integer | no |  |
| profile | jsonb | no |  |
| consent_version | text | no |  |
| submitted_at | timestamp with time zone | no | now() |

Constraints:

- foreign key: `FOREIGN KEY (owner) REFERENCES onboarding.cases(owner)`
- primary key: `PRIMARY KEY (owner, revision)`

<a id="onboardingsubmittedevidence"></a>
### onboarding.submitted_evidence

API access: INSERT, SELECT

| Column | Type | Null | Default |
|---|---|---|---|
| owner | uuid | no |  |
| revision | integer | no |  |
| evidence | uuid | no |  |

Constraints:

- foreign key: `FOREIGN KEY (owner, evidence) REFERENCES onboarding.evidence(owner, id)`
- foreign key: `FOREIGN KEY (owner, revision) REFERENCES onboarding.submissions(owner, revision)`
- primary key: `PRIMARY KEY (owner, revision, evidence)`

Indexes: `btree (evidence)`

## Schema `verification`

<a id="verificationdocumentsignatures"></a>
### verification.document_signatures

API access: INSERT, SELECT

| Column | Type | Null | Default |
|---|---|---|---|
| evidence | uuid | no |  |
| owner | uuid | no |  |
| version | text | no |  |
| sealed | bytea | no |  |
| card_found | boolean | no |  |
| created_at | timestamp with time zone | no | now() |

Constraints:

- check: `CHECK ((octet_length(sealed) <= 40000))`
- check: `CHECK ((version ~ '^[a-z0-9-]{1,20}$'::text))`
- foreign key: `FOREIGN KEY (evidence) REFERENCES onboarding.evidence(id)`
- foreign key: `FOREIGN KEY (owner) REFERENCES identity_v3.accounts(id)`
- primary key: `PRIMARY KEY (evidence)`

Indexes: `btree (version, owner)`

<a id="verificationeligibleskills"></a>
### verification.eligible_skills (view)

API access: SELECT

| Column | Type | Null | Default |
|---|---|---|---|
| owner | uuid | yes |  |
| revision | integer | yes |  |
| skill | text | yes |  |

<a id="verificationevents"></a>
### verification.events

API access: SELECT

| Column | Type | Null | Default |
|---|---|---|---|
| id | uuid | no |  |
| owner | uuid | no |  |
| revision | integer | no |  |
| actor | uuid | no |  |
| role | text | no |  |
| action | text | no |  |
| reason | text | no |  |
| details | jsonb | no |  |
| base_version | integer | no |  |
| created_at | timestamp with time zone | no | clock_timestamp() |

Constraints:

- check: `CHECK ((action = ANY (ARRAY['Start'::text, 'Approve'::text, 'Reject'::text, 'RequestInformation'::text, 'RevokeSkill'::text])))`
- check: `CHECK (((length(TRIM(BOTH FROM reason)) >= 1) AND (length(TRIM(BOTH FROM reason)) <= 1000)))`
- check: `CHECK ((role = ANY (ARRAY['verifier'::text, 'super_admin'::text])))`
- foreign key: `FOREIGN KEY (actor) REFERENCES identity_v3.accounts(id)`
- foreign key: `FOREIGN KEY (owner, revision) REFERENCES onboarding.submissions(owner, revision)`
- primary key: `PRIMARY KEY (id)`
- unique: `UNIQUE (owner, base_version)`

Indexes: `btree (owner, created_at DESC)`

<a id="verificationevidencesummary"></a>
### verification.evidence_summary (view)

API access: SELECT

| Column | Type | Null | Default |
|---|---|---|---|
| owner | uuid | yes |  |
| revision | integer | yes |  |
| id | uuid | yes |  |
| kind | text | yes |  |
| mime | text | yes |  |
| size | integer | yes |  |
| skill | text | yes |  |
| id_type | text | yes |  |
| analysis_state | text | yes |  |
| duplicate_identity | boolean | yes |  |
| flagged | boolean | yes |  |

<a id="verificationfindings"></a>
### verification.findings

API access: INSERT, SELECT

| Column | Type | Null | Default |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| evidence | uuid | no |  |
| model_version | text | no |  |
| reason | text | no |  |
| flagged | boolean | no |  |
| confidence | numeric | yes |  |
| abstained | boolean | no |  |
| advisory | boolean | no | true |
| created_at | timestamp with time zone | no | now() |
| label | text | yes |  |
| details | jsonb | yes |  |
| heatmap | uuid | yes |  |

Constraints:

- check: `CHECK (advisory)`
- check: `CHECK (((confidence >= (0)::numeric) AND (confidence <= (1)::numeric)))`
- check: `CHECK (((label IS NULL) OR (label = ANY (ARRAY['No obvious anomaly'::text, 'Needs manual inspection'::text, 'Suspicious anomaly'::text, 'Insufficient quality'::text]))))`
- check: `CHECK (((length(TRIM(BOTH FROM reason)) >= 1) AND (length(TRIM(BOTH FROM reason)) <= 1000)))`
- foreign key: `FOREIGN KEY (evidence) REFERENCES onboarding.evidence(id)`
- primary key: `PRIMARY KEY (id)`

Indexes: `btree (evidence)`

<a id="verificationrevokedskills"></a>
### verification.revoked_skills

API access: SELECT

| Column | Type | Null | Default |
|---|---|---|---|
| owner | uuid | no |  |
| revision | integer | no |  |
| skill | text | no |  |
| event | uuid | no |  |

Constraints:

- foreign key: `FOREIGN KEY (event) REFERENCES verification.events(id)`
- foreign key: `FOREIGN KEY (owner, revision, skill) REFERENCES onboarding.claims(owner, revision, skill)`
- primary key: `PRIMARY KEY (owner, revision, skill)`

<a id="verificationsitevisits"></a>
### verification.site_visits

API access: INSERT, SELECT

| Column | Type | Null | Default |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| owner | uuid | no |  |
| revision | integer | no |  |
| scheduled_for | timestamp with time zone | no |  |
| place | text | no |  |
| status | text | no | 'Scheduled'::text |
| outcome | text | yes |  |
| notes | text | yes |  |
| scheduled_by | uuid | no |  |
| recorded_by | uuid | yes |  |
| recorded_at | timestamp with time zone | yes |  |
| created_at | timestamp with time zone | no | now() |

Constraints:

- check: `CHECK (((status = 'Completed'::text) = (outcome IS NOT NULL)))`
- check: `CHECK (((status = 'Scheduled'::text) OR ((recorded_by IS NOT NULL) AND (recorded_at IS NOT NULL) AND (length(TRIM(BOTH FROM COALESCE(notes, ''::text))) >= 5))))`
- check: `CHECK ((length(notes) <= 1000))`
- check: `CHECK ((outcome = ANY (ARRAY['Passed'::text, 'Failed'::text])))`
- check: `CHECK (((length(TRIM(BOTH FROM place)) >= 3) AND (length(TRIM(BOTH FROM place)) <= 200)))`
- check: `CHECK ((status = ANY (ARRAY['Scheduled'::text, 'Completed'::text, 'Cancelled'::text])))`
- foreign key: `FOREIGN KEY (owner) REFERENCES identity_v3.accounts(id)`
- foreign key: `FOREIGN KEY (owner, revision) REFERENCES onboarding.submissions(owner, revision)`
- foreign key: `FOREIGN KEY (recorded_by) REFERENCES identity_v3.accounts(id)`
- foreign key: `FOREIGN KEY (scheduled_by) REFERENCES identity_v3.accounts(id)`
- primary key: `PRIMARY KEY (id)`

Indexes: `unique btree (owner, revision) WHERE (status = 'Scheduled'::text)`; `btree (owner, revision, created_at DESC)`

<a id="verificationskillresults"></a>
### verification.skill_results (view)

API access: SELECT

| Column | Type | Null | Default |
|---|---|---|---|
| owner | uuid | yes |  |
| revision | integer | yes |  |
| skill | text | yes |  |
| label | text | yes |  |
| outcome | text | yes |  |
| reason | text | yes |  |

<a id="verificationvideoreviews"></a>
### verification.video_reviews

API access: INSERT, SELECT

| Column | Type | Null | Default |
|---|---|---|---|
| id | bigint | no |  |
| evidence | uuid | no |  |
| reviewer | uuid | no |  |
| rubric_version | text | no |  |
| finding | uuid | yes |  |
| marks | jsonb | no |  |
| note | text | no |  |
| created_at | timestamp with time zone | no | now() |

Constraints:

- check: `CHECK ((jsonb_typeof(marks) = 'object'::text))`
- check: `CHECK (((length(TRIM(BOTH FROM note)) >= 5) AND (length(TRIM(BOTH FROM note)) <= 1000)))`
- check: `CHECK ((rubric_version ~ '^[a-z0-9-]{1,30}$'::text))`
- foreign key: `FOREIGN KEY (evidence) REFERENCES onboarding.evidence(id)`
- foreign key: `FOREIGN KEY (finding) REFERENCES verification.findings(id)`
- foreign key: `FOREIGN KEY (reviewer) REFERENCES identity_v3.accounts(id)`
- primary key: `PRIMARY KEY (id)`

Indexes: `btree (evidence, created_at DESC)`

<a id="verificationvideosignatures"></a>
### verification.video_signatures

API access: INSERT, SELECT

| Column | Type | Null | Default |
|---|---|---|---|
| evidence | uuid | no |  |
| owner | uuid | no |  |
| version | text | no |  |
| sealed | bytea | no |  |
| frames | integer | no |  |
| created_at | timestamp with time zone | no | now() |

Constraints:

- check: `CHECK (((frames >= 0) AND (frames <= 8)))`
- check: `CHECK ((octet_length(sealed) <= 32000))`
- check: `CHECK ((version ~ '^[a-z0-9-]{1,20}$'::text))`
- foreign key: `FOREIGN KEY (evidence) REFERENCES onboarding.evidence(id)`
- foreign key: `FOREIGN KEY (owner) REFERENCES identity_v3.accounts(id)`
- primary key: `PRIMARY KEY (evidence)`

Indexes: `btree (version, owner)`

## Schema `marketplace`

<a id="marketplaceaddresses"></a>
### marketplace.addresses

API access: DELETE, INSERT, SELECT, UPDATE

| Column | Type | Null | Default |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| owner | uuid | no |  |
| label | text | no |  |
| line | text | no |  |
| locality | text | yes |  |
| created_at | timestamp with time zone | no | now() |
| updated_at | timestamp with time zone | no | now() |

Constraints:

- check: `CHECK (((length(TRIM(BOTH FROM label)) >= 1) AND (length(TRIM(BOTH FROM label)) <= 40)))`
- check: `CHECK (((length(TRIM(BOTH FROM line)) >= 3) AND (length(TRIM(BOTH FROM line)) <= 300)))`
- foreign key: `FOREIGN KEY (locality) REFERENCES marketplace.localities(slug)`
- foreign key: `FOREIGN KEY (owner) REFERENCES identity_v3.accounts(id)`
- primary key: `PRIMARY KEY (id)`

Indexes: `btree (owner, created_at DESC)`

<a id="marketplaceauditlog"></a>
### marketplace.audit_log (view)

API access: SELECT

| Column | Type | Null | Default |
|---|---|---|---|
| id | text | yes |  |
| at | timestamp with time zone | yes |  |
| area | text | yes |  |
| action | text | yes |  |
| actor | uuid | yes |  |
| subject | text | yes |  |
| reason | text | yes |  |

<a id="marketplacebillitems"></a>
### marketplace.bill_items

API access: INSERT, SELECT, UPDATE

| Column | Type | Null | Default |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| booking | uuid | no |  |
| kind | text | no |  |
| label | text | no |  |
| quantity | integer | no |  |
| unit_paise | integer | no |  |
| approval | text | no |  |
| created_at | timestamp with time zone | no | now() |

Constraints:

- check: `CHECK ((approval = ANY (ARRAY['Included'::text, 'Pending'::text, 'Approved'::text, 'Declined'::text])))`
- check: `CHECK ((kind = ANY (ARRAY['visit'::text, 'labour'::text, 'material'::text])))`
- check: `CHECK (((length(TRIM(BOTH FROM label)) >= 2) AND (length(TRIM(BOTH FROM label)) <= 120)))`
- check: `CHECK (((quantity >= 1) AND (quantity <= 100)))`
- check: `CHECK (((unit_paise >= 0) AND (unit_paise <= 5000000)))`
- foreign key: `FOREIGN KEY (booking) REFERENCES marketplace.bookings(id)`
- primary key: `PRIMARY KEY (id)`

Indexes: `btree (booking, created_at)`

<a id="marketplacebookingevents"></a>
### marketplace.booking_events

API access: INSERT, SELECT

| Column | Type | Null | Default |
|---|---|---|---|
| id | bigint | no |  |
| booking | uuid | no |  |
| actor | uuid | yes |  |
| event | text | no |  |
| note | text | yes |  |
| created_at | timestamp with time zone | no | now() |

Constraints:

- check: `CHECK ((length(note) <= 500))`
- foreign key: `FOREIGN KEY (actor) REFERENCES identity_v3.accounts(id)`
- foreign key: `FOREIGN KEY (booking) REFERENCES marketplace.bookings(id)`
- primary key: `PRIMARY KEY (id)`

Indexes: `btree (booking, id)`

<a id="marketplacebookingmessages"></a>
### marketplace.booking_messages

API access: INSERT, SELECT

| Column | Type | Null | Default |
|---|---|---|---|
| id | bigint | no |  |
| booking | uuid | no |  |
| professional | uuid | no |  |
| author | uuid | no |  |
| author_role | text | no |  |
| body | text | no |  |
| masked | boolean | no | false |
| created_at | timestamp with time zone | no | now() |

Constraints:

- check: `CHECK ((author_role = ANY (ARRAY['customer'::text, 'professional'::text])))`
- check: `CHECK (((char_length(body) >= 1) AND (char_length(body) <= 1000)))`
- foreign key: `FOREIGN KEY (author) REFERENCES identity_v3.accounts(id)`
- foreign key: `FOREIGN KEY (booking) REFERENCES marketplace.bookings(id)`
- foreign key: `FOREIGN KEY (professional) REFERENCES identity_v3.accounts(id)`
- primary key: `PRIMARY KEY (id)`

Indexes: `btree (author, created_at)`; `btree (booking, professional, id)`

<a id="marketplacebookings"></a>
### marketplace.bookings

API access: INSERT, SELECT, UPDATE

| Column | Type | Null | Default |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| ref | text | no |  |
| customer | uuid | no |  |
| professional | uuid | no |  |
| trade | text | no |  |
| skills | text[] | no | '{}'::text[] |
| problem | text | no |  |
| address | text | no |  |
| locality | text | yes |  |
| mode | text | no |  |
| slot_start | timestamp with time zone | no |  |
| status | text | no | 'Requested'::text |
| estimate_paise | integer | no |  |
| match_score | integer | yes |  |
| problem_request | uuid | yes |  |
| start_code | text | yes |  |
| start_attempts | integer | no | 0 |
| payment_status | text | no | 'Unpaid'::text |
| payment_method | text | yes |  |
| note | text | yes |  |
| idempotency_key | text | no |  |
| created_at | timestamp with time zone | no | now() |
| updated_at | timestamp with time zone | no | now() |
| trip_stage | text | yes |  |
| trip_updated_at | timestamp with time zone | yes |  |
| dispatch | text | no | 'chosen'::text |
| dispatch_round | smallint | no | 1 |
| service | text | yes |  |
| completed_at | timestamp with time zone | yes |  |
| confirmed_at | timestamp with time zone | yes |  |
| cash_reported_at | timestamp with time zone | yes |  |
| closed_at | timestamp with time zone | yes |  |
| cancel_charge_paise | integer | yes |  |
| platform_fee_paise | integer | no | 0 |

Constraints:

- check: `CHECK (((length(TRIM(BOTH FROM address)) >= 3) AND (length(TRIM(BOTH FROM address)) <= 300)))`
- check: `CHECK (((cancel_charge_paise >= 0) AND (cancel_charge_paise <= 5000000)))`
- check: `CHECK ((customer <> professional))`
- check: `CHECK ((dispatch = ANY (ARRAY['chosen'::text, 'best_match'::text])))`
- check: `CHECK (((dispatch_round >= 1) AND (dispatch_round <= 50)))`
- check: `CHECK ((estimate_paise >= 0))`
- check: `CHECK (((length(idempotency_key) >= 8) AND (length(idempotency_key) <= 80)))`
- check: `CHECK (((match_score >= 0) AND (match_score <= 100)))`
- check: `CHECK ((mode = ANY (ARRAY['now'::text, 'scheduled'::text])))`
- check: `CHECK ((length(note) <= 500))`
- check: `CHECK ((payment_method = ANY (ARRAY['cash'::text, 'upi-simulated'::text, 'razorpay'::text])))`
- check: `CHECK ((payment_status = ANY (ARRAY['Unpaid'::text, 'Paid'::text])))`
- check: `CHECK (((platform_fee_paise >= 0) AND (platform_fee_paise <= 100000)))`
- check: `CHECK (((length(TRIM(BOTH FROM problem)) >= 3) AND (length(TRIM(BOTH FROM problem)) <= 1000)))`
- check: `CHECK ((start_code ~ '^[0-9]{4}$'::text))`
- check: `CHECK ((status = ANY (ARRAY['Requested'::text, 'Accepted'::text, 'Declined'::text, 'Unassigned'::text, 'InProgress'::text, 'Completed'::text, 'PaymentDue'::text, 'Closed'::text, 'Cancelled'::text, 'Disputed'::text])))`
- check: `CHECK ((trip_stage = ANY (ARRAY['OnTheWay'::text, 'Arrived'::text])))`
- foreign key: `FOREIGN KEY (customer) REFERENCES identity_v3.accounts(id)`
- foreign key: `FOREIGN KEY (locality) REFERENCES marketplace.localities(slug)`
- foreign key: `FOREIGN KEY (problem_request) REFERENCES marketplace.problem_requests(id)`
- foreign key: `FOREIGN KEY (professional) REFERENCES identity_v3.accounts(id)`
- foreign key: `FOREIGN KEY (service) REFERENCES marketplace.services(slug)`
- foreign key: `FOREIGN KEY (trade) REFERENCES identity_v3.service_categories(slug)`
- primary key: `PRIMARY KEY (id)`
- unique: `UNIQUE (customer, idempotency_key)`
- unique: `UNIQUE (ref)`

Indexes: `btree (customer, created_at DESC)`; `unique btree (professional, slot_start) WHERE (status = ANY (ARRAY['Requested'::text, 'Accepted'::text, 'InProgress'::text]))`; `btree (professional, created_at DESC)`

Triggers: `booking_fee_snapshot` → `booking_fee_snapshot()`, `booking_transition` → `booking_transition()`, `ledger_entry` → `ledger_entry()`

<a id="marketplacecatalogueaudit"></a>
### marketplace.catalogue_audit

API access: INSERT, SELECT

| Column | Type | Null | Default |
|---|---|---|---|
| id | bigint | no | nextval('marketplace.catalogue_audit_id_seq'::regclass) |
| entity | text | no |  |
| entity_key | text | no |  |
| old_value | jsonb | yes |  |
| new_value | jsonb | no |  |
| changed_by | uuid | no |  |
| reason | text | no |  |
| changed_at | timestamp with time zone | no | now() |

Constraints:

- check: `CHECK ((entity = ANY (ARRAY['trade_fee'::text, 'service'::text, 'skill'::text, 'locality'::text, 'physical_check'::text])))`
- check: `CHECK (((length(reason) >= 5) AND (length(reason) <= 300)))`
- foreign key: `FOREIGN KEY (changed_by) REFERENCES identity_v3.accounts(id)`
- primary key: `PRIMARY KEY (id)`

Indexes: `btree (entity, entity_key, changed_at DESC)`

<a id="marketplacechataccesslog"></a>
### marketplace.chat_access_log

API access: INSERT, SELECT

| Column | Type | Null | Default |
|---|---|---|---|
| id | bigint | no |  |
| booking | uuid | no |  |
| staff | uuid | no |  |
| accessed_at | timestamp with time zone | no | now() |

Constraints:

- foreign key: `FOREIGN KEY (booking) REFERENCES marketplace.bookings(id)`
- foreign key: `FOREIGN KEY (staff) REFERENCES identity_v3.accounts(id)`
- primary key: `PRIMARY KEY (id)`

Indexes: `btree (booking, accessed_at)`

<a id="marketplacechatreads"></a>
### marketplace.chat_reads

API access: INSERT, SELECT, UPDATE

| Column | Type | Null | Default |
|---|---|---|---|
| booking | uuid | no |  |
| account | uuid | no |  |
| last_read | bigint | no | 0 |

Constraints:

- foreign key: `FOREIGN KEY (account) REFERENCES identity_v3.accounts(id)`
- foreign key: `FOREIGN KEY (booking) REFERENCES marketplace.bookings(id)`
- primary key: `PRIMARY KEY (booking, account)`

<a id="marketplacecomplaints"></a>
### marketplace.complaints

API access: INSERT, SELECT

| Column | Type | Null | Default |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| booking | uuid | no |  |
| reporter | uuid | no |  |
| reporter_role | text | no |  |
| kind | text | no |  |
| urgent | boolean | no | false |
| note | text | no | ''::text |
| status | text | no | 'Open'::text |
| created_at | timestamp with time zone | no | now() |

Constraints:

- check: `CHECK ((kind = ANY (ARRAY['safety'::text, 'no_show'::text, 'quality'::text, 'behaviour'::text, 'billing'::text, 'other'::text])))`
- check: `CHECK ((length(note) <= 500))`
- check: `CHECK ((reporter_role = ANY (ARRAY['customer'::text, 'professional'::text])))`
- check: `CHECK ((status = ANY (ARRAY['Open'::text, 'Closed'::text])))`
- foreign key: `FOREIGN KEY (booking) REFERENCES marketplace.bookings(id)`
- foreign key: `FOREIGN KEY (reporter) REFERENCES identity_v3.accounts(id)`
- primary key: `PRIMARY KEY (id)`

Indexes: `btree (booking, created_at DESC)`; `btree (status, urgent DESC, created_at DESC)`

<a id="marketplacecustomerratings"></a>
### marketplace.customer_ratings

API access: INSERT, SELECT

| Column | Type | Null | Default |
|---|---|---|---|
| booking | uuid | no |  |
| professional | uuid | no |  |
| customer | uuid | no |  |
| rating | integer | no |  |
| note | text | no | ''::text |
| created_at | timestamp with time zone | no | now() |

Constraints:

- check: `CHECK ((length(note) <= 300))`
- check: `CHECK (((rating >= 1) AND (rating <= 5)))`
- foreign key: `FOREIGN KEY (booking) REFERENCES marketplace.bookings(id)`
- foreign key: `FOREIGN KEY (customer) REFERENCES identity_v3.accounts(id)`
- foreign key: `FOREIGN KEY (professional) REFERENCES identity_v3.accounts(id)`
- primary key: `PRIMARY KEY (booking)`

<a id="marketplacedisputeoutcomes"></a>
### marketplace.dispute_outcomes

API access: INSERT, SELECT

| Column | Type | Null | Default |
|---|---|---|---|
| booking | uuid | no |  |
| outcome | text | no |  |
| decided_by | uuid | no |  |
| created_at | timestamp with time zone | no | now() |

Constraints:

- check: `CHECK ((outcome = ANY (ARRAY['customer'::text, 'professional'::text, 'shared'::text])))`
- foreign key: `FOREIGN KEY (booking) REFERENCES marketplace.bookings(id)`
- foreign key: `FOREIGN KEY (decided_by) REFERENCES identity_v3.accounts(id)`
- primary key: `PRIMARY KEY (booking)`

<a id="marketplaceearningsledger"></a>
### marketplace.earnings_ledger

API access: INSERT, SELECT, UPDATE

| Column | Type | Null | Default |
|---|---|---|---|
| id | bigint | no |  |
| professional | uuid | no |  |
| booking | uuid | no |  |
| kind | text | no |  |
| amount_paise | integer | no |  |
| fee_paise | integer | no | 0 |
| settlement | text | no |  |
| payout | uuid | yes |  |
| created_at | timestamp with time zone | no | now() |

Constraints:

- check: `CHECK ((amount_paise >= 0))`
- check: `CHECK ((fee_paise >= 0))`
- check: `CHECK ((kind = ANY (ARRAY['job'::text, 'cancel_charge'::text])))`
- check: `CHECK ((settlement = ANY (ARRAY['online'::text, 'cash'::text, 'simulated'::text, 'unpaid'::text])))`
- foreign key: `FOREIGN KEY (booking) REFERENCES marketplace.bookings(id)`
- foreign key: `FOREIGN KEY (payout) REFERENCES marketplace.payouts(id)`
- foreign key: `FOREIGN KEY (professional) REFERENCES identity_v3.accounts(id)`
- primary key: `PRIMARY KEY (id)`
- unique: `UNIQUE (booking, kind)`

Indexes: `btree (professional, created_at DESC)`; `btree (professional) WHERE ((settlement = 'online'::text) AND (payout IS NULL))`

<a id="marketplacefraudactions"></a>
### marketplace.fraud_actions

API access: INSERT, SELECT

| Column | Type | Null | Default |
|---|---|---|---|
| id | bigint | no |  |
| signal | uuid | no |  |
| actor | uuid | no |  |
| action | text | no |  |
| from_status | text | no |  |
| to_status | text | no |  |
| reason | text | no |  |
| created_at | timestamp with time zone | no | now() |

Constraints:

- check: `CHECK ((action = ANY (ARRAY['note'::text, 'investigate'::text, 'escalate'::text, 'dismiss'::text, 'resolve'::text])))`
- check: `CHECK (((length(TRIM(BOTH FROM reason)) >= 5) AND (length(TRIM(BOTH FROM reason)) <= 500)))`
- foreign key: `FOREIGN KEY (actor) REFERENCES identity_v3.accounts(id)`
- foreign key: `FOREIGN KEY (signal) REFERENCES marketplace.fraud_signals(id)`
- primary key: `PRIMARY KEY (id)`

Indexes: `btree (signal, id)`

<a id="marketplacefraudsignals"></a>
### marketplace.fraud_signals

API access: INSERT, SELECT

| Column | Type | Null | Default |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| rule | text | no |  |
| rule_version | text | no |  |
| subject | uuid | no |  |
| subject_role | text | no |  |
| scope | text | no | ''::text |
| severity | text | no |  |
| summary | text | no |  |
| evidence | jsonb | no |  |
| status | text | no | 'Open'::text |
| latest_event_at | timestamp with time zone | no |  |
| first_seen | timestamp with time zone | no | now() |
| last_seen | timestamp with time zone | no | now() |
| updated_at | timestamp with time zone | no | now() |

Constraints:

- check: `CHECK ((jsonb_typeof(evidence) = 'object'::text))`
- check: `CHECK ((rule = ANY (ARRAY['urgent_burst'::text, 'repeat_cancellation'::text, 'bill_outlier'::text, 'review_pair'::text, 'duplicate_identity'::text, 'duplicate_video'::text, 'location_jump'::text])))`
- check: `CHECK ((rule_version ~ '^[a-z0-9-]{1,24}$'::text))`
- check: `CHECK ((length(scope) <= 80))`
- check: `CHECK ((severity = ANY (ARRAY['low'::text, 'medium'::text, 'high'::text])))`
- check: `CHECK ((status = ANY (ARRAY['Open'::text, 'Investigating'::text, 'Escalated'::text, 'Dismissed'::text, 'Resolved'::text])))`
- check: `CHECK ((subject_role = ANY (ARRAY['customer'::text, 'professional'::text])))`
- check: `CHECK (((length(TRIM(BOTH FROM summary)) >= 5) AND (length(TRIM(BOTH FROM summary)) <= 400)))`
- foreign key: `FOREIGN KEY (subject) REFERENCES identity_v3.accounts(id)`
- primary key: `PRIMARY KEY (id)`

Indexes: `unique btree (rule, subject, scope) WHERE (status = ANY (ARRAY['Open'::text, 'Investigating'::text, 'Escalated'::text]))`; `btree (status, severity, last_seen DESC)`

<a id="marketplacelocalities"></a>
### marketplace.localities

API access: INSERT, SELECT

| Column | Type | Null | Default |
|---|---|---|---|
| slug | text | no |  |
| name | text | no |  |
| city | text | no | 'Pune'::text |
| lat | double precision | no |  |
| lng | double precision | no |  |
| active | boolean | no | true |

Constraints:

- check: `CHECK (((lat >= ('-90'::integer)::double precision) AND (lat <= (90)::double precision)))`
- check: `CHECK (((lng >= ('-180'::integer)::double precision) AND (lng <= (180)::double precision)))`
- check: `CHECK ((slug ~ '^[a-z][a-z-]{1,39}$'::text))`
- primary key: `PRIMARY KEY (slug)`

<a id="marketplacenotificationreads"></a>
### marketplace.notification_reads

API access: INSERT, SELECT, UPDATE

| Column | Type | Null | Default |
|---|---|---|---|
| account | uuid | no |  |
| seen_until | bigint | no | 0 |
| updated_at | timestamp with time zone | no | now() |

Constraints:

- check: `CHECK ((seen_until >= 0))`
- foreign key: `FOREIGN KEY (account) REFERENCES identity_v3.accounts(id)`
- primary key: `PRIMARY KEY (account)`

<a id="marketplaceoffers"></a>
### marketplace.offers

API access: INSERT, SELECT

| Column | Type | Null | Default |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| booking | uuid | no |  |
| professional | uuid | no |  |
| round | smallint | no | 1 |
| status | text | no | 'Offered'::text |
| offered_at | timestamp with time zone | no | now() |
| expires_at | timestamp with time zone | no |  |
| responded_at | timestamp with time zone | yes |  |
| reason | text | yes |  |

Constraints:

- check: `CHECK ((expires_at > offered_at))`
- check: `CHECK ((length(reason) <= 300))`
- check: `CHECK ((status = ANY (ARRAY['Offered'::text, 'Accepted'::text, 'Declined'::text, 'Expired'::text, 'Withdrawn'::text])))`
- foreign key: `FOREIGN KEY (booking) REFERENCES marketplace.bookings(id)`
- foreign key: `FOREIGN KEY (professional) REFERENCES identity_v3.accounts(id)`
- primary key: `PRIMARY KEY (id)`
- unique: `UNIQUE (booking, round, professional)`

Indexes: `btree (expires_at) WHERE (status = 'Offered'::text)`; `unique btree (booking) WHERE (status = 'Offered'::text)`; `btree (professional, offered_at DESC)`

<a id="marketplacepaymentwebhooks"></a>
### marketplace.payment_webhooks

API access: INSERT, SELECT

| Column | Type | Null | Default |
|---|---|---|---|
| event_id | text | no |  |
| event | text | no |  |
| order_id | text | yes |  |
| payment_id | text | yes |  |
| outcome | text | no |  |
| received_at | timestamp with time zone | no | now() |

Constraints:

- check: `CHECK ((length(event) <= 60))`
- check: `CHECK (((length(event_id) >= 4) AND (length(event_id) <= 80)))`
- check: `CHECK ((outcome = ANY (ARRAY['settled'::text, 'already_settled'::text, 'failed'::text, 'ignored'::text, 'unknown_order'::text, 'amount_mismatch'::text])))`
- primary key: `PRIMARY KEY (event_id)`

<a id="marketplacepayments"></a>
### marketplace.payments

API access: INSERT, SELECT, UPDATE

| Column | Type | Null | Default |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| booking | uuid | no |  |
| customer | uuid | no |  |
| provider | text | no |  |
| mode | text | no |  |
| purpose | text | no |  |
| amount_paise | integer | no |  |
| currency | text | no | 'INR'::text |
| order_id | text | no |  |
| payment_id | text | yes |  |
| status | text | no | 'Created'::text |
| confirmed_via | text | yes |  |
| created_at | timestamp with time zone | no | now() |
| paid_at | timestamp with time zone | yes |  |

Constraints:

- check: `CHECK ((amount_paise > 0))`
- check: `CHECK ((confirmed_via = ANY (ARRAY['checkout'::text, 'webhook'::text])))`
- check: `CHECK ((currency = 'INR'::text))`
- check: `CHECK ((mode = 'test'::text))`
- check: `CHECK ((order_id ~ '^order_[A-Za-z0-9]{6,40}$'::text))`
- check: `CHECK ((payment_id ~ '^pay_[A-Za-z0-9]{6,40}$'::text))`
- check: `CHECK ((provider = 'razorpay'::text))`
- check: `CHECK ((purpose = ANY (ARRAY['bill'::text, 'cancel_charge'::text])))`
- check: `CHECK ((status = ANY (ARRAY['Created'::text, 'Paid'::text, 'Failed'::text])))`
- foreign key: `FOREIGN KEY (booking) REFERENCES marketplace.bookings(id)`
- foreign key: `FOREIGN KEY (customer) REFERENCES identity_v3.accounts(id)`
- primary key: `PRIMARY KEY (id)`
- unique: `UNIQUE (order_id)`
- unique: `UNIQUE (payment_id)`

Indexes: `btree (booking, created_at DESC)`

<a id="marketplacepayouts"></a>
### marketplace.payouts

API access: INSERT, SELECT, UPDATE

| Column | Type | Null | Default |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| ref | text | no |  |
| professional | uuid | no |  |
| amount_paise | integer | no |  |
| jobs | integer | no |  |
| status | text | no | 'Pending'::text |
| created_by | uuid | no |  |
| created_at | timestamp with time zone | no | now() |
| decided_by | uuid | yes |  |
| decided_at | timestamp with time zone | yes |  |
| reference | text | yes |  |
| reason | text | yes |  |

Constraints:

- check: `CHECK ((amount_paise > 0))`
- check: `CHECK (((status = 'Pending'::text) = (decided_at IS NULL)))`
- check: `CHECK (((status <> 'Paid'::text) OR ((reference IS NOT NULL) AND (reason IS NOT NULL))))`
- check: `CHECK (((status <> 'Cancelled'::text) OR (reason IS NOT NULL)))`
- check: `CHECK ((jobs > 0))`
- check: `CHECK (((length(reason) >= 5) AND (length(reason) <= 300)))`
- check: `CHECK ((ref ~ '^PO-[A-Z0-9]{6}$'::text))`
- check: `CHECK (((length(reference) >= 3) AND (length(reference) <= 100)))`
- check: `CHECK ((status = ANY (ARRAY['Pending'::text, 'Paid'::text, 'Cancelled'::text])))`
- foreign key: `FOREIGN KEY (created_by) REFERENCES identity_v3.accounts(id)`
- foreign key: `FOREIGN KEY (decided_by) REFERENCES identity_v3.accounts(id)`
- foreign key: `FOREIGN KEY (professional) REFERENCES identity_v3.accounts(id)`
- primary key: `PRIMARY KEY (id)`
- unique: `UNIQUE (ref)`

Indexes: `unique btree (professional) WHERE (status = 'Pending'::text)`

<a id="marketplaceproprofiles"></a>
### marketplace.pro_profiles

API access: INSERT, SELECT, UPDATE

| Column | Type | Null | Default |
|---|---|---|---|
| owner | uuid | no |  |
| locality | text | no |  |
| radius_km | integer | no | 8 |
| visit_fee_paise | integer | no | 29900 |
| available | boolean | no | true |
| bio | text | no | ''::text |
| updated_at | timestamp with time zone | no | now() |
| online | boolean | no | false |
| online_since | timestamp with time zone | yes |  |
| daily_cap | smallint | yes |  |

Constraints:

- check: `CHECK ((length(bio) <= 500))`
- check: `CHECK (((daily_cap >= 1) AND (daily_cap <= 10)))`
- check: `CHECK (((radius_km >= 1) AND (radius_km <= 50)))`
- check: `CHECK (((visit_fee_paise >= 0) AND (visit_fee_paise <= 1000000)))`
- foreign key: `FOREIGN KEY (locality) REFERENCES marketplace.localities(slug)`
- foreign key: `FOREIGN KEY (owner) REFERENCES identity_v3.accounts(id)`
- primary key: `PRIMARY KEY (owner)`

<a id="marketplaceproblemrequests"></a>
### marketplace.problem_requests

API access: INSERT, SELECT

| Column | Type | Null | Default |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| account | uuid | yes |  |
| text_digest | text | no |  |
| language | text | yes |  |
| trade | text | yes |  |
| skills | text[] | no | '{}'::text[] |
| urgency | text | yes |  |
| method | text | no |  |
| model_version | text | yes |  |
| confidence | numeric | yes |  |
| confirmed_trade | text | yes |  |
| latency_ms | integer | yes |  |
| created_at | timestamp with time zone | no | now() |

Constraints:

- check: `CHECK (((confidence >= (0)::numeric) AND (confidence <= (1)::numeric)))`
- check: `CHECK ((urgency = ANY (ARRAY['normal'::text, 'high'::text, 'emergency'::text])))`
- foreign key: `FOREIGN KEY (account) REFERENCES identity_v3.accounts(id)`
- foreign key: `FOREIGN KEY (confirmed_trade) REFERENCES identity_v3.service_categories(slug)`
- foreign key: `FOREIGN KEY (trade) REFERENCES identity_v3.service_categories(slug)`
- primary key: `PRIMARY KEY (id)`

<a id="marketplaceprofessionaldirectory"></a>
### marketplace.professional_directory (view)

API access: SELECT

| Column | Type | Null | Default |
|---|---|---|---|
| owner | uuid | yes |  |
| display_name | text | yes |  |
| profile | jsonb | yes |  |
| locality | text | yes |  |
| radius_km | integer | yes |  |
| visit_fee_paise | integer | yes |  |
| available | boolean | yes |  |
| bio | text | yes |  |
| locality_name | text | yes |  |
| lat | double precision | yes |  |
| lng | double precision | yes |  |
| skills | text[] | yes |  |
| review_count | integer | yes |  |
| rating_sum | integer | yes |  |
| jobs_done | integer | yes |  |
| jobs_dropped | integer | yes |  |

<a id="marketplacepublishedreviews"></a>
### marketplace.published_reviews (view)

API access: SELECT

| Column | Type | Null | Default |
|---|---|---|---|
| booking | uuid | yes |  |
| customer | uuid | yes |  |
| professional | uuid | yes |  |
| rating | integer | yes |  |
| comment | text | yes |  |
| created_at | timestamp with time zone | yes |  |
| tags | text[] | yes |  |
| edited_at | timestamp with time zone | yes |  |

<a id="marketplacereceipts"></a>
### marketplace.receipts

API access: INSERT, SELECT

| Column | Type | Null | Default |
|---|---|---|---|
| booking | uuid | no |  |
| number | text | no |  |
| issued_at | timestamp with time zone | no | now() |
| snapshot | jsonb | no |  |

Constraints:

- check: `CHECK ((number ~ '^SSR-[0-9]{4}-[0-9]{6}$'::text))`
- foreign key: `FOREIGN KEY (booking) REFERENCES marketplace.bookings(id)`
- primary key: `PRIMARY KEY (booking)`
- unique: `UNIQUE (number)`

<a id="marketplacereliabilityevents"></a>
### marketplace.reliability_events

API access: INSERT, SELECT

| Column | Type | Null | Default |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| professional | uuid | no |  |
| booking | uuid | no |  |
| kind | text | no |  |
| note | text | yes |  |
| created_at | timestamp with time zone | no | now() |

Constraints:

- check: `CHECK ((kind = ANY (ARRAY['cancelled_after_accept'::text, 'late'::text, 'no_show'::text])))`
- check: `CHECK ((length(note) <= 300))`
- foreign key: `FOREIGN KEY (booking) REFERENCES marketplace.bookings(id)`
- foreign key: `FOREIGN KEY (professional) REFERENCES identity_v3.accounts(id)`
- primary key: `PRIMARY KEY (id)`
- unique: `UNIQUE (booking, professional, kind)`

Indexes: `btree (professional, created_at DESC)`

<a id="marketplacereviews"></a>
### marketplace.reviews

API access: INSERT, SELECT

| Column | Type | Null | Default |
|---|---|---|---|
| booking | uuid | no |  |
| customer | uuid | no |  |
| professional | uuid | no |  |
| rating | integer | no |  |
| comment | text | no | ''::text |
| created_at | timestamp with time zone | no | now() |
| tags | text[] | no | '{}'::text[] |
| edited_at | timestamp with time zone | yes |  |

Constraints:

- check: `CHECK ((length(comment) <= 600))`
- check: `CHECK (((rating >= 1) AND (rating <= 5)))`
- foreign key: `FOREIGN KEY (booking) REFERENCES marketplace.bookings(id)`
- foreign key: `FOREIGN KEY (customer) REFERENCES identity_v3.accounts(id)`
- foreign key: `FOREIGN KEY (professional) REFERENCES identity_v3.accounts(id)`
- primary key: `PRIMARY KEY (booking)`

Indexes: `btree (professional, created_at DESC)`

<a id="marketplacereworkclaims"></a>
### marketplace.rework_claims

API access: INSERT, SELECT

| Column | Type | Null | Default |
|---|---|---|---|
| booking | uuid | no |  |
| customer | uuid | no |  |
| professional | uuid | no |  |
| note | text | no |  |
| status | text | no | 'Open'::text |
| response | text | yes |  |
| created_at | timestamp with time zone | no | now() |
| updated_at | timestamp with time zone | no | now() |

Constraints:

- check: `CHECK (((length(TRIM(BOTH FROM note)) >= 5) AND (length(TRIM(BOTH FROM note)) <= 500)))`
- check: `CHECK ((length(response) <= 500))`
- check: `CHECK ((status = ANY (ARRAY['Open'::text, 'Accepted'::text, 'Declined'::text, 'Done'::text])))`
- foreign key: `FOREIGN KEY (booking) REFERENCES marketplace.bookings(id)`
- foreign key: `FOREIGN KEY (customer) REFERENCES identity_v3.accounts(id)`
- foreign key: `FOREIGN KEY (professional) REFERENCES identity_v3.accounts(id)`
- primary key: `PRIMARY KEY (booking)`

<a id="marketplaceservices"></a>
### marketplace.services

API access: INSERT, SELECT

| Column | Type | Null | Default |
|---|---|---|---|
| slug | text | no |  |
| trade | text | no |  |
| name_en | text | no |  |
| name_hi | text | no |  |
| name_mr | text | no |  |
| price_kind | text | no |  |
| labour_paise | integer | no |  |
| min_labour_paise | integer | no |  |
| typical_minutes | integer | no |  |
| active | boolean | no | true |
| sort | integer | no | 100 |
| updated_by | uuid | yes |  |
| updated_at | timestamp with time zone | no | now() |

Constraints:

- check: `CHECK ((min_labour_paise <= labour_paise))`
- check: `CHECK (((labour_paise >= 0) AND (labour_paise <= 10000000)))`
- check: `CHECK (((min_labour_paise >= 0) AND (min_labour_paise <= 10000000)))`
- check: `CHECK (((length(name_en) >= 2) AND (length(name_en) <= 80)))`
- check: `CHECK (((length(name_hi) >= 2) AND (length(name_hi) <= 80)))`
- check: `CHECK (((length(name_mr) >= 2) AND (length(name_mr) <= 80)))`
- check: `CHECK ((price_kind = ANY (ARRAY['fixed'::text, 'from'::text])))`
- check: `CHECK (((slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'::text) AND (length(slug) <= 60)))`
- check: `CHECK (((typical_minutes >= 10) AND (typical_minutes <= 960)))`
- foreign key: `FOREIGN KEY (trade) REFERENCES identity_v3.service_categories(slug)`
- foreign key: `FOREIGN KEY (updated_by) REFERENCES identity_v3.accounts(id)`
- primary key: `PRIMARY KEY (slug)`

Indexes: `btree (trade, active, sort)`

<a id="marketplacesettings"></a>
### marketplace.settings

API access: SELECT

| Column | Type | Null | Default |
|---|---|---|---|
| key | text | no |  |
| value | integer | no |  |
| unit | text | no |  |
| min_value | integer | no |  |
| max_value | integer | no |  |
| updated_by | uuid | yes |  |
| updated_at | timestamp with time zone | no | now() |

Constraints:

- check: `CHECK (((min_value <= max_value) AND ((value >= min_value) AND (value <= max_value))))`
- check: `CHECK ((key ~ '^[a-z][a-z0-9_]{2,60}$'::text))`
- check: `CHECK ((unit = ANY (ARRAY['minutes'::text, 'hours'::text, 'days'::text, 'count'::text, 'paise'::text, 'percent'::text, 'km_per_hour'::text, 'metres'::text])))`
- check: `CHECK (((value >= 0) AND (value <= 100000000)))`
- foreign key: `FOREIGN KEY (updated_by) REFERENCES identity_v3.accounts(id)`
- primary key: `PRIMARY KEY (key)`

<a id="marketplacesettingsaudit"></a>
### marketplace.settings_audit

API access: INSERT, SELECT

| Column | Type | Null | Default |
|---|---|---|---|
| id | bigint | no | nextval('marketplace.settings_audit_id_seq'::regclass) |
| key | text | no |  |
| old_value | integer | no |  |
| new_value | integer | no |  |
| changed_by | uuid | no |  |
| reason | text | no |  |
| changed_at | timestamp with time zone | no | now() |

Constraints:

- check: `CHECK (((length(reason) >= 5) AND (length(reason) <= 300)))`
- foreign key: `FOREIGN KEY (changed_by) REFERENCES identity_v3.accounts(id)`
- foreign key: `FOREIGN KEY (key) REFERENCES marketplace.settings(key)`
- primary key: `PRIMARY KEY (id)`

Indexes: `btree (key, changed_at DESC)`

<a id="marketplaceslotholds"></a>
### marketplace.slot_holds

API access: INSERT, SELECT

| Column | Type | Null | Default |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| customer | uuid | no |  |
| professional | uuid | no |  |
| trade | text | no |  |
| slot_start | timestamp with time zone | no |  |
| expires_at | timestamp with time zone | no |  |
| booking | uuid | yes |  |
| created_at | timestamp with time zone | no | now() |

Constraints:

- check: `CHECK ((expires_at > created_at))`
- foreign key: `FOREIGN KEY (booking) REFERENCES marketplace.bookings(id)`
- foreign key: `FOREIGN KEY (customer) REFERENCES identity_v3.accounts(id)`
- foreign key: `FOREIGN KEY (professional) REFERENCES identity_v3.accounts(id)`
- foreign key: `FOREIGN KEY (trade) REFERENCES identity_v3.service_categories(slug)`
- primary key: `PRIMARY KEY (id)`

Indexes: `btree (customer, created_at DESC)`; `btree (professional, slot_start, expires_at)`

<a id="marketplaceticketmessages"></a>
### marketplace.ticket_messages

API access: INSERT, SELECT

| Column | Type | Null | Default |
|---|---|---|---|
| id | bigint | no | nextval('marketplace.ticket_messages_id_seq'::regclass) |
| ticket | uuid | no |  |
| author | uuid | yes |  |
| author_role | text | no |  |
| body | text | no |  |
| created_at | timestamp with time zone | no | now() |

Constraints:

- check: `CHECK ((author_role = ANY (ARRAY['customer'::text, 'professional'::text, 'staff'::text, 'system'::text])))`
- check: `CHECK (((length(TRIM(BOTH FROM body)) >= 1) AND (length(TRIM(BOTH FROM body)) <= 2000)))`
- foreign key: `FOREIGN KEY (author) REFERENCES identity_v3.accounts(id)`
- foreign key: `FOREIGN KEY (ticket) REFERENCES marketplace.tickets(id)`
- primary key: `PRIMARY KEY (id)`

Indexes: `btree (ticket, id)`

<a id="marketplacetickets"></a>
### marketplace.tickets

API access: INSERT, SELECT

| Column | Type | Null | Default |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| ref | text | no |  |
| owner | uuid | no |  |
| owner_role | text | no |  |
| booking | uuid | yes |  |
| category | text | no |  |
| subject | text | no |  |
| source | text | no | 'person'::text |
| urgent | boolean | no | false |
| status | text | no | 'Open'::text |
| first_response_due | timestamp with time zone | no |  |
| resolution_due | timestamp with time zone | no |  |
| acknowledged_at | timestamp with time zone | yes |  |
| closed_at | timestamp with time zone | yes |  |
| close_reason | text | yes |  |
| handled_by | uuid | yes |  |
| owner_seen_at | timestamp with time zone | no | now() |
| created_at | timestamp with time zone | no | now() |
| updated_at | timestamp with time zone | no | now() |

Constraints:

- check: `CHECK ((category = ANY (ARRAY['booking'::text, 'payment'::text, 'cancellation'::text, 'rework'::text, 'quality'::text, 'safety'::text, 'account'::text, 'verification'::text, 'other'::text, 'payment_due'::text, 'customer_absent'::text])))`
- check: `CHECK ((resolution_due >= first_response_due))`
- check: `CHECK ((length(close_reason) <= 300))`
- check: `CHECK ((owner_role = ANY (ARRAY['customer'::text, 'professional'::text])))`
- check: `CHECK ((ref ~ '^HR-[A-Z2-9]{6}$'::text))`
- check: `CHECK ((source = ANY (ARRAY['person'::text, 'system'::text])))`
- check: `CHECK ((status = ANY (ARRAY['Open'::text, 'Acknowledged'::text, 'WaitingForCustomer'::text, 'Closed'::text])))`
- check: `CHECK (((length(TRIM(BOTH FROM subject)) >= 3) AND (length(TRIM(BOTH FROM subject)) <= 120)))`
- foreign key: `FOREIGN KEY (booking) REFERENCES marketplace.bookings(id)`
- foreign key: `FOREIGN KEY (handled_by) REFERENCES identity_v3.accounts(id)`
- foreign key: `FOREIGN KEY (owner) REFERENCES identity_v3.accounts(id)`
- primary key: `PRIMARY KEY (id)`
- unique: `UNIQUE (ref)`

Indexes: `btree (owner, created_at DESC)`; `btree (status, urgent DESC, first_response_due)`; `unique btree (booking, category) WHERE (source = 'system'::text)`

<a id="marketplacetimeoff"></a>
### marketplace.time_off

API access: DELETE, INSERT, SELECT

| Column | Type | Null | Default |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| owner | uuid | no |  |
| starts_at | timestamp with time zone | no |  |
| ends_at | timestamp with time zone | no |  |
| note | text | no | ''::text |
| created_at | timestamp with time zone | no | now() |

Constraints:

- check: `CHECK (((ends_at > starts_at) AND ((ends_at - starts_at) <= '60 days'::interval)))`
- check: `CHECK ((length(note) <= 120))`
- foreign key: `FOREIGN KEY (owner) REFERENCES identity_v3.accounts(id)`
- primary key: `PRIMARY KEY (id)`

Indexes: `btree (owner, ends_at)`

<a id="marketplacetradefees"></a>
### marketplace.trade_fees

API access: SELECT

| Column | Type | Null | Default |
|---|---|---|---|
| trade | text | no |  |
| visit_min_paise | integer | no |  |
| visit_max_paise | integer | no |  |
| updated_by | uuid | yes |  |
| updated_at | timestamp with time zone | no | now() |
| physical_check | boolean | no | false |

Constraints:

- check: `CHECK ((visit_min_paise <= visit_max_paise))`
- check: `CHECK (((visit_max_paise >= 0) AND (visit_max_paise <= 500000)))`
- check: `CHECK (((visit_min_paise >= 0) AND (visit_min_paise <= 500000)))`
- foreign key: `FOREIGN KEY (trade) REFERENCES identity_v3.service_categories(slug)`
- foreign key: `FOREIGN KEY (updated_by) REFERENCES identity_v3.accounts(id)`
- primary key: `PRIMARY KEY (trade)`

<a id="marketplacetrustsnapshots"></a>
### marketplace.trust_snapshots

API access: INSERT, SELECT

| Column | Type | Null | Default |
|---|---|---|---|
| id | bigint | no |  |
| professional | uuid | no |  |
| version | text | no |  |
| score | numeric | no |  |
| factors | jsonb | no |  |
| facts | jsonb | no |  |
| fingerprint | text | no |  |
| cause | text | no |  |
| created_at | timestamp with time zone | no | now() |

Constraints:

- check: `CHECK ((cause = ANY (ARRAY['initial'::text, 'booking_closed'::text, 'review'::text, 'dispute'::text, 'skills'::text, 'identity'::text, 'reliability'::text, 'method'::text])))`
- check: `CHECK ((jsonb_typeof(factors) = 'array'::text))`
- check: `CHECK (((score >= (0)::numeric) AND (score <= (100)::numeric)))`
- check: `CHECK ((version ~ '^[a-z0-9-]{1,20}$'::text))`
- foreign key: `FOREIGN KEY (professional) REFERENCES identity_v3.accounts(id)`
- primary key: `PRIMARY KEY (id)`

Indexes: `btree (professional, created_at DESC, id DESC)`

<a id="marketplaceweeklyhours"></a>
### marketplace.weekly_hours

API access: DELETE, INSERT, SELECT

| Column | Type | Null | Default |
|---|---|---|---|
| owner | uuid | no |  |
| day | smallint | no |  |
| start_min | smallint | no |  |
| end_min | smallint | no |  |

Constraints:

- check: `CHECK ((start_min < end_min))`
- check: `CHECK (((day >= 0) AND (day <= 6)))`
- check: `CHECK (((end_min >= 1) AND (end_min <= 1440)))`
- check: `CHECK (((start_min >= 0) AND (start_min <= 1439)))`
- foreign key: `FOREIGN KEY (owner) REFERENCES identity_v3.accounts(id)`
- primary key: `PRIMARY KEY (owner, day, start_min)`

<a id="marketplaceworkerlocations"></a>
### marketplace.worker_locations

API access: DELETE, INSERT, SELECT

| Column | Type | Null | Default |
|---|---|---|---|
| id | bigint | no |  |
| booking | uuid | no |  |
| professional | uuid | no |  |
| lat | double precision | no |  |
| lng | double precision | no |  |
| accuracy_m | real | yes |  |
| source | text | no |  |
| recorded_at | timestamp with time zone | no | now() |

Constraints:

- check: `CHECK (((accuracy_m IS NULL) OR ((accuracy_m >= (0)::double precision) AND (accuracy_m <= (100000)::double precision))))`
- check: `CHECK (((lat >= ('-90'::integer)::double precision) AND (lat <= (90)::double precision)))`
- check: `CHECK (((lng >= ('-180'::integer)::double precision) AND (lng <= (180)::double precision)))`
- check: `CHECK ((source = ANY (ARRAY['device'::text, 'simulated'::text])))`
- foreign key: `FOREIGN KEY (booking) REFERENCES marketplace.bookings(id)`
- foreign key: `FOREIGN KEY (professional) REFERENCES identity_v3.accounts(id)`
- primary key: `PRIMARY KEY (id)`

Indexes: `btree (recorded_at)`; `btree (booking, recorded_at DESC)`; `btree (professional, recorded_at)`

## Entity relationships (foreign keys)

```mermaid
erDiagram
  identity_v3_accounts ||--o{ identity_v3_account_actions : "actions_account"
  identity_v3_accounts ||--o{ identity_v3_auth_audit : "audit_account_id"
  identity_v3_accounts ||--o{ identity_v3_challenges : "account_id"
  identity_v3_accounts ||--o{ identity_v3_consent_logs : "logs_account_id"
  identity_v3_accounts ||--o{ identity_v3_sessions : "account_id"
  marketplace_localities ||--o{ marketplace_addresses : "locality"
  identity_v3_accounts ||--o{ marketplace_addresses : "owner"
  marketplace_bookings ||--o{ marketplace_bill_items : "items_booking"
  identity_v3_accounts ||--o{ marketplace_booking_events : "events_actor"
  marketplace_bookings ||--o{ marketplace_booking_events : "events_booking"
  identity_v3_accounts ||--o{ marketplace_booking_messages : "messages_author"
  marketplace_bookings ||--o{ marketplace_booking_messages : "messages_booking"
  identity_v3_accounts ||--o{ marketplace_bookings : "customer"
  marketplace_localities ||--o{ marketplace_bookings : "locality"
  marketplace_problem_requests ||--o{ marketplace_bookings : "problem_request"
  marketplace_services ||--o{ marketplace_bookings : "service"
  identity_v3_service_categories ||--o{ marketplace_bookings : "trade"
  identity_v3_accounts ||--o{ marketplace_catalogue_audit : "audit_changed_by"
  marketplace_bookings ||--o{ marketplace_chat_access_log : "access_log_booking"
  identity_v3_accounts ||--o{ marketplace_chat_access_log : "access_log_staff"
  identity_v3_accounts ||--o{ marketplace_chat_reads : "reads_account"
  marketplace_bookings ||--o{ marketplace_chat_reads : "reads_booking"
  marketplace_bookings ||--o{ marketplace_complaints : "booking"
  identity_v3_accounts ||--o{ marketplace_complaints : "reporter"
  marketplace_bookings ||--o{ marketplace_customer_ratings : "ratings_booking"
  identity_v3_accounts ||--o{ marketplace_customer_ratings : "ratings_customer"
  marketplace_bookings ||--o{ marketplace_dispute_outcomes : "outcomes_booking"
  identity_v3_accounts ||--o{ marketplace_dispute_outcomes : "outcomes_decided_by"
  marketplace_bookings ||--o{ marketplace_earnings_ledger : "ledger_booking"
  marketplace_payouts ||--o{ marketplace_earnings_ledger : "ledger_payout"
  identity_v3_accounts ||--o{ marketplace_earnings_ledger : "ledger_professional"
  identity_v3_accounts ||--o{ marketplace_fraud_actions : "actions_actor"
  marketplace_fraud_signals ||--o{ marketplace_fraud_actions : "actions_signal"
  identity_v3_accounts ||--o{ marketplace_fraud_signals : "signals_subject"
  identity_v3_accounts ||--o{ marketplace_notification_reads : "reads_account"
  marketplace_bookings ||--o{ marketplace_offers : "booking"
  identity_v3_accounts ||--o{ marketplace_offers : "professional"
  marketplace_bookings ||--o{ marketplace_payments : "booking"
  identity_v3_accounts ||--o{ marketplace_payments : "customer"
  identity_v3_accounts ||--o{ marketplace_payouts : "created_by"
  marketplace_localities ||--o{ marketplace_pro_profiles : "profiles_locality"
  identity_v3_accounts ||--o{ marketplace_pro_profiles : "profiles_owner"
  identity_v3_accounts ||--o{ marketplace_problem_requests : "requests_account"
  identity_v3_service_categories ||--o{ marketplace_problem_requests : "requests_confirmed_trade"
  marketplace_bookings ||--o{ marketplace_receipts : "booking"
  marketplace_bookings ||--o{ marketplace_reliability_events : "events_booking"
  identity_v3_accounts ||--o{ marketplace_reliability_events : "events_professional"
  marketplace_bookings ||--o{ marketplace_reviews : "booking"
  identity_v3_accounts ||--o{ marketplace_reviews : "customer"
  marketplace_bookings ||--o{ marketplace_rework_claims : "claims_booking"
  identity_v3_accounts ||--o{ marketplace_rework_claims : "claims_customer"
  identity_v3_service_categories ||--o{ marketplace_services : "trade"
  identity_v3_accounts ||--o{ marketplace_services : "updated_by"
  identity_v3_accounts ||--o{ marketplace_settings : "updated_by"
  identity_v3_accounts ||--o{ marketplace_settings_audit : "audit_changed_by"
  marketplace_settings ||--o{ marketplace_settings_audit : "audit_key"
  marketplace_bookings ||--o{ marketplace_slot_holds : "holds_booking"
  identity_v3_accounts ||--o{ marketplace_slot_holds : "holds_customer"
  identity_v3_service_categories ||--o{ marketplace_slot_holds : "holds_trade"
  identity_v3_accounts ||--o{ marketplace_ticket_messages : "messages_author"
  marketplace_tickets ||--o{ marketplace_ticket_messages : "messages_ticket"
  marketplace_bookings ||--o{ marketplace_tickets : "booking"
  identity_v3_accounts ||--o{ marketplace_tickets : "handled_by"
  identity_v3_accounts ||--o{ marketplace_time_off : "off_owner"
  identity_v3_service_categories ||--o{ marketplace_trade_fees : "fees_trade"
  identity_v3_accounts ||--o{ marketplace_trade_fees : "fees_updated_by"
  identity_v3_accounts ||--o{ marketplace_trust_snapshots : "snapshots_professional"
  identity_v3_accounts ||--o{ marketplace_weekly_hours : "hours_owner"
  marketplace_bookings ||--o{ marketplace_worker_locations : "locations_booking"
  identity_v3_accounts ||--o{ marketplace_worker_locations : "locations_professional"
  onboarding_evidence ||--o{ onboarding_analysis_jobs : "jobs_evidence"
  identity_v3_accounts ||--o{ onboarding_cases : "owner"
  onboarding_submissions ||--o{ onboarding_claims : "owner_revision"
  onboarding_skills ||--o{ onboarding_claims : "skill"
  onboarding_cases ||--o{ onboarding_evidence : "owner"
  onboarding_skills ||--o{ onboarding_evidence : "skill"
  identity_v3_service_categories ||--o{ onboarding_skills : "trade"
  onboarding_cases ||--o{ onboarding_submissions : "owner"
  onboarding_evidence ||--o{ onboarding_submitted_evidence : "evidence_owner_evidence"
  onboarding_submissions ||--o{ onboarding_submitted_evidence : "evidence_owner_revision"
  onboarding_evidence ||--o{ verification_document_signatures : "signatures_evidence"
  identity_v3_accounts ||--o{ verification_document_signatures : "signatures_owner"
  identity_v3_accounts ||--o{ verification_events : "actor"
  onboarding_submissions ||--o{ verification_events : "owner_revision"
  onboarding_evidence ||--o{ verification_findings : "evidence"
  verification_events ||--o{ verification_revoked_skills : "skills_event"
  onboarding_claims ||--o{ verification_revoked_skills : "skills_owner_revision_skill"
  identity_v3_accounts ||--o{ verification_site_visits : "visits_owner"
  onboarding_submissions ||--o{ verification_site_visits : "visits_owner_revision"
  onboarding_evidence ||--o{ verification_video_reviews : "reviews_evidence"
  verification_findings ||--o{ verification_video_reviews : "reviews_finding"
  identity_v3_accounts ||--o{ verification_video_reviews : "reviews_reviewer"
  onboarding_evidence ||--o{ verification_video_signatures : "signatures_evidence"
  identity_v3_accounts ||--o{ verification_video_signatures : "signatures_owner"
```
