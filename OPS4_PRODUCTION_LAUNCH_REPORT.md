# OFFENSOR — Production Launch Report (OPS-4)

**Living document.** Updated as each live step runs. Every claim is marked with an honest status:
**Implemented** (code exists) · **Configured** (set up, not yet run against live infra) · **Deployed**
(running in production) · **Tested** (exercised and passed) · **Independently verified** · **Outstanding**.

_Last updated: 2026-12-18 — before live cloud provisioning (awaiting founder accounts + secrets)._

---

## 1. Final architecture
Single-origin container on Fly.io: Caddy serves the console build and reverse-proxies `/api/*` to the
in-container Node API; Fly terminates HTTPS; Postgres is a separate Fly Managed Postgres cluster.
**Status: Implemented + Tested locally** (production image run via docker compose, journey 23/23). See
`docs/OPS4_PRODUCTION_ARCHITECTURE.md`.

## 2. Production infrastructure & machine configuration
- App: Fly Machine `shared-cpu-1x`, 512 MB, **2 machines** (`deploy/fly.toml`, `min_machines_running = 2`,
  `auto_stop = off`). **Status: Configured** (applies when `Fly Provision` runs).
- Database: Fly Managed Postgres, Basic plan (1 GB). **Status: Configured** (created by `Fly Provision`).
- **Redundancy honesty:** 2 app machines give zero-downtime rolling deploys and app-instance resilience.
  The Basic Managed Postgres is a **single-node** database — it is **not** multi-node HA. True DB HA is a
  larger Managed Postgres plan and is an explicit upgrade decision, not implied by "2 machines".
  **Status: documented limitation.**

## 3. Actual production URL
`https://app.offensor.com` — **Status: Outstanding** (created by `Fly Domain + Email`). The Fly default
`https://offensor-app.fly.dev` is available immediately after provisioning as an interim check.

## 4. Deployment method
GitHub Actions → Fly.io (GitHub runners can reach Fly; the dev session cannot). Workflows:
`fly-doctor`, `fly-provision`, `fly-domain`, `fly-bootstrap`, `fly-acceptance`, `fly-deploy`.
**Status: Implemented** (committed, YAML validated). **Not yet executed** — requires founder secrets.

## 5. Deployment verification
**Status: Outstanding** — will record the `Fly Provision` + `Fly Deploy` run IDs, `fly status`, and the
`/api/health/ready` = 200 result from the live run. Not claimed until the workflow actually succeeds.

## 6. Database & migration status
Migrations run automatically at boot (`deploy/entrypoint.sh`), idempotent + checksum-verified, 25 applied
in local parity. **Status: Implemented + Tested locally**; **Deployed: Outstanding**.

## 7. Email provider & real delivery verification
Resend adapter implemented; `fly-domain` automates SPF/DKIM/DMARC in Cloudflare and verifies the sending
domain. **Status: Implemented + Configured.** **Real inbox delivery: Outstanding** — will be verified by
sending an actual invitation to a founder-controlled address and completing activation. Not claimed from
unit tests.

## 8. Founder Super Admin access verification
Secure bootstrap (mint+consume token in one process, no logged token, no default password) implemented
(`scripts/platform-bootstrap-provision.mjs`, `fly-bootstrap.yml`). **Status: Implemented.** **Live login
at `https://app.offensor.com/#/platform`: Outstanding.**

## 9. Customer onboarding verification
Full lifecycle implemented and **Tested locally (23/23)** against the production container. **Live +
real-email + browser: Outstanding** (`fly-acceptance` + manual browser pass).

## 10. Desktop & mobile test results
Local production container: console renders on desktop (1440×900) and mobile (390×844) — screenshots in
`screenshots/ops4/`. **Status: Tested locally.** **Live desktop+mobile: Outstanding.**

## 11. Security verification
RLS FORCE two-role model, Super Admin isolation, security headers, single-use tokens, MFA enforcement —
**Tested locally** in the production container (tenant token rejected at `/platform`, platform token at
`/me`; headers present). Full live review: **Outstanding**. See Phase-7 matrix below.

## 12. Backup & restore evidence
Managed Postgres provides automated daily snapshots; `scripts/dr-verify.sh` performs a backup→restore
drill. **Status: Implemented (procedure).** **Live snapshot + restore drill: Outstanding.**

## 13. Monitoring & health status
`/api/health` + `/api/health/ready` implemented and verified locally; Fly Grafana metrics + structured
logs available once deployed; Sentry optional. **Status: Implemented; live: Outstanding.**

## 14. Monthly recurring infrastructure cost
Production ≈ **$47/mo** (2× app $7.38 + Basic Postgres $38 + storage/bandwidth ~$2; Resend free→$20 at
volume; monitoring free). Founder approved "Production". See `docs/OPS4_COST_ESTIMATE.md`.

## 15. Remaining founder actions
Create Fly.io + Resend accounts; create Fly org token, Resend API key, Cloudflare DNS token; set 5 GitHub
secrets. Full plain-English steps: `docs/OPS4_GITHUB_ACTIONS_DEPLOYMENT.md`. **Then Claude executes the
rest.**

## 16. Known limitations (honest)
- Managed Postgres Basic is single-node (no DB HA) — upgrade path documented.
- Live email deliverability, live URL, live journey, live backup drill: **not yet executed** (need founder
  accounts). Nothing in this report claims a live result that has not run.
- No security certifications (SOC 2 / ISO 27001) claimed.
- Marketing website hosting (`offensor.com` root) and GitHub default-branch change remain separate
  founder-only items (`docs/DEPLOYMENT_BLOCKERS.md`).

---

## Phase-7 security & operational matrix (to be completed on live infra)
| Control | Implemented | Tested locally | Deployed | Live-verified |
|---|---|---|---|---|
| Authentication + MFA (TOTP) | ✅ | ✅ | ⏳ | ⏳ |
| Password recovery (single-use, 1h) | ✅ | ✅ | ⏳ | ⏳ |
| Session expiry & revocation | ✅ | ✅ | ⏳ | ⏳ |
| RBAC / ABAC | ✅ | ✅ | ⏳ | ⏳ |
| Tenant isolation (RLS FORCE) | ✅ | ✅ | ⏳ | ⏳ |
| Super Admin isolation | ✅ | ✅ | ⏳ | ⏳ |
| Rate limiting (login/token) | ✅ | ✅ | ⏳ | ⏳ |
| Security headers / HSTS | ✅ | ✅ | ⏳ | ⏳ |
| Secret management (Fly secrets) | ✅ | n/a | ⏳ | ⏳ |
| Audit logging (append-only) | ✅ | ✅ | ⏳ | ⏳ |
| Backup integrity + restore | ✅ | ⏳ | ⏳ | ⏳ |
| Monitoring + health | ✅ | ✅ | ⏳ | ⏳ |
| Deployment rollback | ✅ | n/a | ⏳ | ⏳ |

✅ done · ⏳ pending live infra. This table is updated as the live workflows run — no cell is marked
beyond its real state.
