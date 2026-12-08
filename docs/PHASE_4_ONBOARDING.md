# Professional onboarding

Sign in with a verified professional account at the public web app, then open Professional application. The wizard saves drafts in PostgreSQL and shows the last saved version after a reload. The account supplies the professional's name and verified contacts. Enter a city, service area, radius, experience, languages, skills and weekly availability in Pune time.

Use a synthetic photo and a redacted voter ID or driving licence for demonstrations. Remove all document numbers and private contact details before upload. Aadhaar is excluded. The application has no identity-number field. Redaction is the uploader's responsibility. Upload a safe practice video for each claimed skill. Certificates are optional and belong to individual skills. A submission records the consent version, profile, claims and evidence IDs together. A request for additional information reopens the draft and preserves earlier submissions.

## Private evidence

The API accepts JPEG/PNG photos, JPEG/PNG/PDF documents and MP4 demonstrations. Limits are 5 MiB per image or document and 24 MiB per video. It checks file signatures, file size, ownership and claim association. ClamAV must return a clean verdict before the API encrypts or serves a file. An unavailable scanner or storage service produces a retryable error. The development stack starts a private scanner and a one-shot bucket provisioning service. A first start can take several minutes to pull the scanner and load its signatures.

The API authenticates to a dedicated MinIO bucket using an account with object read and write permissions. The provisioning container alone uses the MinIO administrative credentials. Objects have opaque names and AES-256-GCM ciphertext bound to the evidence ID. The API issues account-bound download grants valid for 60 seconds, checks the session and role again on download, and serves a private attachment. Professionals may retrieve their own evidence. Verifiers and super admins may retrieve submitted evidence. Support and finance have no evidence access.

An upload ID can retry a failed scan or write for the same content and owner. Durable metadata tracks reservations even if storage fails. Files become visible only after the successful write. Incomplete reservations count toward the account quota. Retention and staff-assisted cleanup must be approved before real onboarding. Preserve EVIDENCE_KEY with encrypted backups; losing it makes encrypted objects unreadable. Keep EVIDENCE_STORE_PASSWORD, EVIDENCE_KEY and the existing auth keys outside source control.

## Review boundary

Successful submission creates a Submitted case and durable Pending analysis jobs. Each individual skill begins as Claimed. The professional interface cannot approve a case or mark a skill confirmed. Human decisions and the staff queue belong to Phase 5. Document and video analysis workers and research evaluation follow separately. A queued job is not a measured AI result.

## Repeat the checks

~~~powershell
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/init-identity.ps1
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/test-identity.ps1
docker compose -p skillsetu_v2 up -d --build --wait --wait-timeout 360
node tests/onboarding/flow.mjs
~~~

The integration suites use a disposable PostGIS server and injected storage/scanner doubles for controlled failure cases. The live flow uses Chromium, the actual v2 API, ClamAV and MinIO. It creates a synthetic professional account with a private local mailbox, uploads generated evidence, checks the returned document bytes and persists a Submitted case. Run it only on a local or CI demo stack. Human review is intentionally a separate action.

Migration 002 adds the onboarding schema without changing existing accounts. After a v2 backup and an approved maintenance window, running the migration CLI with down-onboarding archives the schema while leaving identity available. Running up restores it. Rollback preserves submitted snapshots and evidence objects.
