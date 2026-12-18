# OFFENSOR — Production Installation Checklist (Platform)

**Purpose.** This is the founder-facing checklist for taking the whole OFFENSOR
platform — API, database, customer console, and the customer email experience —
from "built and verified in a dev container" to "running in production that a
real customer can use." It names the **exact external services, credentials, DNS
and approvals** required, in plain English, and says clearly which items only the
founder (or someone with the relevant account access) can do.

It complements two existing documents:
- `INSTALL.md` — the full technical, from-scratch install (commands, env vars).
- `docs/DEPLOYMENT_BLOCKERS.md` — the **marketing website** release workstream.

> **Honest status up front.** Nothing in this repository is currently serving a
> production URL, sending real email, or holding real customer data. The product
> is built, tested and browser-verified **in a development container against a
> local Postgres**. Everything below is what remains to make it live. A green
> build and passing tests are **not** a deployment.

Status legend: 🔴 needs a human with account access · 🟡 ready on our side · ⚪ optional / later.

---

## Section A — What is already done (on our side) 🟡

- **Application code**: API service, multi-tenant Postgres schema with
  row-level security (RLS), customer console (auth, onboarding, all product
  modules), and the platform Super Admin console — all built, typechecked, and
  covered by automated + browser tests (full suite green in CI).
- **Customer account lifecycle** (OPS-3): invitation → self-activation → login →
  MFA → recovery → session expiry — implemented and browser-verified end to end.
- **Database migrations**: versioned SQL in `packages/data/migrations`, applied
  by a migration CLI. Idempotent and tested.
- **Secrets are externalised**: the app reads configuration from environment
  variables; no secrets are committed. Dev uses a gitignored `.env`.
- **Email is abstracted but not wired**: invitation and recovery tokens are
  generated and shown **once in-app / via an operator CLI**. The code does NOT
  send email yet, and nothing claims it does.

---

## Section B — External accounts & credentials the founder must provide 🔴

Each item here needs an account OFFENSOR does not have in the dev container.
None of these should be created or stored inside the development environment.

| # | What | Why it is needed | Who must do it |
|---|------|------------------|----------------|
| B1 | **A cloud host** for the API service (a container platform or VM — e.g. a managed container service, Fly.io, Render, Railway, or a cloud VM). | The API is a long-running Node service; a static host cannot run it. | Founder / infra owner |
| B2 | **A managed PostgreSQL database** (e.g. a cloud Postgres such as RDS, Cloud SQL, Neon, Supabase, or a self-managed Postgres 16). Must support creating two non-superuser roles for the RLS model. | Tenant data store; RLS isolation depends on Postgres roles. | Founder / infra owner |
| B3 | **A domain** for the product console/API (e.g. `app.offensor.com` and `api.offensor.com`), with the ability to set DNS records. | Customers reach the console at a stable HTTPS URL; the console calls the API at a known origin. | Founder (domain owner) |
| B4 | **TLS certificates** for those hostnames (usually automatic on the host, or via Let's Encrypt). | Auth tokens and customer data must only travel over HTTPS. | Host (automatic) / founder |
| B5 | **A transactional email provider** (e.g. Postmark, SendGrid, Amazon SES, Resend) with a verified sending domain + API key. | To actually deliver invitation and password-recovery emails to customers. | Founder |
| B6 | **A secrets store** for production env vars (the host's secret manager, or a vault). | `OFFENSOR_KMS_MASTER_KEY`, DB passwords, session signing key, email API key must live somewhere safe — never in git. | Founder / infra owner |
| B7 | **GitHub repository admin** to set the default branch to `main` and (optionally) add deploy secrets. | CI/CD and clean clones; see `docs/DEPLOYMENT_BLOCKERS.md` Blocker 1. | Founder (repo admin) |

---

## Section C — Production configuration values that must be set 🔴/🟡

These are the environment variables the API needs in production. We can prepare
templates and documentation (🟡); the **values** require Section B (🔴).

- `OFFENSOR_DB_HOST` / `_PORT` / `_NAME` — the managed Postgres (B2).
- `OFFENSOR_DB_OWNER_USER` / `_PASSWORD` — migration/owner role (B2).
- `OFFENSOR_DB_APP_USER` / `_PASSWORD` — the restricted app role used by the API,
  **non-superuser, non-BYPASSRLS** (this is what enforces tenant isolation).
- `OFFENSOR_KMS_MASTER_KEY` + `OFFENSOR_KMS_MASTER_KEY_ID` — 32-byte key that
  wraps private signing keys. **Generate once, store in the secret manager (B6),
  never regenerate casually** (it would orphan wrapped keys).
- `OFFENSOR_SESSION_SIGNING_KEY` — signs session tokens. In dev the API warns it
  is using an **ephemeral** key; production MUST set a stable one, or every
  restart invalidates all sessions.
- `PORT` — the port the host expects the API to listen on.
- **Email (once B5 is chosen):** provider API key + sending address. The email
  integration itself is **not yet implemented** — see Section E.

> **Security note.** The customer bearer tokens must never reach the Super Admin
> control plane. This is enforced in code and tested, but production must also
> keep the two consoles on their intended hostnames and not share tokens.

---

## Section D — Deployment steps (mechanical, once B + C exist) 🟡 on our side

1. Provision Postgres (B2); create the two roles; run the migration CLI
   (`node packages/data/dist/cli/migrate.js`) against it.
2. Build and deploy the API container (B1) with the Section C env vars from the
   secret store (B6).
3. Build the console (`pnpm --filter @offensor/console build`) and host its
   static bundle; configure the console's `/api` to point at the API origin (B3).
4. Point DNS (B3) at the host; confirm TLS (B4).
5. **Bootstrap the first Super Admin** using the platform bootstrap CLI
   (`scripts/platform-bootstrap-init.mjs`) — this is how the founder gets their
   first login. Store the one-time bootstrap output securely.
6. Smoke-test the founder acceptance journey on the live URL (see Section F).

We can script and document each step; executing them needs the accounts above.

---

## Section E — The email gap (explicit) 🔴

**This is the one place where the product is intentionally not "done", and it is
stated plainly in the UI.** Today:

- Creating an invitation shows the admin a **single-use activation link once**,
  to share securely out of band.
- Password recovery issues a token via an **operator CLI**
  (`scripts/customer-recovery-init.mjs`), not by email.

To make invitations and recovery **self-service by email**, the remaining work
(our side, 🟡 once B5 is chosen) is:
1. Add an email-sending integration behind a small interface (provider from B5).
2. On invitation create → email the activation link to the invitee.
3. Add a "Forgot password" request form that emails a recovery link.
4. Verify deliverability (SPF/DKIM/DMARC on the sending domain — founder/DNS).

Estimated effort once a provider and verified domain exist: **~1–2 focused days**
including tests and a browser check. Until then, no email capability is claimed
as operational.

---

## Section F — Founder acceptance test (run on the live system)

The installation is "done" when, on the production URL, the founder can:
1. Log in as **Founder Super Admin**.
2. Create a customer organisation.
3. Invite that organisation's administrator.
4. The customer **independently** activates their account, logs in, completes
   onboarding, and uses OFFENSOR — **without a developer**.

This exact journey is already green in the dev container (browser-verified,
22/22 checks). Section F is the same test, on real infrastructure.

---

## Section G — Explicitly out of scope from the dev environment

These must **not** be performed from inside the development container, and have
not been:
- Creating or using any cloud, Cloudflare, database, or email **credentials**.
- Changing **DNS** for any `offensor.com` hostname.
- Changing the **GitHub default branch** (founder action; see Blocker 1).
- Incurring any paid service cost.

When the founder has completed Section B and approved the DNS/credential steps,
the rest is mechanical against a build that is already green and verified.
