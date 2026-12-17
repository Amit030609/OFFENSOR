# Offensor Command Centre (M9)

> **Status:** ✅ Shipped. M9.1–M9.4 merged to `main` and post-merge-verified (backend, API, console).
> **Last updated:** 2026-12-17

## 1. Purpose

The Command Centre is Offensor's **unified security experience** — a single place that brings
together every product (Engine, Arena, Forecast, Proof, Elite, Sovereign, Labs, Partners, Trust
Centre, Compliance Hub, DarkWatch) into one coherent organisation-wide view.

It is **not another dashboard** and **not a new product silo**. It is a composition layer:

- It **reuses** each product's own read model — the numbers on the Command Centre always match
  the numbers on the owning product's own screen.
- It **duplicates no business logic** and **invents no data**. Where a product has no data, the
  Command Centre says so honestly (`no_data`) rather than showing a reassuring green zero.
- It must feel **simple enough for an SMB owner** (one clear posture, the few things that need
  attention) and **powerful enough for an enterprise CISO** (consolidated findings, risk
  prioritisation, cross-product search, evidence/assurance visibility), via a role-aware
  executive/technical experience.

### Design principles (binding)

1. **Single source of truth.** Computed values come from the product that owns them.
2. **Honest states.** `no_data` / `insufficient_data` are first-class, never faked.
3. **Demo vs real.** Simulated intelligence (DarkWatch demo feed) is always flagged; it can never
   be mistaken for licensed real intelligence.
4. **Tenant isolation is absolute.** Every read runs under Postgres RLS via `withTenant`; nothing
   crosses an organisation boundary. Multi-organisation (partner) access is explicit and scoped.
5. **Explainability.** Any ranking or score the Command Centre shows exposes the factors behind it.

## 2. Architecture

```
┌─────────────────────────────────────────────────────────────┐
│  apps/console — Command Centre screens (M9.4)                 │
│  Overview · Findings · Risk · Search · Remediation · Alerts   │
└───────────────┬───────────────────────────────────────────────┘
                │ typed api.ts client
┌───────────────▼───────────────────────────────────────────────┐
│  services/api — /command/* routes (M9.3)                      │
│  RBAC + ABAC + audit; role-aware (exec / technical)           │
└───────────────┬───────────────────────────────────────────────┘
                │
┌───────────────▼───────────────┐   ┌───────────────────────────┐
│ @offensor/command (M9.1) ✅    │   │ command_notifications +   │
│ read-only aggregation:        │   │ remediation_items (M9.2)  │
│ orgPosture · consolidated-    │   │ persisted, append-only    │
│ Findings · riskPrioritisation │   │ status events, RLS        │
│ · crossProductSearch          │   └───────────────────────────┘
└───────────────┬───────────────┘
                │ reuses each product's own read model (no duplication)
   proof · arena · compliance · trust · sovereign · darkwatch · (rollups for engine/elite/labs/partners/forecast)
```

## 3. Milestones, acceptance criteria & dependency map

### M9.1 — Aggregation backend (`@offensor/command`) — ✅ SHIPPED

**Merged:** PR #15 → `main` merge commit `225174e` (feature commit `7cb7521`).
**Depends on:** all product read models (already on `main`).

Delivered:
- `orgPosture(ctx)` — 11 per-product panels from each product's own read model + count rollups;
  honest `no_data`; composite overall posture; consolidated open exposure by severity.
- `consolidatedFindings(ctx, filter?)` — Proof evidence + DarkWatch intel unified (the two sources
  with real record-level severity); product/severity rollups; `simulatedOnly` flag.
- `riskPrioritisation(ctx, limit?)` — transparent score `severity × proven × recency ×
  real-vs-simulated`, open/in-progress only, per-item `factors`.
- `crossProductSearch(ctx, query)` — RLS-scoped search across evidence, DarkWatch intel, Labs
  advisories, Elite engagements, with deep links.

**Acceptance (met):** typecheck ✅ · build ✅ · 5 package tests (aggregation correctness, honest
empty states, risk ranking, cross-product search, cross-tenant isolation) ✅ · full suite **364
passing, 0 failures** pre- and post-merge on `main` ✅.

**Verified limitation / scope:** read-only; no persistence, API or UI yet (below). Consolidated
severity is drawn only from sources that carry real record-level severity (Proof, DarkWatch);
compliance control coverage is reported in its posture panel, not fabricated into a severity.

---

### M9.2 — Notifications + remediation tracking (persisted) — ✅ IMPLEMENTED (backend)

**Depends on:** M9.1. **Blocks:** M9.3 (API surfaces these), M9.4 (UI renders them).

Delivered (domain + schema; API in M9.3, UI in M9.4):
- Migration `0015_command.sql` — `command_notifications`, `remediation_items`, `remediation_events`
  (the last **append-only**, `deny_mutation`); all three `ENABLE` + `FORCE` RLS, org-scoped.
- `syncNotifications` derives notifications from **real state only** (open high/critical
  consolidated findings, open DarkWatch cases, declining Arena posture, overdue remediations) and
  upserts idempotently (dedup on kind + source); `listNotifications`, `markNotificationRead`,
  `markAllNotificationsRead`.
- `createRemediation` (idempotent per source finding), `updateRemediationStatus` (append-only
  history + audit), `listRemediation` (board + overdue), `remediationDetail`.

**Verified:** 9 package tests (notifications raised only from real events + idempotent + read
state preserved; remediation lifecycle with ordered append-only history; DB-layer append-only
enforced; invalid source rejected; tenant isolation for both) ✅. Migration applies on a **clean**
DB (all 15 in order) **and** an **upgraded** DB; RLS forced on all three tables verified via
`pg_class`. Full suite **373 passing, 0 failures**.

Scope:
- New migration `0015_command.sql`:
  - `command_notifications` — generated from **real events only** (new critical/high finding, new
    DarkWatch case, posture decline, authorisation expiry). Columns incl. `org_id`, `kind`,
    `severity`, `source_product`, `source_ref`, `title`, `body`, `read_at`, `created_at`.
  - `remediation_items` — a tracked item linked to a consolidated finding (`source_product`,
    `source_ref`), with `status` (open/in_progress/blocked/resolved/accepted), `owner_user_id`,
    `due_at`.
  - `remediation_events` — **append-only** status history (GRANT SELECT, INSERT + `deny_mutation`
    trigger), for audit integrity.
  - All tables `ENABLE` + `FORCE` RLS, org-scoped `USING`/`WITH CHECK`.
- Domain functions in `@offensor/command`: list/mark-read notifications; create/list/update
  remediation items; record remediation status events (append-only).

**Acceptance:** migration applies cleanly on fresh **and** upgraded DB; RLS forced on all three
tables verified via `pg_class`; append-only enforced (UPDATE/DELETE on `remediation_events`
rejected); notifications are only ever created from a real underlying record (test asserts none are
fabricated for an empty org); tenant isolation test; full suite green.

---

### M9.3 — Command Centre API (`/command/*`) — ✅ IMPLEMENTED

**Depends on:** M9.1, M9.2. **Blocks:** M9.4.

Delivered — 13 routes under `/command/*`, every one `requireAuth` + `authorize(...)` (RBAC+ABAC):
`GET /command/overview?view=` (role-aware executive/technical hint; same tenant-scoped data either
way), `GET /command/findings` (filterable), `GET /command/risk`, `GET /command/search?q=`,
`GET /command/notifications` + `POST .../sync` + `POST .../read-all` + `POST .../:id/read`,
`GET /command/remediation` + `POST /command/remediation` + `GET .../:id` + `POST .../:id/status`.
New `command:*` RBAC permissions: read for every role down to `viewer`; `create`/`update`
(remediation + notification sync) for operator and above. A `commandResource(orgId)` is scoped by
the existing `deny-cross-tenant` ABAC baseline.

**Verified:** 7 API tests against the real HTTP server + DB — unauthenticated → 401; honest empty
posture; full overview→findings→risk→search→notifications→remediation journey on real seeded data;
role-aware view default + query override; RBAC (viewer read-only, operator can track); invalid
remediation source → 400; tenant isolation. Full suite **380 passing, 0 failures**.

Routes (all `requireAuth`, RBAC + ABAC + audit):
- `GET /command/overview?view=executive|technical` — role-aware `orgPosture` projection.
- `GET /command/findings` — `consolidatedFindings` with filter (product/severity/status/simulated).
- `GET /command/risk` — `riskPrioritisation`.
- `GET /command/search?q=` — `crossProductSearch`.
- `GET /command/notifications`, `POST /command/notifications/:id/read`.
- `GET /command/remediation`, `POST /command/remediation`, `POST /command/remediation/:id/status`.

RBAC: new `command:*` permissions. Read for all roles down to `viewer`; remediation
create/update for operator+; executive vs technical view gated by role/claim, not by hiding data
the role may not see (that stays server-enforced).

**Acceptance:** API test suite covering the full journey, role-aware overview, RBAC denials
(e.g. viewer cannot create remediation = 403), tenant isolation, and that sensitive DarkWatch
intel stays redacted through the Command Centre exactly as through `/darkwatch/*`. Unauthenticated
= 401. Full suite green.

---

### M9.4 — Command Centre console + demo seed + browser review — ✅ SHIPPED

**Merged:** PR #19 → `main` merge commit `6191338`. Post-merge verified on `main`: typecheck +
build clean, full suite **380 passing, 0 failures**.

**Depends on:** M9.3.

Delivered — the Command Centre is now the console's landing experience (top-nav "Command Centre",
route `#/`) with six screens, all wired to the M9.3 API:
- **Overview** with an **Executive ⇄ Technical** toggle — executives get the overall posture gauge,
  consolidated exposure, "needs attention" and top risks; technical users get every product panel
  with its real metrics and honest `no_data` states.
- **Findings** (filterable consolidated list), **Risk prioritisation** (ranked, with the explainable
  factors shown), **Search** (cross-product), **Remediation** (status-column board + append-only
  history drawer + create/advance), **Alerts** (real-event notifications, sync, mark read,
  simulated data flagged).
- Demo seed extends Meridian: reconciles alerts (7 raised from real findings/cases) and opens a
  tracked remediation item — no new fabricated data.

**Verified (live browser review, desktop + mobile):** every screen rendered against the running
API on real seeded data — executive overview (posture gauge, 18 open findings by severity, top
risks), remediation board (seeded item in progress), alerts (7 real alerts, DarkWatch ones flagged
"simulated"), and a fully responsive mobile layout. Typecheck + production build clean; full suite
**380 passing, 0 failures**. Captures 25–30 (desktop + mobile) in `screenshots/console/`.

Scope (apps/console):
- **Overview** with an **executive ⇄ technical** toggle: executive = one posture, top risks, what
  needs a decision; technical = full panels, consolidated findings, coverage.
- **Consolidated findings** screen (filter, deep-link to owning product).
- **Risk prioritisation** screen (ranked, with the explainable factors visible).
- **Cross-product search** (global).
- **Remediation board** (status columns, append-only history).
- **Notifications centre**.
- **Evidence / assurance visibility** (links into Proof + Trust Centre).
- Top-level nav entry; redesign the product switcher so the 12th product no longer truncates.
- Demo seed extends the existing Meridian org (no new fake intelligence; reuse seeded data).
- Desktop + mobile browser capture of every screen; verify loading / empty / error states, and
  that simulated data is labelled.

**Acceptance:** every screen renders against a live API on real seeded data; RBAC per role in the
UI; desktop + mobile; empty/loading/error states verified; **integrated application reviewed**, not
merely built. Full suite green; CI green; post-merge verification on `main`.

## 4. Dependency map (summary)

```
product read models (main) ──▶ M9.1 ✅ ──▶ M9.2 ──▶ M9.3 ──▶ M9.4
                                   └──────────────▶ M9.3 (uses M9.1 directly too)
```

Each milestone ships as its own reviewable PR off `main`, CI-green, merged only after independent
post-merge verification of the integrated application.

## 5. External dependencies (not blockers for M9 build)

- **Licensed DarkWatch intelligence feeds** — Command Centre surfaces DarkWatch data as-is; real
  (non-simulated) intel requires commercial provider credentials/agreements. Simulated demo data
  remains clearly flagged until then.
- **Default branch** — repository default branch should be switched to `main` in GitHub Settings by
  the founder (proxy cannot write repo settings).
