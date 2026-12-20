#!/usr/bin/env bash
# API integration tests on a disposable PostGIS container: its data lives in memory and is
# removed afterwards. Needs Docker and a built API (npm run build --workspace @skillsetu/api).
#   bash scripts/integration.sh                          # every services/api/test/*.integration.ts
#   INT_TESTS=payments.integration.ts bash scripts/integration.sh
# Output goes to the terminal, or to $OUT if set.
set -u
POSTGRES_PASSWORD="$(node -e "console.log(require('crypto').randomBytes(32).toString('hex'))")"
RUNTIME_DB_PASSWORD="$(node -e "console.log(require('crypto').randomBytes(32).toString('hex'))")"
export POSTGRES_PASSWORD RUNTIME_DB_PASSWORD
# INT_PORT: host port for the disposable database. Windows sometimes reserves blocks of ports
# (netsh int ipv4 show excludedportrange protocol=tcp); pick another one then, e.g. INT_PORT=56433.
INT_PORT="${INT_PORT:-55433}"
docker rm -f phase3-postgis >/dev/null 2>&1 || true
MSYS_NO_PATHCONV=1 docker run -d --name phase3-postgis --tmpfs /var/lib/postgresql/data -e POSTGRES_PASSWORD -e POSTGRES_DB=skillsetu_phase3_test \
  -p 127.0.0.1:${INT_PORT}:5432 postgis/postgis:16-3.5 >/dev/null
for _ in $(seq 1 60); do docker exec phase3-postgis pg_isready -q -h 127.0.0.1 -U postgres -d skillsetu_phase3_test 2>/dev/null && break; sleep 1; done
sleep 2
if [ -n "${INT_TESTS:-}" ]; then files="services/api/test/${INT_TESTS}"; else files="services/api/test/*.integration.ts"; fi
# shellcheck disable=SC2086
PGUSER=postgres PGPASSWORD="$POSTGRES_PASSWORD" PGDATABASE=skillsetu_phase3_test PGHOST=127.0.0.1 PGPORT=$INT_PORT \
  node node_modules/tsx/dist/cli.mjs --test --test-concurrency=1 $files > "${OUT:-/dev/stdout}" 2>&1
code=$?
docker rm -f phase3-postgis >/dev/null 2>&1 || true
exit $code
