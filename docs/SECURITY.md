# SkillSetu security controls

What the code enforces today, how it is checked, and what a deployment (Phase J) must keep. Each line names the file or test that proves it.

## Sessions and requests
- HTTP-only session cookies; customers and professionals use `skillsetu_session` (8 h), staff use `skillsetu_staff` (1 h) with a TOTP code and replay protection (`services/api/src/identity.ts`).
- Every request to `/api/v1/auth` must come from the exact web or staff origin, for GET too. Every state change also needs `X-SkillSetu-Request: 1` and JSON (uploads: octet-stream).
- Request bodies are validated with zod; SQL is always parameterised.

## Roles
- One permission matrix for the four staff roles: `services/api/src/permissions.ts` (blueprint §7.11). The console builds its menu from `GET /staff/permissions`; it only hides what the API already refuses.
- `services/api/test/permissions.integration.ts`: every staff route × every role, plus the evidence routes staff reviewers use (312 checks). The route list is read from the routers, so a new staff route without a row fails the test.
- `services/api/test/member-isolation.integration.ts`: every customer and professional route for signed-out, customer, professional and staff callers, and on another person's real booking (259 checks).

## Rate limits
- Authenticated API: per account and IP (120 a minute), an IP ceiling (1,200 a minute), and per IP when signed out (120 a minute). Sign-up, codes, verification and sign-in have their own limits per e-mail and IP.
- Health, readiness, webhooks and unknown paths: an in-memory 300 a minute per IP (`services/api/src/app.ts`). The Razorpay webhook also has 600 a minute per address in the database.
- The counters table is UNLOGGED (migration 023): losing it in a crash only restarts a one-minute window.
- Behind the reverse proxy, `TRUST_PROXY` (production: `uniquelocal`, the private Compose network) makes every limit count the visitor's address from X-Forwarded-For. Without it, a forged header is ignored (`services/api/test/public-deploy.integration.ts`).

## Headers
- API: Helmet defaults (JSON only, no HTML).
- Web (`apps/web/security-headers.ts`, set in `next.config.ts`):
  - CSP: `default-src 'self'`;
  - scripts from this site and `https://checkout.razorpay.com` only;
  - images from this site, data/blob URLs and `https://tile.openstreetmap.org`;
  - connections to this site, the API origin and Razorpay;
  - frames for Razorpay only;
  - `object-src 'none'`, `frame-ancestors 'none'`, `base-uri` and `form-action 'self'`.

  Also: `nosniff`, `Referrer-Policy`, `X-Frame-Options: DENY`, a Permissions-Policy (microphone and location for this site only), COOP `same-origin-allow-popups` (Razorpay popups) and HSTS.
- **Decision:** the pages are statically generated, so scripts allow `'unsafe-inline'` (Next's inline bootstrap) instead of a per-request nonce. A nonce would make every page, the home page included, render per request. `'unsafe-eval'` is only allowed in development. React escapes output; the only raw HTML is JSON-LD with `<` escaped.
- Staff console (`apps/admin/vite.config.ts`): `script-src 'self'` with no inline scripts, `frame-ancestors 'none'`, no referrer, `noindex`.
- On the public server, Caddy sends the console's headers (`deploy/Caddyfile`).
- Checked by `tests/e2e/sweep.spec.ts`: 116 public, 14 signed-in and 12 staff pages. Each has the headers and no CSP violation while loading.

## Uploads (professional evidence)
- Up to 5 MB, or 24 MB for video. No compressed transfer encodings.
- The declared type must match the file's first bytes (PNG, JPEG, PDF, MP4), and the kind must fit the type.
- Per-case quota of 100 files and 256 MB, and at most 3 uploads processed at once across the server.
- ClamAV scan (`CLAMAV_HOST`/`CLAMAV_PORT`), then AES-256-GCM encryption with the evidence id as associated data, then private MinIO storage. Files are read back only through short-lived signed links.
- Checked by `scripts/upload-check.ts` on the local stack: EICAR is reported infected, a mislabelled file is refused, direct storage access gets 403, and the API decrypts to the original bytes. AI-01 and AI-02 findings follow submission. `tests/e2e/worker-lifecycle.spec.ts` runs the same path inside a full worker journey.

## Logs
- Request logs hold an id, method, status and duration only: no path, query, body, IP or user.
- Unexpected errors are logged by class and database code only, never the message or stack, and the client gets `unavailable`.
- Invalid configuration prints variable names, never values. Razorpay errors log the status and a path with ids replaced.

## Payments
- Razorpay test keys only (a live key stops the API).
- The server creates the order, checks the signature and fetches the payment. The webhook checks its own HMAC on the raw body and deduplicates by event id. The browser never decides a payment succeeded. Details: `docs/pull-requests/PHASE_G1.md`.

## Dependencies and secrets
- `npm audit --audit-level=high`: 0 vulnerabilities (19 December 2026).
- `pip-audit -r services/ai/requirements-lock.txt`: Pillow 12.0.0 had 79 advisories and was upgraded to 13.0.0. The AI tests still pass 58/58, and the AI-01 tuning-set metrics are unchanged.
- gitleaks over the full history: no leaks (166 commits).
- CI runs npm audit, pip-audit, gitleaks and a dependency review on pull requests (fails on high).
- `.env` is git-ignored; secrets are read at runtime and never printed.

## Public server (Phase J)
- `PHONE_VERIFICATION=off` is the only way the API runs on non-local addresses. It then requires SMTP e-mail, HTTPS origins and `SECURE_COOKIES=on`, and refuses the development mailbox and demo tools. Sign-up and password reset verify the e-mail; the phone is kept and shown as not verified.
- Only Caddy is published (80, 443). The database, storage, scanner, AI, API, web and console listen on the private Compose network only. The CI job `deploy-check` asserts this.
- Secrets are generated on the server by `deploy/init-server.sh` (file mode 600, never printed). There are no demo accounts with known passwords on the server.
- Daily `pg_dump` backups are kept 14 days on Oracle's encrypted boot volume; off-server copies are the team's job (docs/DEPLOYMENT_GUIDE.md).
