# OFFENSOR — Production Architecture Assessment (OPS-4)

**Decision:** simplest secure commercially-sensible stack that puts OFFENSOR on a permanent public URL with
HTTPS, survives restarts, and does not depend on a developer session. Extends `docs/DEPLOYMENT.md`.

## Runtime shape (confirmed by reading the codebase)
OFFENSOR is a **single long-running Node service** plus **Postgres**. There is deliberately **no** separate
worker daemon, no object/blob store and no boot-time AI key:

| Concern | How OFFENSOR does it | Infra needed |
|---|---|---|
| Frontend / console | React SPA, built to static files (`apps/console/dist`) | Served by Caddy in the app container |
| Backend / API | Dependency-free Node HTTP service (`services/api`) | 1 Fly Machine |
| Database | Postgres with RLS tenant isolation (`ENABLE` + `FORCE`), two non-superuser roles | Fly Managed Postgres |
| Background work | In-process / API-triggered (integrations, DarkWatch, intel) — **no separate worker** | none |
| File / evidence storage | Evidence is **hashed in Postgres** (no blob store) | none |
| AI integrations | Deterministic by default; LLM optional **per-tenant** (key stored encrypted) | none at boot |
| Email | Provider-agnostic; Resend adapter over `fetch` | Resend account (external) |
| HTTPS / TLS | Terminated at Fly edge; Caddy sets security headers | Fly managed certs |
| Monitoring / logs | Structured JSON logs + Fly Grafana metrics; optional Sentry | included |
| Backup / recovery | Managed Postgres daily snapshots + `pg_dump`/`dr-verify.sh` | included |
| Domain / routing | `app.offensor.com` → Fly app | Cloudflare DNS (you own it) |

## Topology — single origin
One Fly app = **Caddy** serving the console and reverse-proxying `/api/*` → in-container Node API
(`127.0.0.1:8081`). Benefits: no CORS, no console code change (its `/api` calls are relative), one TLS
cert, one thing to deploy. Postgres is a separate managed cluster so data outlives app redeploys.

```
Browser ──HTTPS──> Fly edge ──> Caddy :8080 ─┬─ /api/*  ──> Node API :8081 ──> Fly Managed Postgres
                                             └─ /*       ──> console static (apps/console/dist)
```

## Why this stack
- **Fly.io Managed PaaS** (your decision): git-to-deploy container hosting, managed Postgres, free managed
  TLS, built-in metrics, per-second billing. No Kubernetes, no VM babysitting, no separate load balancer.
- **Minimal surface:** one container image, one database, one email provider. Nothing speculative.
- **Reuses everything already built:** same migrations, same two-role RLS model, same `/health` and
  `/health/ready` endpoints, same env contract from `docs/DEPLOYMENT.md`.

## Security posture carried into production
- Postgres **RLS FORCE** on the request-path role (`offensor_app`), separate owner role for migrations,
  full logical backups only from an admin identity off the request path.
- Platform Super Admin is a **separate identity plane** from tenant users; verified in the deployed
  container that a tenant token is rejected at `/platform/*` and a platform token at tenant `/me`.
- Secrets (DB passwords, ed25519 session key, KMS master key, Resend key) are Fly secrets, never in git.
- Security headers (HSTS, `X-Content-Type-Options`, `X-Frame-Options: DENY`, `Referrer-Policy`) set by
  Caddy; verified present on the served responses.
- No default or hardcoded credentials anywhere; Founder account via single-use bootstrap token.

## Persistence & resilience
- Container is stateless; all state in Postgres → restarts and redeploys are safe.
- Migrations run at boot, idempotent, checksum-verified, advisory-lock serialised.
- Production option runs 2 app machines for zero-downtime rolling deploys.

## What is NOT in scope / not claimed
- No HA multi-node Postgres on the lean plan (single node — honest limitation; upgrade path is a plan
  change).
- Live email deliverability is **not** claimed until Resend domain verification + a real test send pass.
- No certifications (SOC 2 / ISO 27001) are claimed.
- Website hosting (`offensor.com` marketing site) and the GitHub default-branch change remain the two
  founder-only production actions tracked in `docs/DEPLOYMENT_BLOCKERS.md`.

## Verification already done (local container parity, 23/23)
Built the production image, ran it with `docker compose`, and executed the full founder + customer journey
through Caddy at `http://localhost:8088`: founder bootstrap + login + single-use token; org creation; owner
provisioning; tenant invitation with the email adapter firing the real activation link; activation
(single-use); admin login; MFA (TOTP) enrol + enforcement; tenant isolation + Super Admin separation;
migrations auto-applied (25); health + readiness + security headers confirmed. See `OPS4_RUNBOOK.md` §13.
