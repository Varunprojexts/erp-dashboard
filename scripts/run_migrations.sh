#!/usr/bin/env bash
# Runs the shim schemas + every real migration, in order, against a local
# database, stopping on the first error. Used only for local/CI validation;
# it is never run against a real Supabase project (which already has
# auth/storage schemas of its own).
set -euo pipefail
DB="${1:-erp_dev}"
DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"

run() {
  echo "=== $1 ==="
  su postgres -c "psql -v ON_ERROR_STOP=1 -d $DB -f '$1'"
}

run "$DIR/scripts/local_shim_auth.sql"
run "$DIR/scripts/local_shim_storage.sql"
for f in "$DIR"/supabase/migrations/*.sql; do
  run "$f"
done
echo "=== all migrations applied cleanly ==="
