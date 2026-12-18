# OFFENSOR — Production Runbook (OPS-4)

Operational procedures for the Fly.io deployment: first launch, secrets, migrations, health, deploy,
rollback, backup and restore, monitoring. Exact commands. Nothing here runs automatically against your
accounts — run them once account access exists (see `OPS4_FOUNDER_ACTION_LIST.md`).

Topology (single origin): one Fly app runs **Caddy** (serves the console static build and reverse-proxies
`/api/*` to the in-container Node API on `127.0.0.1:8081`). Fly terminates HTTPS at the edge. Postgres is a
separate Fly Managed Postgres cluster attached via `OFFENSOR_DB_*` secrets. Build artefacts:
`deploy/Dockerfile`, `deploy/Caddyfile`, `deploy/entrypoint.sh`, `deploy/fly.toml`.

---

## 0. Prerequisites
```bash
# Install flyctl (once, on the operator's machine)
curl -L https://fly.io/install.sh | sh
flyctl auth login          # or: export FLY_API_TOKEN=<deploy-token>
flyctl auth whoami
```

## 1. First launch
```bash
# From the repo root. fly.toml already names the app and build.
flyctl apps create offensor-app            # or pick your own app name and update deploy/fly.toml
```

## 2. Create + attach Managed Postgres
```bash
# Developer (lean) — or choose Basic for production
flyctl postgres create --name offensor-db --region <your-region> --vm-size shared-cpu-1x
# Attaching prints a DATABASE_URL; we do NOT use that single URL — OFFENSOR uses two roles.
```
OFFENSOR uses two non-superuser roles (`offensor_owner`, `offensor_app`). On Managed Postgres, create them
once from the cluster's admin connection using `scripts/db/bootstrap.sql`:
```bash
flyctl postgres connect -a offensor-db     # opens psql as the admin user
# then, at the psql prompt, run the role/db bootstrap (see scripts/db/bootstrap.sql),
# supplying strong passwords for owner_pw and app_pw.
```

## 3. Set secrets (never commit these)
```bash
flyctl secrets set -a offensor-app \
  OFFENSOR_DB_HOST=<cluster-host> OFFENSOR_DB_PORT=5432 OFFENSOR_DB_NAME=offensor \
  OFFENSOR_DB_OWNER_USER=offensor_owner OFFENSOR_DB_OWNER_PASSWORD='<owner_pw>' \
  OFFENSOR_DB_APP_USER=offensor_app   OFFENSOR_DB_APP_PASSWORD='<app_pw>' \
  OFFENSOR_SESSION_SIGNING_KEY="$(openssl genpkey -algorithm ed25519 2>/dev/null)" \
  OFFENSOR_KMS_MASTER_KEY="$(openssl rand -base64 32)" \
  OFFENSOR_KMS_MASTER_KEY_ID="mk-prod-1" \
  OFFENSOR_PUBLIC_CONSOLE_URL="https://app.offensor.com"
# Email (once Resend is verified):
flyctl secrets set -a offensor-app \
  OFFENSOR_EMAIL_PROVIDER=resend OFFENSOR_RESEND_API_KEY='<key>' \
  OFFENSOR_EMAIL_FROM='OFFENSOR <no-reply@offensor.com>'
```
The ed25519 **session signing key must be stable** across restarts (set once; do not rotate casually or
you invalidate all sessions). The KMS master key encrypts tenant secrets — losing it makes them
unrecoverable; keep an offline copy in a secure vault.

## 4. Deploy
```bash
flyctl deploy -a offensor-app --dockerfile deploy/Dockerfile
```
Migrations run automatically at boot (`deploy/entrypoint.sh` → `node packages/data/dist/cli/migrate.js`),
each in its own transaction on the owner role, serialised by advisory lock, checksum-verified. The deploy
is safe to re-run; already-applied migrations are skipped.

## 5. HTTPS / custom domain
```bash
flyctl certs create app.offensor.com -a offensor-app
flyctl certs show   app.offensor.com -a offensor-app   # add the printed DNS records at Cloudflare (DNS-only)
```

## 6. Health checks
- Liveness: `GET https://app.offensor.com/api/health` → `200` (no DB).
- Readiness: `GET https://app.offensor.com/api/health/ready` → `200`, `503` if DB is down (exercises DB).
- Fly health check in `deploy/fly.toml` polls `/api/health/ready`.
```bash
curl -fsS https://app.offensor.com/api/health/ready && echo OK
flyctl status  -a offensor-app
flyctl logs    -a offensor-app
```

## 7. Mint the Founder Super Admin (one-time, no default password)
```bash
flyctl ssh console -a offensor-app -C "node /app/scripts/platform-bootstrap-init.mjs"
# copy the single-use BOOTSTRAP TOKEN it prints (shown once), then:
curl -sS -X POST https://app.offensor.com/api/platform/bootstrap \
  -H 'content-type: application/json' \
  -d '{"token":"<token>","email":"<you@offensor.com>","password":"<strong 12+ char>","displayName":"Amit Thakur"}'
```
Then sign in at `https://app.offensor.com/#/platform`. Bootstrap refuses once any platform admin exists.

## 8. Deploy a new version
```bash
git pull                                  # on main, after CI is green
flyctl deploy -a offensor-app --dockerfile deploy/Dockerfile
```
Fly does a rolling release (with 2 machines, zero downtime). Forward-only DB migrations.

## 9. Rollback
```bash
flyctl releases -a offensor-app           # list releases
flyctl deploy   -a offensor-app --image <previous-image-ref>   # redeploy a known-good image
# or:
flyctl releases rollback -a offensor-app
```
**App rollback is instant; database schema is forward-only.** A migration is never auto-reverted — if a
release is bad, roll back the app image; the schema stays compatible because migrations are additive.
Never hand-edit `_schema_migrations`.

## 10. Backup
Managed Postgres takes **automated daily snapshots** (retention per plan). For an application-level
logical backup off the request path (needs the admin/superuser identity, which bypasses RLS):
```bash
flyctl postgres connect -a offensor-db   # or pg_dump via a proxy:
flyctl proxy 5432 -a offensor-db &
PGPASSWORD='<admin_pw>' pg_dump -h 127.0.0.1 -p 5432 -U <admin> -Fc offensor > offensor-$(date +%F).dump
```
Store the dump encrypted and off-platform. `scripts/dr-verify.sh` performs a backup→restore drill into a
scratch database and asserts row counts; run it on a schedule you control.

## 11. Restore (verify before you need it)
```bash
flyctl proxy 5432 -a offensor-db &
PGPASSWORD='<admin_pw>' pg_restore -h 127.0.0.1 -p 5432 -U <admin> -d offensor_restore_test --clean offensor-YYYY-MM-DD.dump
# then run scripts/dr-verify.sh to assert integrity, or point a staging app at the restored DB.
```
Fly snapshots can also be restored to a new cluster from the dashboard; practise this once before launch.

## 12. Monitoring
- **Fly metrics / Grafana** (included): CPU, memory, request rate, instance health — `flyctl dashboard`.
- **Structured JSON logs** to stdout (captured by `flyctl logs` and Fly's log shipping). Every request
  logs method, route, status, duration, requestId.
- **Error reporting (optional):** add a Sentry DSN as a secret for aggregated alerts.
- **Readiness alert:** configure an uptime check (Fly, or an external monitor) on `/api/health/ready`.

## 13. Local parity (no cost, no cloud)
The same image runs locally for verification:
```bash
cd deploy && docker compose up --build    # app on http://localhost:8088
```
This is how the OPS-4 acceptance journey (23/23) was verified before any cloud spend.
