# OFFENSOR — Production Hosting Cost Estimate (OPS-4)

**Prepared for:** Amit Thakur, Founder & CEO
**Stack decided:** Managed PaaS — **Fly.io** (compute + Managed Postgres) + **Resend** (email)
**Status:** Estimate only. **Nothing has been purchased or provisioned on your accounts.**
**Prices verified:** December 2026 from vendor pages (links at bottom). Treat as *list prices*; the live
vendor dashboards are authoritative at purchase time. Fly bills by the second for compute, so a machine
that is stopped costs nothing for that period.

---

## 1. The two options, side by side

| Line item | **A. Lean launch** (pilot / first customers) | **B. Recommended production** |
|---|---|---|
| App compute (Fly Machine, `shared-cpu-1x`, 512 MB) | 1 machine, always on — **$3.69** | 2 machines (zero-downtime deploys, resilience) — **$7.38** |
| Managed Postgres | **Developer** (Shared-1x, 256 MB, single node) — **$4.00** | **Basic** (Shared-2x, 1 GB) — **$38.00** |
| Postgres storage (beyond plan) | included — **$0** | ~3 GB @ $0.28/GB — **~$0.84** |
| Outbound bandwidth | light at launch — **~$0–1** | **~$1–2** |
| Email (Resend) | Free tier, 3,000/mo, 100/day — **$0** | Free tier until volume grows, then **$20** (Pro, 50k/mo) |
| HTTPS / TLS certificates (Fly managed) | **$0** | **$0** |
| Metrics & dashboards (Fly managed Grafana) | **$0** | **$0** |
| Error reporting (Sentry free tier, optional) | **$0** | **$0** (free) → paid only at scale |
| Domain `app.offensor.com` (you already own `offensor.com`) | **$0** | **$0** |
| **Estimated monthly total** | **≈ $8 / month** | **≈ $47 / month** (≈ $67 once on Resend Pro) |

A $5/month usage credit is reported for personal Fly organizations, which would offset part of Option A.
I have **not** assumed it in the totals above (it may not apply to an organization/business account).

---

## 2. What you get for each

**Option A — Lean launch (~$8/mo).** Enough to put OFFENSOR on a permanent public URL with HTTPS and
run your first real customers and your own founder operations. Honest limitation: the Developer Postgres
is a **single 256 MB node** — fine for a pilot and low traffic, but it is not highly available and will
need an upgrade before meaningful scale. Upgrading the database later is a plan change in the Fly
dashboard, not a migration you have to rebuild.

**Option B — Recommended production (~$47/mo).** Two app machines so a deploy or a machine failure does
not take the platform down, and a 1 GB Postgres with room for multiple customer orgs and their data.
This is the configuration I recommend once you have paying customers depending on uptime.

Both options run the **identical** container and database schema. You can start on A and move to B by
changing two plan settings — no code change, no redeploy of the app image.

---

## 3. One-time / usage costs that are NOT monthly hosting

- **Resend** needs a verified sending domain (e.g. `offensor.com` or `mail.offensor.com`). Verification is
  free; it is DNS records you add, not a purchase.
- **Fly.io** requires a payment method on file even while usage is within a credit. Adding the card is
  free; you are billed only for what runs.
- No per-seat, per-user or per-customer-org fees exist in this stack. Adding customer organizations costs
  nothing beyond the database/compute they actually consume.

---

## 4. Recommendation

Launch on **Option A (~$8/mo)** to get live immediately and prove the end-to-end customer journey with
real email delivery, then switch the database and add the second app machine to reach **Option B** the
week you onboard a customer who depends on uptime. I will not provision anything until you approve a
specific option and provide the account access listed in `OPS4_FOUNDER_ACTION_LIST.md`.

---

### Sources (verified Dec 2026)
- [Fly.io Resource Pricing](https://fly.io/docs/about/pricing/)
- [Fly.io Managed Postgres plans](https://docs.fly.io/postgres)
- [Fly.io — Highly Available Managed Postgres changelog](https://fly.io/changelog/highly-available-managed-postgres-for-4-a-month/)
- [Resend Pricing](https://resend.com/pricing)

*Figures are list prices at the date above and may change; confirm on the vendor dashboards before purchase.*
