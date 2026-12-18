# OPS-3 — Progress Report (Customer Portal & Onboarding)

**Date:** 2026-12-18
**Programme:** OPS-3 — Complete customer portal & onboarding experience
**Author:** Claude Code (for Amit, Founder & CEO)

This is an honest status report. It distinguishes what is **implemented and
tested**, what is **verified in a browser**, what is **policy/awaiting
credentials**, and what is **still to do**. It does not round anything up.

---

## Headline

The complete **customer account lifecycle** and **guided onboarding** are built,
tested, and browser-verified end to end against an isolated test tenant. The
founder acceptance journey — create customer → invite admin → customer
independently activates, logs in, onboards and uses OFFENSOR — **passes in the
dev container (22/22 browser checks, desktop + mobile)**.

It is **not yet running in production** and does **not yet send email**. Those
are the two honest gaps, both documented with exact required actions.

---

## Completed and verified

### OPS-3a — Customer lifecycle backend (merged to `main`)
- Three control-plane tables (`user_mfa`, `user_invitations`, `user_recovery`),
  isolated at the grant boundary (revoked from the app role; matched by token
  hash on the owner role), mirroring the platform tables.
- Invitations: single-use, 7-day expiry, supersede-on-reissue, refuse existing
  members, **never create a platform admin** (no privilege escalation).
- MFA (TOTP) enforced at login; self-service enrol/confirm/disable.
- Recovery: single-use token resets password, **clears MFA and revokes
  sessions**.
- Rate limiting on public token-redeem and recovery endpoints.
- **Tests:** iam +12, api +7; full backend suite green. Tenant isolation,
  no-escalation, single-use, expiry, and separation all covered by automated
  tests.

### OPS-3b — Customer auth + onboarding in the console (this PR)
- **Invitation acceptance / activation** (`#/accept`): invitee sets their own
  password and is signed straight into onboarding.
- **Login with MFA** step; **password recovery** screen (`#/recover`);
  **self-service account security** (`#/account/security`).
- **Session expiry**: a 401 clears the session and returns the user to sign-in
  with an explicit notice.
- **Guided onboarding** (`#/welcome`): resumable checklist whose completion is
  derived from **live tenant data**, each step linking to the real tool.
- **Admin invitations UI**: create activation-link invitations (no password
  handling) or add a member directly; list + revoke.
- Customer auth is kept **wholly separate** from the Founder Super Admin console.
- **Tests:** console unit tests extended to 21 passing; full monorepo suite
  **680 tests green across 29 packages**; build + typecheck clean.
- **Browser E2E:** `scripts/ops3-verify.cjs` drives the whole journey against an
  isolated test tenant — **22/22 checks pass on desktop (1440×900) and mobile
  (390×844)**. Screenshots committed as evidence.

**Security checks that actually ran (not assertions):**
- Customer bearer token is **rejected (HTTP 401) by `/platform/*`** — Super
  Admin separation holds.
- Tampered session token → bounced to sign-in with expiry notice.
- Invitation accept creates **only** a tenant membership; zero platform admins.
- Recovery invalidates MFA and old sessions.

---

## Remaining work

| Item | Status | Realistic estimate |
|------|--------|--------------------|
| Email delivery for invitations + recovery (self-service) | 🔴 blocked on email provider + verified domain | ~1–2 days once a provider (B5) and DNS are available |
| Production deployment of API + Postgres + console | 🔴 blocked on hosting, DB, domain, secrets | ~1 day of mechanical work once Section B accounts exist |
| Live founder acceptance test on production URL | ⏸ depends on the two above | hours, once deployed |
| OPS-5: deployment packaging + FOUNDER_OPERATING_GUIDE | 🟡 next on our side | ~1–2 days |
| OPS-6: full E2E verification on production | ⏸ after deploy | ~0.5 day |

Nothing above is hidden behind a "done". The checklist in
`docs/PRODUCTION_INSTALLATION_CHECKLIST.md` enumerates every external account,
credential, DNS record and approval required, and who must provide it.

---

## Blockers (need the founder / someone with account access)

1. **Email provider** (e.g. Postmark/SendGrid/SES) + a verified sending domain.
   Until then, invitation and recovery **links are shown once in-app / via an
   operator CLI** — honestly labelled as such in the UI. A generated token is
   **not** a delivered email, and we do not claim otherwise.
2. **Production hosting + managed Postgres + domain/DNS + secret store** — see
   the checklist. None of these can or should be created from the dev container.
3. **GitHub default branch → `main`** (founder, repo admin) — outstanding
   founder action, unchanged.
4. **Cloudflare credentials + DNS** (website) — outstanding founder action,
   unchanged.

Items 3 and 4 remain explicitly out of scope for automated action, as directed.

---

## What a customer can do today (in the dev container)

Receive an invitation link → activate their own account by setting their own
password → be signed in → complete guided onboarding → use every product module
→ manage their own team and invitations → enrol MFA → recover access → all
within strict tenant isolation, and with no ability to become a platform Super
Admin. This is real, connected behaviour against a real database — verified in a
browser — not a static mockup.

What is **not** real yet: production hosting and automated email delivery. Both
are documented with the exact steps to close them.
