#!/usr/bin/env bash
# Applies every migration to a fresh throwaway database and runs every SQL test.
# Connection comes from the usual PG* variables. Local servers only.
set -euo pipefail

export PGHOST="${PGHOST:-127.0.0.1}" PGUSER="${PGUSER:-postgres}"
export PGOPTIONS='-c client_min_messages=warning'
case "$PGHOST" in
  127.0.0.1|localhost) ;;
  *) echo "Refusing to run: PGHOST must be a local throwaway server, not '$PGHOST'." >&2; exit 2 ;;
esac
# libpq lets these override PGHOST, so clear them.
unset PGHOSTADDR PGSERVICE PGDATABASE

cd "$(dirname "$0")/../supabase"
db=educore_sqltest
sql() { psql -X -q -v ON_ERROR_STOP=1 "$@"; }

sql -d postgres -c "drop database if exists $db" -c "create database $db"
sql -d "$db" -f test-support/supabase-shim.sql >/dev/null

passed=0; failed=0
run_test() {
  local out
  if out=$(sql -d "$db" -f "$1" 2>&1); then
    passed=$((passed + 1))
  else
    failed=$((failed + 1))
    echo "FAIL $1"; grep -m5 -E 'ERROR|DETAIL' <<<"$out" || tail -5 <<<"$out"
  fi
}

# Test 0004 covers the grading-configuration workflow as it was before migration
# 0016. That feature is retired (0044), so it runs at schema version 0015 and
# says nothing about the current schema.
legacy=tests/0004_grading_and_results_rls_test.sql
legacy_done=0
stage3a_legacy_tests_done=0
stage6_legacy_tests_done=0
for migration in migrations/*.sql; do
  # These tests deliberately exercise the pre-containment legacy RPC and table paths.
  # Run them after the existing governance/freeze migrations but immediately before 3A.
  if [[ $stage3a_legacy_tests_done == 0 && $(basename "$migration") == 20270102170000_stage3a_legacy_write_containment.sql ]]; then
    run_test tests/0027_security_definer_rpc_behaviour_test.sql
    run_test tests/0037_tenant_isolation_and_access_change_test.sql
    stage3a_legacy_tests_done=1
  fi
  # Stage 3A and Stage 4 runtime tests must run before Stage 6 revokes the legacy RPCs.
  if [[ $stage6_legacy_tests_done == 0 && $(basename "$migration") == 20270102190000_stage6_legacy_rpc_revocation.sql ]]; then
    run_test tests/0006_grade_submission_review_integrity_test.sql
    run_test tests/0039_stage3a_legacy_write_containment_test.sql
    run_test tests/0040_stage4_legacy_batch_disposition_test.sql
    stage6_legacy_tests_done=1
  fi
  if [[ $legacy_done == 0 && $(basename "$migration") > 0016 ]]; then
    run_test "$legacy"; legacy_done=1
  fi
  sql -d "$db" -f "$migration" >/dev/null
done
[[ $legacy_done == 1 ]] || { echo "Checkpoint for test 0004 was never reached." >&2; exit 1; }
[[ $stage3a_legacy_tests_done == 1 ]] || { echo "Checkpoint for pre-Stage-3A legacy tests was never reached." >&2; exit 1; }
[[ $stage6_legacy_tests_done == 1 ]] || { echo "Checkpoint for pre-Stage-6 containment tests was never reached." >&2; exit 1; }

for t in tests/*.sql; do
  [[ $t == "$legacy" || $t == "tests/0027_security_definer_rpc_behaviour_test.sql" || $t == "tests/0037_tenant_isolation_and_access_change_test.sql" || $t == "tests/0006_grade_submission_review_integrity_test.sql" || $t == "tests/0039_stage3a_legacy_write_containment_test.sql" || $t == "tests/0040_stage4_legacy_batch_disposition_test.sql" ]] || run_test "$t"
done

echo "SQL tests: $passed passed, $failed failed"
[[ $failed == 0 ]]
