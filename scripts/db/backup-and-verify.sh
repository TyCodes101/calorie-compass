#!/usr/bin/env bash
# Takes a logical backup of the MacroMesh database and proves it restores.
#
#   SOURCE_DATABASE_URL  unpooled connection string to back up (Neon: "Connect", untick "Connection pooling").
#                        Read-only use: this script never writes to the source.
#   VERIFY_DATABASE_URL  an EMPTY scratch database to restore into (local Postgres, or a throwaway Neon branch).
#                        Everything in it is dropped first. Never point this at production.
#   BACKUP_DIR           where the dump is written (default ./backups). Dumps hold user data: keep them out of git
#                        and off shared drives.
#
# Exit code is non-zero if the dump fails, the restore fails, or any table's row count differs.
set -euo pipefail

: "${SOURCE_DATABASE_URL:?set SOURCE_DATABASE_URL (unpooled)}"
: "${VERIFY_DATABASE_URL:?set VERIFY_DATABASE_URL (empty scratch database)}"
if [[ "$SOURCE_DATABASE_URL" == "$VERIFY_DATABASE_URL" ]]; then
  echo "Refusing: source and verify databases are the same." >&2; exit 2
fi
if [[ "$SOURCE_DATABASE_URL" == *"-pooler"* ]]; then
  echo "Refusing: use the unpooled connection string (Neon recommends pg_dump over a direct connection)." >&2; exit 2
fi

BACKUP_DIR="${BACKUP_DIR:-./backups}"
mkdir -p "$BACKUP_DIR"
chmod 700 "$BACKUP_DIR"
stamp="$(date -u +%Y%m%dT%H%M%SZ)"
dump="$BACKUP_DIR/macromesh-$stamp.dump"

echo "1/4 Dumping (custom format)…"
pg_dump -Fc --no-owner --no-privileges -d "$SOURCE_DATABASE_URL" -f "$dump"
chmod 600 "$dump"
echo "    $(du -h "$dump" | cut -f1) written to $dump"

echo "2/4 Clearing the scratch database…"
psql -q -v ON_ERROR_STOP=1 -d "$VERIFY_DATABASE_URL" -c 'DROP SCHEMA IF EXISTS public CASCADE; CREATE SCHEMA public;'

echo "3/4 Restoring…"
pg_restore --no-owner --no-privileges --exit-on-error -d "$VERIFY_DATABASE_URL" "$dump"

echo "4/4 Comparing exact row counts per table…"
count_sql="SELECT string_agg(format('%s=%s', t, (xpath('/row/c/text()', query_to_xml(format('select count(*) as c from public.%I', t), false, true, '')))[1]::text), E'\n' ORDER BY t) FROM (SELECT tablename AS t FROM pg_tables WHERE schemaname = 'public') s;"
src="$(psql -Atq -d "$SOURCE_DATABASE_URL" -c "$count_sql")"
dst="$(psql -Atq -d "$VERIFY_DATABASE_URL" -c "$count_sql")"
if [[ "$src" != "$dst" ]]; then
  echo "MISMATCH between source and restore:" >&2
  diff <(echo "$src") <(echo "$dst") >&2 || true
  exit 1
fi
echo "$src" | sed 's/^/    /'
echo "OK: restore matches the source ($(echo "$src" | wc -l | tr -d ' ') tables)."
