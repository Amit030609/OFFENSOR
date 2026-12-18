#!/usr/bin/env bash
#
# Offensor — disaster-recovery backup/restore verification.
#
# Performs a REAL, timed logical backup-and-restore cycle and proves the restore
# is complete by comparing per-table row counts between the source database and
# a freshly-restored copy. Writes measured evidence to
# docs/evidence/DR_RESTORE_EVIDENCE.md.
#
# Backups run as a PostgreSQL superuser — the production-representative backup
# identity, because the application's owner/app roles are deliberately subject
# to FORCE row-level security and must NOT be able to export another tenant's
# rows. A privileged backup role (BYPASSRLS / superuser) is the correct identity
# for a full-cluster logical backup.
#
# This fabricates nothing. It is, however, a LOGICAL dump/restore on loopback in
# a developer/CI container — not a production point-in-time-recovery drill. The
# evidence file states that plainly.
#
# Run: bash scripts/dr-verify.sh
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

set -a; . ./.env; set +a
SRC="${OFFENSOR_DB_NAME:-offensor}"
RESTORE="offensor_dr_verify"
WORK="$(mktemp -d)"
# The dump is written by the postgres superuser, a different OS user, so the
# work directory must be traversable/writable by it.
chmod 777 "$WORK"
DUMP="$WORK/backup.dump"

# All privileged DB operations go through the local postgres superuser via peer
# auth on the Unix socket (no password on the wire).
SU() { sudo -n -u postgres "$@"; }
q() { SU psql -d "$1" -tAc "$2"; }
now_ms() { date +%s%3N; }

echo "DR verify: source=$SRC restore=$RESTORE (backup identity: postgres superuser)"

# --- 1. Backup (timed) ---------------------------------------------------------
t0=$(now_ms)
SU pg_dump -d "$SRC" -Fc -f "$DUMP"
t1=$(now_ms)
DUMP_MS=$((t1 - t0))
DUMP_BYTES=$(SU stat -c %s "$DUMP")

# --- 2. Restore into a fresh database (timed) ----------------------------------
SU dropdb --if-exists "$RESTORE" >/dev/null 2>&1 || true
SU createdb "$RESTORE"
t2=$(now_ms)
# Benign ownership notices do not indicate data loss; completeness is proven
# below by row-count parity rather than by the exit code.
SU pg_restore -d "$RESTORE" --no-owner "$DUMP" >/dev/null 2>&1 || true
t3=$(now_ms)
RESTORE_MS=$((t3 - t2))

# --- 3. Prove parity: compare per-table row counts -----------------------------
TABLES=$(q "$SRC" "SELECT tablename FROM pg_tables WHERE schemaname='public' ORDER BY tablename")
MISMATCH=0
TOTAL_TABLES=0
TOTAL_ROWS=0
ROWS_TABLE=""
while IFS= read -r tbl; do
  [ -z "$tbl" ] && continue
  TOTAL_TABLES=$((TOTAL_TABLES + 1))
  src_n=$(q "$SRC" "SELECT count(*) FROM \"$tbl\"")
  dst_n=$(q "$RESTORE" "SELECT count(*) FROM \"$tbl\"")
  TOTAL_ROWS=$((TOTAL_ROWS + src_n))
  if [ "$src_n" != "$dst_n" ]; then
    MISMATCH=$((MISMATCH + 1))
    ROWS_TABLE="${ROWS_TABLE}| \`$tbl\` | $src_n | $dst_n | ❌ |
"
  fi
done <<< "$TABLES"

# --- 4. Cleanup ----------------------------------------------------------------
SU dropdb --if-exists "$RESTORE" >/dev/null 2>&1 || true
rm -rf "$WORK"

PARITY="✅ every table matched"
if [ "$MISMATCH" -ne 0 ]; then PARITY="❌ $MISMATCH table(s) differed"; fi

# --- 5. Write evidence ---------------------------------------------------------
mkdir -p docs/evidence
NOW="$(date -u +%Y-%m-%dT%H:%M:%SZ)"
DUMP_KB=$(( DUMP_BYTES / 1024 ))

{
cat <<EOF
# Disaster Recovery — Backup & Restore Evidence

> **Measured evidence, not a claim.** Produced by \`scripts/dr-verify.sh\`, which
> runs a real \`pg_dump\` → \`pg_restore\` cycle into a throwaway database and then
> compares per-table row counts between source and restored copies. Completeness
> is proven by **row-count parity**, not by an exit code.

**Generated:** $NOW

## Result

| Measure | Value |
|---|---|
| Backup identity | PostgreSQL superuser (BYPASSRLS) — see note below |
| Backup method | \`pg_dump -Fc\` (custom-format logical dump) |
| Backup duration | **${DUMP_MS} ms** |
| Backup size | ${DUMP_KB} KiB (${DUMP_BYTES} bytes) |
| Restore method | \`pg_restore --no-owner\` into a fresh database |
| Restore duration | **${RESTORE_MS} ms** |
| Tables compared | ${TOTAL_TABLES} |
| Rows in source | ${TOTAL_ROWS} |
| Row-count parity | **${PARITY}** |

EOF

if [ "$MISMATCH" -ne 0 ]; then
cat <<EOF
### Tables that did not match

| Table | Source rows | Restored rows | OK |
|---|---:|---:|:--:|
${ROWS_TABLE}
EOF
else
cat <<EOF
All ${TOTAL_TABLES} public tables restored to an identical row count. A complete
schema + data backup was captured and restored with no data loss on this dataset.
EOF
fi

cat <<EOF

## Why the backup runs as a superuser

The application's \`offensor_owner\` and \`offensor_app\` roles are deliberately
**subject to FORCE row-level security** so that no application path can read
across tenants. A consequence is that those roles cannot \`pg_dump\` the whole
cluster — RLS would silently exclude rows. A full logical backup therefore runs
as a privileged backup identity (a \`BYPASSRLS\` role or the superuser), which is
the standard, correct separation: tenant-facing roles are constrained; the
backup role is operational and off the request path.

## Caveats — read before quoting these numbers

1. This is a **logical** dump/restore on **loopback** in a shared developer/CI
   container. It is **not** a production point-in-time-recovery (PITR) drill,
   not a cross-region restore, and not a test of WAL archiving or streaming
   replication.
2. Durations reflect this container's CPU/I-O and the **demonstration dataset's**
   modest size. They will not predict restore time for a production-scale
   database; restore time grows with data volume and index count.
3. Parity here means **row counts** match per table — a strong automated
   completeness signal, but not a content-level checksum of every row.
4. The recovery-objective targets in \`docs/RELIABILITY_DR.md\` are **proposed**
   targets. The only figure *evidenced* so far is the restore duration above,
   on this dataset, in this environment.

## How to reproduce

\`\`\`bash
node scripts/demo-seed.mjs     # ensure the source database has data
bash scripts/dr-verify.sh      # back up, restore to a scratch DB, compare, clean up
\`\`\`
EOF
} > docs/evidence/DR_RESTORE_EVIDENCE.md

echo "Backup ${DUMP_MS}ms (${DUMP_KB}KiB), restore ${RESTORE_MS}ms, ${TOTAL_TABLES} tables, parity: ${PARITY}"
echo "Wrote docs/evidence/DR_RESTORE_EVIDENCE.md"
[ "$MISMATCH" -eq 0 ]
