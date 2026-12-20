# Phase J: hosting research and Oracle Always Free deployment preparation (nothing deployed)

**Branch** `pr/phase-j-deploy` → **base** `pr/phase-i2-hardening-web`. About 760 changed lines.

## What
- **docs/HOSTING_OPTIONS.md**: six options with sourced prices. The team chose **Oracle Cloud Always Free** (ARM), free **sslip.io** addresses, and **e-mail-verified sign-up**.
- **Public pilot mode** (`PHONE_VERIFICATION=off`):
  - sign-up and password reset verify the e-mail only; the phone is kept, never sent a code, and shown as not verified (sign-up page and profile, en/hi/mr);
  - `GET /policy` tells the web app which steps to show;
  - the API refuses this mode without SMTP, HTTPS origins and `SECURE_COOKIES=on`, and with the development mailbox or demo tools on;
  - local development is unchanged (phone codes in the local mailbox, loopback only).
- **Proxy-aware rate limits**: `TRUST_PROXY`, and every limit uses `req.ip`.
- **Secure cookies** by setting (they were hard-coded off).
- **deploy/**:
  - `compose.prod.yaml`: only Caddy published; restart policies; daily backup service;
  - `Caddyfile`: site and staff addresses, API under /api on each, console headers, no access log;
  - `db/Dockerfile`: PostGIS on the official postgres image for ARM and x86;
  - `backup.sh` and `init-server.sh` (secrets generated on the server, never printed).
  - The web and console images take the API address as a build argument.
  - ClamAV moves to the official multi-architecture Debian image.
- **docs/DEPLOYMENT.md**: account, machine, network (including Oracle's Ubuntu firewall), start, first staff account, checks, backups and restore, updates.
- **CI**:
  - `deploy-check`: Compose and Caddy validate, only Caddy is published, the PostGIS image builds for ARM and x86, every migration applies to it twice;
  - all 18 integration suites now run in CI through `scripts/integration.sh` (only 2 did before).
- **Fix**: reviews are stamped with the application clock that decides publication. A date-dependent failure in `policies.integration.ts` exposed it; it failed with and without this phase's changes before the fix.

## Checks run
- `npm run typecheck` (web, API, tests), `npm run lint`, `npm test` (11/11 + 19/19) pass.
- `bash scripts/integration.sh` → 18/18, including the new `public-deploy.integration.ts`:
  - with phone verification off: no phone code is sent, sign-in works with a verified e-mail, reset works by e-mail, cookies are `Secure`;
  - with it required: sign-in is refused until the phone is verified;
  - a trusted proxy's X-Forwarded-For gives each visitor their own limit, and a forged header without one does not.
- `docker compose -f compose.yaml -f deploy/compose.prod.yaml config --quiet` passes, and only Caddy publishes ports. `caddy validate` reports a valid configuration.
- **Not run here:** `deploy-check` itself (it runs in CI when this PR is opened; this laptop cannot build ARM images); a real deployment; a browser run of the public sign-up mode.

🤖 Generated with [Claude Code](https://claude.com/claude-code)
