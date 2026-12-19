# OFFENSOR — Founder Operating Guide

**For:** Amit Thakur, Founder & CEO
**What this is:** a plain-language guide to running OFFENSOR from your web browser — signing in as the
owner of the whole platform, bringing on customers, managing users, and keeping an eye on the health of
the service. **You never need a terminal, a script, or any developer tool.** Anything technical, I handle.

> **Status: LIVE.** OFFENSOR is deployed and running at **`https://app.offensor.com`** (secure HTTPS).
> Transactional email is live and verified (invitations, activation, password recovery and security
> notices are delivered by real email from **`OFFENSOR <no-reply@offensor.com>`**). The temporary
> `*.fly.dev` address automatically redirects to `app.offensor.com`, so the branded address is the only
> one anyone needs. Everything below has been tested end to end against the live site.

---

## 1. The two kinds of login (important)

OFFENSOR has **two separate front doors**, deliberately isolated from each other:

1. **Founder / Super Admin — this is you.** You run the whole platform: create customer organizations,
   manage users across all of them, and watch platform health and audit logs.
   **Address:** `https://app.offensor.com/#/platform`
2. **Customer** — your customers and their teams. They only ever see **their own** organization's data.
   They can never reach the Super Admin area.
   **Address:** `https://app.offensor.com`

A Super Admin account **cannot** act as a customer, and a customer account **cannot** reach the Super
Admin area. This separation is enforced at the server and is covered by automated tests.

---

## 2. Signing in

### Your Super Admin sign-in (this is you)
![Super Admin sign-in](docs/founder-guide/03-superadmin-signin-desktop.png)

Go to **`https://app.offensor.com/#/platform`**, enter your email and password. If you have turned on
multi-factor authentication (recommended — see §3), you'll also enter a 6-digit code from your
authenticator app.

### The customer sign-in page (what your customers see)
![Customer sign-in — desktop](docs/founder-guide/01-customer-signin-desktop.png)

Customers go to **`https://app.offensor.com`**, enter their work email and password. "Activate your
account" is for someone opening an invitation for the first time; "Forgot password?" starts recovery.

### It works on phones too
![Customer sign-in — mobile](docs/founder-guide/02-customer-signin-mobile.png)

The whole console is responsive — you and your customers can use it on a phone or tablet.

---

## 3. Your Founder account & turning on MFA

Your Founder (Super Admin) account is already set up, with **no default password** — you chose your own,
so there is nothing for anyone to guess. You simply sign in at `https://app.offensor.com/#/platform`.

**Turn on multi-factor authentication (MFA) now, if you haven't.** From your Super Admin security
settings, choose to enable MFA, scan the shown QR code with an authenticator app (Google Authenticator,
Microsoft Authenticator, 1Password, etc.), and enter the 6-digit code to confirm. From then on, sign-in
asks for your password **and** a fresh code. OFFENSOR emails you a security notice whenever MFA is turned
on, so you'd know immediately if it were ever someone else.

---

## 4. Bringing on a customer (the core workflow)

This is the journey you'll do most. It is tested end to end and works by **real email**.

1. **Sign in** as Super Admin at `/#/platform`.
2. **Create the organization** — give it a name (e.g. "Acme Security Ltd") and a short slug. This becomes
   the customer's isolated space; no other customer can see into it.
3. **Add their first Owner** — add the customer's main contact as the organization **Owner**. You can set
   a starting password for them, or have them use "Forgot password?" to set their own.
4. **The Owner signs in** at `https://app.offensor.com` and runs their own organization — they invite
   their admins and team members, who each receive a real **invitation email** with an activation link.
   ![Activation page — desktop](docs/founder-guide/05-activate-desktop.png)
5. **The invited person activates** — they click the link in the email, set their own password, and
   (recommended) set up MFA. The link is **single-use** and **expires in 7 days**.
   ![Activation page — mobile](docs/founder-guide/06-activate-mobile.png)
6. **They're in** — a short first-run flow introduces their dashboard and the modules they have access to.

Email delivery is live and verified: invitations, activations, password-recovery links and security
notices are sent from `OFFENSOR <no-reply@offensor.com>` over the verified `offensor.com` domain.

---

## 5. Managing users and organizations

From the Super Admin area you can:
- **See every organization** and its status (active / suspended / closed) and user count.
- **Suspend or close** an organization (e.g. for non-payment) — people can't sign in while it's suspended;
  **closing is reversible and never deletes data.**
- **Manage users across all orgs:** change a person's role, disable an account, or **revoke all their
  sessions** immediately (forces re-login — use this if a laptop is lost).
- **Review access history** for a user.

Everything you do here is written to an **append-only audit log** that cannot be edited or deleted.

---

## 6. Password recovery (for customers)
![Recover access page](docs/founder-guide/04-recover-desktop.png)

If a customer forgets their password, they click **"Forgot password?"** on the sign-in page. OFFENSOR
emails them a **single-use recovery link that expires in one hour**. Using it lets them set a new password,
clears their old MFA (so a lost authenticator never locks them out), signs out any old sessions, and sends
them a "your password was changed" security notice.

---

## 7. Keeping an eye on platform health (all in the browser)

- **Is the service up?** Open **`https://app.offensor.com/api/health`** — it should show `ok`. A deeper
  check, **`https://app.offensor.com/api/health/ready`**, also confirms the database is reachable
  (`"status":"ready"`). You can bookmark both.
- **Infrastructure dashboard:** the Fly.io dashboard (in your browser) shows CPU, memory, request rate and
  the running machines, and lets you see logs. I'll point you to the exact page.
- **Email delivery:** the Resend dashboard (in your browser) shows every message sent and whether it was
  delivered, bounced, or opened.
- **Backups:** the database is backed up automatically and continuously — a full backup plus frequent
  incremental backups (verified running, roughly hourly). If we ever needed to, a backup can be restored
  into a fresh database. You don't run any of this; it's automatic, and I keep the restore procedure ready.

---

## 8. Common situations

| Situation | What to do |
|---|---|
| A customer didn't get their invitation | Check the Resend dashboard for delivery status (delivered / bounced). Re-send the invitation from the admin area; the old link can be revoked. |
| Someone forgot their password | They click "Forgot password?" on the sign-in page; a single-use recovery link is emailed (expires in 1 hour). |
| A device was lost / suspected compromise | In Super Admin, revoke that user's sessions. If it's an org-wide concern, suspend the organization. |
| You need to pause a customer (non-payment) | Set the organization status to **suspended**. Re-activate later with no data loss. |
| The site seems slow or down | Open `https://app.offensor.com/api/health/ready`. If it isn't `ready`, message me — I handle recovery and rollback. |

---

## 9. The golden rules (security)

- **Never share your Super Admin password.** Keep MFA turned on.
- **No one gets a "default" password** — every account sets its own via an invitation or recovery link.
- **The audit log is permanent** — it records who did what and cannot be altered.
- **Customer data is isolated** at the database level; one customer can never see another's data — by
  design and by test.
- **Secrets (keys, passwords) live only in the host's encrypted secret store**, never in code, email or chat.

---

*This guide reflects the live platform at `https://app.offensor.com`. If any screen looks different after a
future update, tell me and I'll refresh this guide and its screenshots.*
