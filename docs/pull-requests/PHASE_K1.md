# Phase K1: generated database documentation, test-checked API documentation, permission fix

**Branch** `pr/phase-k1-reference-docs` → **base** `pr/phase-j-deploy`. About 2,140 changed lines, of which 1,764 are the **generated** `docs/DATABASE_DOCUMENTATION.md`. Review the generator (`scripts/docs/db-doc.mjs`), not the output line by line.

## What
- **`docs/DATABASE_DOCUMENTATION.md`:** every table and view (65), column (512), constraint, index, trigger and API grant, plus an ER diagram of all 107 foreign keys.
  - It is produced by `bash scripts/docs/make-db-doc.sh`, which migrates a disposable PostGIS database and reads only the catalogue.
  - It states the personal-data rules: Argon2id hashes, hashed session tokens, HMAC digests, no identity numbers.
- **`docs/API_DOCUMENTATION.md`:** every route, grouped by area, with who may call it and why; conventions (origin, header, cookies, errors, limits); the internal AI service.
  - `services/api/test/api-doc.test.ts` builds the routers without a database and fails if any served route is not in the document. Added to `npm test`.
- **Fix:** the onboarding evidence routes (`/onboarding/evidence/:id/link` and `/content`) let staff in through a hard-coded `['verifier', 'super_admin']`. They now use `rolesWith('verification.review')`, like every other staff route. `permissions.integration.ts` now mounts onboarding and checks those routes for every role (312 checks).
- **Deploy:** Redis is off on the public server (`profiles: [unused]`); the code never used it.

## Checks run
- `npm run lint`, `npm run typecheck`, `npm test` (11/11 + 20/20) pass.
- `bash scripts/integration.sh`: 18/18 on the second run. The first run lost one suite to the laptop running out of memory; it passes alone.
- `docker compose -f compose.yaml -f deploy/compose.prod.yaml config --services` no longer lists Redis.

🤖 Generated with [Claude Code](https://claude.com/claude-code)
