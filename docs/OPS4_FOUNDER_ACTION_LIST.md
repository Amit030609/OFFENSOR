# OFFENSOR — Founder Action List to Go Live (OPS-4)

These are the **only** steps that need you, because they involve accounts, payment, DNS or secrets that I
cannot and must not create on your behalf. Everything else (the app image, database schema, migrations,
email send path, health checks, deploy/rollback procedure) is built, committed and verified in a running
container. Work top to bottom; each item says **what**, **why**, **whether it costs money**, the **exact
place to do it**, **what to give me**, and **how we verify it**.

> How to give me secrets: when you reach an item that produces a secret (API keys, database password),
> **do not paste it into chat.** I will trigger a secure credential prompt, or you set it directly in the
> Fly dashboard as a secret. Secrets never go through the conversation and never into git.

---

## 1. Fly.io account + payment method
- **What:** Create a Fly.io organization and add a card.
- **Why:** It hosts the app container and the Postgres database. Fly requires a card on file even while
  usage is within any free credit.
- **Cost:** Adding the card is free. Running cost is per the estimate (~$8/mo lean, ~$47/mo production).
- **Where:** <https://fly.io> → Sign up → Organization → Billing → add payment method.
- **Give me:** Confirm the org name, and either (a) run the deploy commands yourself with the `flyctl`
  CLI from `OPS4_RUNBOOK.md` using a deploy token, or (b) provide a Fly **deploy token**
  (Account → Access Tokens) via the secure prompt so I can deploy for you.
- **Verify:** `flyctl auth whoami` shows your account; `flyctl orgs list` shows the org.

## 2. Fly Managed Postgres database
- **What:** Create a Managed Postgres cluster (Developer for lean, Basic for production).
- **Why:** Persistent multi-tenant data store with the row-level-security isolation OFFENSOR depends on.
- **Cost:** $4/mo (Developer) or $38/mo (Basic). See estimate.
- **Where:** Fly dashboard → Postgres → Create, **or** `flyctl postgres create` (runbook has exact flags).
- **Give me:** Nothing to paste. We attach it to the app so Fly injects the connection as secrets.
  I will set `OFFENSOR_DB_*` from the cluster's credentials via `flyctl secrets set`.
- **Verify:** `GET https://app.offensor.com/api/health/ready` returns `200` (it exercises the DB). App
  logs show `[migrate] applied=NN`.

## 3. Domain / DNS — `app.offensor.com`
- **What:** Point a subdomain at the Fly app.
- **Why:** Your permanent public address with HTTPS. You already own `offensor.com` (managed at Cloudflare).
- **Cost:** $0 (you own the domain; a subdomain is free).
- **Where:** Cloudflare dashboard → `offensor.com` → DNS → add the records Fly prints when I run
  `flyctl certs create app.offensor.com` (an `A`/`AAAA` or `CNAME`, plus an ACME `CNAME` for the cert).
  **Set the records to "DNS only" (grey cloud), not proxied**, so Fly can issue and renew its certificate.
- **Give me:** Confirm you can edit `offensor.com` DNS at Cloudflare, then add the 2–3 records I give you.
- **Verify:** `flyctl certs show app.offensor.com` → "Certificate issued"; browsing
  `https://app.offensor.com` shows the sign-in page with a valid padlock.

## 4. Resend account + verified sending domain + API key
- **What:** Create a Resend account, verify a sending domain, create an API key.
- **Why:** Real delivery of invitation, activation, password-recovery and security emails. Until this is
  done, the platform still works but logs the links instead of emailing them (honest fallback).
- **Cost:** $0 on the free tier (3,000 emails/mo, 100/day). Pro ($20/mo) only when volume grows.
- **Where:** <https://resend.com> → Domains → add `offensor.com` (or `mail.offensor.com`) → add the
  **SPF, DKIM and DMARC** DNS records it shows, into Cloudflare. Then API Keys → create a sending key.
- **Give me (securely):** the API key (via the secure prompt) and the **From** address you want
  (e.g. `OFFENSOR <no-reply@offensor.com>`). I set `OFFENSOR_RESEND_API_KEY`, `OFFENSOR_EMAIL_FROM` and
  `OFFENSOR_EMAIL_PROVIDER=resend` as Fly secrets.
- **Verify:** Resend dashboard shows the domain "Verified"; I send a real invitation to an address you
  control and you receive it; we complete the activation journey end to end.

## 5. Approve the monthly spend + choose the option
- **What:** Tell me "Option A" (~$8/mo) or "Option B" (~$47/mo) from `OPS4_COST_ESTIMATE.md`.
- **Why:** I will not provision paid resources without an explicit choice.
- **Verify:** Your written go-ahead in chat.

## 6. (Production-only, your call) GitHub default branch → `main`
- **What:** Change the repo's default branch to `main`.
- **Why:** Cleaner releases; currently default is `claude/verify-access`. **Out of scope unless you ask.**
- **Where:** GitHub → repo Settings → Branches → Default branch.
- **Verify:** Repo home shows `main` as default.

## 7. (Optional) Sentry error reporting
- **What:** Create a Sentry project, get a DSN.
- **Why:** Aggregated error alerts beyond structured logs. Optional — logs + Fly metrics cover launch.
- **Cost:** $0 free tier.
- **Give me (securely):** the DSN; I wire it as a secret. Skippable for launch.

---

## What happens after you complete 1–5
I will, using a Fly deploy token (never your password):
1. `flyctl launch`/`deploy` the committed image to the app.
2. Attach Postgres and set every `OFFENSOR_*` secret (DB, session signing key, KMS key, Resend).
3. Run migrations (automatic on boot) and confirm `/api/health/ready` = 200.
4. Issue the TLS cert for `app.offensor.com`.
5. Mint your Founder Super Admin (one-time bootstrap token, consumed immediately — no default password).
6. Run the full founder + customer acceptance journey against the live URL and hand you
   `FOUNDER_OPERATING_GUIDE.md` with the real links.

Exact commands for every step are in `OPS4_RUNBOOK.md`.
