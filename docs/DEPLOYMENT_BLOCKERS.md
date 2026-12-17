# Offensor Website — Production Deployment Blockers

This is the **release workstream**, tracked separately from the website build.
The website (`apps/website`) is **built and verified** — 35 prerendered routes,
green CI, passing tests — but it is **not yet deployed to production**, and this
document records exactly why, what is required, and who must do it.

> A completed build is **not** a completed deployment. Nothing in this repository
> currently serves `https://offensor.com`, and this document does not claim it
> does.

Status legend: 🔴 blocked (needs a human with access) · 🟡 ready on our side.

---

## Blocker 1 — GitHub default branch is not `main` 🔴

**Current state (verified):** the repository's default branch is
`claude/verify-access`. All milestone work (W1–W6) has been merged into `main`
via reviewed pull requests, but `main` is **not** the default branch.

**Why it matters:**
- Most static hosts (Cloudflare Pages included) deploy from the repository's
  **default branch** or a branch you nominate. If the default stays
  `claude/verify-access`, a default-branch deployment would ship stale code.
- New clones, PR bases and the GitHub UI all point at the wrong branch.

**Required action (founder / repo admin only):**
1. GitHub → repository **Settings** → **Branches** (or **General**).
2. Change the **Default branch** from `claude/verify-access` to `main`.
3. (Optional) delete or archive `claude/verify-access` once nothing references it.

**Why Claude cannot do this:** changing the default branch requires repository
admin rights and is an account-level setting outside the code; it is also a
deliberate, reviewable change the founder asked to make themselves. No code
change in this repo can set it.

**On our side:** 🟡 `main` is current, green and the canonical integration
branch. Nothing else is needed from the codebase for this step.

---

## Blocker 2 — Cloudflare production deployment 🔴

**Current state (verified):** there is **no** Cloudflare or other host
configuration in the repository — no `wrangler.toml`, no Pages workflow, no
`_redirects`/`netlify.toml`/`vercel.json`. Production hosting is entirely
unconfigured, by design: the founder directed that **no DNS or credential
changes** be made.

**Why it is blocked:**
- No Cloudflare account access or API token is available to this environment,
  and none should be created here.
- DNS for `offensor.com` is not controlled from here and must not be changed.

**Required action (founder, with Cloudflare access):**
1. In Cloudflare, create a **Pages** project (or choose another static host).
2. Point it at this repository, **branch `main`** (see Blocker 1), with:
   - **Build command:** `pnpm --filter @offensor/website build`
   - **Build output directory:** `apps/website/dist/client`
   - **Node:** 22.x · **pnpm:** 10.x (matches CI and `package.json`)
3. Add the custom domain `offensor.com` in the Pages project and complete the
   DNS step **in Cloudflare** (founder-controlled; not changed from here).
4. If a token-based CI deploy is wanted later, store `CLOUDFLARE_API_TOKEN` and
   `CLOUDFLARE_ACCOUNT_ID` as **GitHub Actions secrets** (never committed) and a
   deploy job can be added then.

**Why this host suits the build:** the site is fully static. `prerender.mjs`
emits one real `index.html` per route plus `404.html`, `sitemap.xml` and
`robots.txt`; Cloudflare Pages serves `404.html` on a miss, which matches the
SPA's client router. No server runtime is required for the marketing site.

**Note on `/api`:** the demo form posts to `/api/leads`. In local preview this
is proxied to the API service on `:8080`. In production, `/api/*` must be routed
to a deployed API service (or a Cloudflare Function/Worker proxy). Until then,
the form's onward path is not live in production — which is stated honestly on
the contact page itself ("being connected"). Standing up the production API is
part of the broader platform deployment, not the marketing-site deploy.

**On our side:** 🟡 the static bundle builds cleanly and deterministically; the
build command and output directory above are correct and tested.

---

## What is NOT blocked

- The website **build** — green CI, 35 routes, passing tests. 🟡
- Content accuracy, SEO/meta, structured data, sitemap, robots, accessibility
  and analytics readiness — all in place. 🟡
- Local preview and browser verification — working. 🟡

## Explicitly out of scope here (do not perform from this environment)

- Creating or using Cloudflare credentials.
- Changing DNS for `offensor.com`.
- Changing the GitHub default branch.

These are founder actions. When they are done, deployment is a mechanical step
against a build that is already green.
