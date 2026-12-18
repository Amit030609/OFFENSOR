# OFFENSOR — Automated Deployment via GitHub Actions

**Who runs the deployment:** Claude, from GitHub Actions. GitHub's servers can reach Fly.io, Cloudflare and
Resend, so the whole deployment runs there — **you never open a terminal.** Claude triggers each workflow
and reads its logs to drive and fix the process.

**Your only involvement:** create three accounts (a one-time thing only you can do, because they're billed
to you and tied to your identity/domain), then paste a handful of secret values into GitHub's encrypted
secret store through your browser. That's it.

---

## The pipeline (what Claude runs for you)

| Workflow | What it does | Cost |
|---|---|---|
| **Fly Doctor** | Reads the live Fly tooling to calibrate exact commands. Creates nothing. | $0 |
| **Fly Provision** | Creates the app, the production database, generates all crypto secrets, runs migrations, first deploy. | starts the ~$47/mo |
| **Fly Domain + Email** | Puts DNS records into Cloudflare, issues HTTPS, verifies the Resend sending domain. | $0 |
| **Fly Bootstrap** | Creates your Founder Super Admin securely (no default password, token never logged). | $0 |
| **Fly Acceptance** | Runs the full founder+customer journey against the live site. | $0 |
| **Fly Deploy** | Re-deploys new versions later. | $0 |

All secrets are injected by GitHub at run time and masked in logs. **No secret is ever in the code, in a
log, in a screenshot, or in this chat.**

---

## What you need to do (browser only, ~20 minutes)

### Step 1 — Create three accounts
1. **Fly.io** — <https://fly.io> → sign up → **Billing** → add a card. (Hosting; ~$47/mo as approved.)
2. **Resend** — <https://resend.com> → sign up. (Email delivery; free tier.)
3. You already own **offensor.com** at **Cloudflare**. No new account needed.

### Step 2 — Create the access tokens (each is a "key" you copy once)
1. **Fly token:** Fly dashboard → **Tokens** (or Account → Access Tokens) → create an **org** token →
   copy it.
2. **Resend key:** Resend dashboard → **API Keys** → create a key with send permission → copy it.
3. **Cloudflare token:** Cloudflare dashboard → **My Profile → API Tokens → Create Token** → use the
   **"Edit zone DNS"** template → set **Zone = offensor.com** → create → copy it.

### Step 3 — Paste them into GitHub (encrypted; this is the secure mechanism)
Go to: **GitHub repo → Settings → Secrets and variables → Actions → "New repository secret"**, and add
each of these (name on the left, your copied value on the right):

| Secret name | Value |
|---|---|
| `FLY_API_TOKEN` | your Fly org token |
| `RESEND_API_KEY` | your Resend API key |
| `CLOUDFLARE_API_TOKEN` | your Cloudflare "Edit zone DNS" token |
| `FOUNDER_EMAIL` | the email you want for your Super Admin login |
| `FOUNDER_INITIAL_PASSWORD` | a strong password (12+ characters) you choose for first login |

(Optional, under the **Variables** tab, only if your Fly org isn't named "personal": `FLY_ORG` = your org
slug. And `FOUNDER_DISPLAY_NAME` = your name.)

### Step 4 — Tell Claude "accounts and secrets are set"
Claude then runs Doctor → Provision → Domain → Bootstrap → Acceptance, watching each log, and reports back
with your live `https://app.offensor.com` and verified results. If a step needs a correction, Claude fixes
the workflow and re-runs it — you don't troubleshoot anything.

---

## Why these specific items need you (and nothing else does)
- **A cloud account + card** is billed to you and legally yours to open — Claude cannot create it as you.
- **Domain DNS tokens** prove control of *your* domain; Claude can't mint authority over offensor.com.
- **Your Super Admin password** must be chosen by you and known only to you — there is deliberately no
  default. Claude never sees it; GitHub stores it encrypted and the bootstrap uses it once.

Everything else — provisioning, migrations, secrets generation, HTTPS, DNS records, email verification,
your admin account creation, and the end-to-end test — Claude does.
