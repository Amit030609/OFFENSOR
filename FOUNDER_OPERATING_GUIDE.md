# OFFENSOR — Founder Operating Guide

**For:** Amit Thakur, Founder & CEO
**What this is:** a plain-language guide to running OFFENSOR day to day — signing in as the owner of the
whole platform, bringing on customers, managing users, and keeping an eye on the health of the service.
No code required.

> **Status note (read once):** The platform is **built and fully tested end to end**. Your permanent public
> address will be **`https://app.offensor.com`** once the few account steps in
> `docs/OPS4_FOUNDER_ACTION_LIST.md` are done (Fly.io account, database, Resend email, DNS). Until then,
> everywhere this guide says `https://app.offensor.com`, the same screens run locally at
> `http://localhost:8088`. The screenshots below are from the verified production build. I will replace the
> address notes and add live screenshots the moment we deploy.

---

## 1. The two kinds of login (important)

OFFENSOR has **two separate front doors**, and they are deliberately isolated from each other:

1. **Founder / Super Admin** — *you.* You run the whole platform: create customer organizations, manage
   users across all of them, watch platform health and audit logs.
   **Address:** `https://app.offensor.com/#/platform`
2. **Customer** — your customers and their team members. They only ever see **their own** organization's
   data. They can never reach the Super Admin area, and you using the Super Admin area never silently
   enters their data.

A Super Admin account **cannot** be used as a customer, and a customer account **cannot** reach the
Super Admin area. This separation is tested and enforced.

---

## 2. Signing in

### The customer sign-in page (what your customers see)
![Customer sign-in](screenshots/ops4/01-console-signin-desktop.png)

Address: `https://app.offensor.com`. Customers enter their work email and password. "Activate your
account" is for someone opening an invitation for the first time; "Forgot password?" starts recovery.

### Your Super Admin sign-in
![Super Admin sign-in](screenshots/ops4/02-superadmin-signin-desktop.png)

Address: `https://app.offensor.com/#/platform`. This is where **you** sign in to run the platform.

### It works on phones too
![Mobile sign-in](screenshots/ops4/03-console-signin-mobile.png)

The console is responsive — you and your customers can use it on a phone.

---

## 3. Your first-ever login (one time only)

Your Founder account is created once, securely, with **no default password** (so there is nothing for an
attacker to guess). The one-time steps are in `docs/OPS4_RUNBOOK.md` §7. In short:

1. A single-use **bootstrap token** is generated on the server and shown once.
2. You use it to set your own email, a strong password (12+ characters) and your name.
3. The token is then dead forever. After that you just sign in normally at `/#/platform`.

**Turn on MFA (multi-factor) immediately** from your security settings — it adds a code from an
authenticator app on top of your password. The platform supports it and I recommend you require it.

---

## 4. Bringing on a customer (the core workflow)

This is the journey you will do most. It has been tested end to end.

1. **Sign in** as Super Admin at `/#/platform`.
2. **Create the organization** — give it a name (e.g. "Acme Security Ltd") and a short slug. This is the
   customer's isolated space; no other customer can see it.
3. **Provision their first owner** — add the customer's main contact as the organization **Owner** with a
   starting password, *or* have the owner invite their own team from inside.
4. **The owner signs in** at `https://app.offensor.com` and runs their organization: they invite admins
   and users, who each get an **invitation email** with an activation link.
5. **The invited person activates** — clicks the link, sets their own password, and (recommended) sets up
   MFA. The link is **single-use** and **expires in 7 days**.
6. **They onboard** — a guided first-run flow walks them through their dashboard and modules.

When email is live (Resend), steps 4–5 happen by real email. Before that, the activation link is shown to
the inviting admin on screen and logged on the server, so the journey still works — it just isn't emailed
yet. **I will not report email as "delivering" until a real message is actually received.**

---

## 5. Managing users and organizations

From the Super Admin area you can:
- **See every organization** and its status (active / suspended / closed).
- **Suspend or close** an organization (e.g. non-payment) — its users can't sign in while suspended.
- **Manage users across all orgs:** change a person's role, disable an account, or **revoke all their
  sessions** immediately (forces re-login — use this if a laptop is lost).
- **Review access history** for a user.

Everything you do here is written to an **append-only audit log** that cannot be edited or deleted.

---

## 6. Keeping an eye on health

- **Is the service up?** Open `https://app.offensor.com/api/health` — it should say OK. A deeper check,
  `https://app.offensor.com/api/health/ready`, also confirms the database is reachable.
- **Dashboards:** the Fly.io dashboard shows CPU, memory and request rate. (`flyctl dashboard`, or the
  web console — I'll show you where after deploy.)
- **Logs:** every request is logged with its result and timing. I can pull these for you, or wire up
  alerts.
- **Backups:** the database is snapshotted daily by the host. We also keep a tested restore procedure
  (`docs/OPS4_RUNBOOK.md` §10–11) so a backup is proven to actually restore, not just exist.

---

## 7. Common situations

| Situation | What to do |
|---|---|
| A customer didn't get their invitation | Check the Resend dashboard (delivery status). Re-send the invitation from the admin area; the old link can be revoked. |
| Someone forgot their password | They click "Forgot password?" on the sign-in page; a single-use recovery link is emailed (expires in 1 hour). |
| A device was lost / suspected compromise | In Super Admin, revoke that user's sessions. If it's an org-wide concern, suspend the org. |
| You need to stop a customer (non-payment) | Set the organization status to "suspended". Re-activate later with no data loss. |
| The site seems down | Check `/api/health/ready`. If it's failing, see `docs/OPS4_RUNBOOK.md` §6 and §9 (rollback). |
| You deployed a bad change | Roll back to the previous version instantly — `docs/OPS4_RUNBOOK.md` §9. Data is safe. |

---

## 8. The golden rules (security)

- **Never share your Super Admin password.** Turn on MFA.
- **No one gets a "default" password** — every account sets its own via an invitation or recovery link.
- **The audit log is permanent** — it records who did what, and cannot be altered.
- **Customer data is isolated** at the database level; one customer cannot see another's data, by design
  and by test.
- **Secrets (keys, passwords) live only in the host's secret store**, never in the code or in chat.

---

## 9. Where the details live
- Exact deploy / rollback / backup commands: `docs/OPS4_RUNBOOK.md`
- What the platform is made of and why: `docs/OPS4_PRODUCTION_ARCHITECTURE.md`
- Monthly cost: `docs/OPS4_COST_ESTIMATE.md`
- The account steps that need you: `docs/OPS4_FOUNDER_ACTION_LIST.md`

*This guide will be updated with your live `app.offensor.com` links and fresh screenshots the moment the
platform is deployed to your Fly.io account.*
