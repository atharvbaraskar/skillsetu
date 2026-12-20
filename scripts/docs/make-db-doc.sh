#!/usr/bin/env bash
# Regenerates docs/DATABASE_DOCUMENTATION.md from a disposable, fully migrated PostGIS database.
# Needs Docker and a built API (npm run build --workspace @skillsetu/api). No data is kept.
set -eu
POSTGRES_PASSWORD="$(node -e "console.log(require('crypto').randomBytes(32).toString('hex'))")"
RUNTIME_DB_PASSWORD="$(node -e "console.log(require('crypto').randomBytes(32).toString('hex'))")"
export POSTGRES_PASSWORD RUNTIME_DB_PASSWORD
docker rm -f skillsetu-docdb >/dev/null 2>&1 || true
MSYS_NO_PATHCONV=1 docker run -d --name skillsetu-docdb --tmpfs /var/lib/postgresql/data -e POSTGRES_PASSWORD \
  -e POSTGRES_DB=skillsetu_v2 -e POSTGRES_USER=skillsetu_v2 -p 127.0.0.1:55435:5432 postgis/postgis:16-3.5 >/dev/null
trap 'docker rm -f skillsetu-docdb >/dev/null 2>&1 || true' EXIT
for _ in $(seq 1 60); do docker exec skillsetu-docdb pg_isready -q -h 127.0.0.1 -U skillsetu_v2 2>/dev/null && break; sleep 1; done
sleep 3
export PGHOST=127.0.0.1 PGPORT=55435 PGUSER=skillsetu_v2 PGPASSWORD="$POSTGRES_PASSWORD" PGDATABASE=skillsetu_v2
node services/api/dist/migrate.mjs up
node scripts/docs/db-doc.mjs
