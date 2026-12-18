# Disaster Recovery — Backup & Restore Evidence

> **Measured evidence, not a claim.** Produced by `scripts/dr-verify.sh`, which
> runs a real `pg_dump` → `pg_restore` cycle into a throwaway database and then
> compares per-table row counts between source and restored copies. Completeness
> is proven by **row-count parity**, not by an exit code.

**Generated:** 2026-12-18T06:08:28Z

## Result

| Measure | Value |
|---|---|
| Backup identity | PostgreSQL superuser (BYPASSRLS) — see note below |
| Backup method | `pg_dump -Fc` (custom-format logical dump) |
| Backup duration | **286 ms** |
| Backup size | 232 KiB (237849 bytes) |
| Restore method | `pg_restore --no-owner` into a fresh database |
| Restore duration | **384 ms** |
| Tables compared | 59 |
| Rows in source | 252 |
| Row-count parity | **✅ every table matched** |

All 59 public tables restored to an identical row count. A complete
schema + data backup was captured and restored with no data loss on this dataset.

## Why the backup runs as a superuser

The application's `offensor_owner` and `offensor_app` roles are deliberately
**subject to FORCE row-level security** so that no application path can read
across tenants. A consequence is that those roles cannot `pg_dump` the whole
cluster — RLS would silently exclude rows. A full logical backup therefore runs
as a privileged backup identity (a `BYPASSRLS` role or the superuser), which is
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
4. The recovery-objective targets in `docs/RELIABILITY_DR.md` are **proposed**
   targets. The only figure *evidenced* so far is the restore duration above,
   on this dataset, in this environment.

## How to reproduce

```bash
node scripts/demo-seed.mjs     # ensure the source database has data
bash scripts/dr-verify.sh      # back up, restore to a scratch DB, compare, clean up
```
