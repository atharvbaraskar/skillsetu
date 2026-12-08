# Phase 3 local identity

Use the public site at http://127.0.0.1:3000/en/account or the Hindi and Marathi equivalents. Staff sign in on http://127.0.0.1:5174. The server checks the exact browser origin, a custom mutation header and JSON content type. Use 127.0.0.1 consistently for the site and API. The local profile uses HTTP-only, SameSite=Strict cookies on loopback. Production delivery, HTTPS origins and Secure cookies must be configured and tested together before deployment. The local mailbox adapter refuses production mode.

After registration verify email and phone separately. Contact verification requires the registration password and a six-digit code. Codes expire after ten minutes, allow five attempts and have a one-minute resend delay. Password recovery requires a verified account and revokes every active session. Browser sessions last eight hours for customers and professionals, one hour for staff. Staff authentication also requires a fresh authenticator code. Throttle counters are shared across API instances.

Local OTP messages are delivered to owner-only JSON files under /tmp/skillsetu-otp in the API container's tmpfs and expire after ten minutes. These are synthetic deliveries. A developer with authorized local Docker access can read an individual message privately. Keep codes out of screenshots, terminal transcripts and issue reports. No SMS or email charges are incurred.

Provision a staff account by setting STAFF_EMAIL, STAFF_ROLE, STAFF_PASSWORD and STAFF_TOTP_SEED in a private PowerShell session using a secret manager. Enrol the same Base32 seed in the staff member's authenticator. The CLI rejects duplicate accounts and writes a provisioning audit entry. Do not pass secret values as command arguments. Run the following with the four environment variables already populated.

~~~powershell
docker compose -p skillsetu_v2 exec -T -e STAFF_EMAIL -e STAFF_ROLE -e STAFF_PASSWORD -e STAFF_TOTP_SEED api node services/api/dist/staff.mjs
~~~

Keep AUTH_KEY and RUNTIME_DB_PASSWORD in the ignored .env or a secret manager. The first protects challenge digests and staff authenticator secrets. Preserve it alongside database backups. The second belongs to the restricted API database role. scripts/init-identity.ps1 generates missing keys without printing values.

The API exposes process liveness at /api/v1/health and database readiness at /api/v1/ready. Every request receives a server-generated request ID. Logs contain method, status, duration and request ID. The first-party session design keeps revocation, staff separation and local availability under platform control. PostgreSQL transactions serialize challenge consumption and prevent staff TOTP replay. The implementation uses pg for parameter binding and transactions, hash-wasm for portable Argon2id (19 MiB, three iterations), and otpauth for interoperable TOTP. [OWASP password storage guidance](https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html)

The API contract is in infra/openapi.yaml. scripts/test-identity.ps1 runs the integration scenario using generated credentials and a new PostGIS server backed by temporary memory. Do not run the integration suite against an existing application database.
