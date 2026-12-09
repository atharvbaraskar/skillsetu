#!/usr/bin/env sh
# Runs the full-stack browser specs one file at a time against the running local stack
# (web :3000, API :4100, staff console :5174). Running them file by file keeps one
# machine under the API's per-IP limits (120 requests a minute, 32 sign-ins per 15 minutes).
cd "$(dirname "$0")/.." || exit 1
status=0
for spec in tests/e2e/*.spec.ts; do
  echo "== $spec"
  out=$(npx playwright test -c playwright.stack.config.ts "$spec" --reporter=line 2>&1)
  rc=$?
  printf '%s\n' "$out" | grep -E "^\s+[0-9]+ (passed|failed|flaky|skipped)|^\s+tests"
  [ $rc -ne 0 ] && status=1
done
exit $status
