# Offensor DarkWatch — External Exposure & Threat Intelligence

DarkWatch is Offensor's external threat-intelligence product: a continuously
monitored view of an organisation's exposure across the dark web, deep web,
leaked-credential corpora, ransomware leak sites, brand-abuse channels and
threat-actor chatter — assembled **only** from lawful, licensed intelligence
providers, and surfaced through a customer-ready workflow that answers six
questions:

1. **What is exposed?** (monitors + collected intelligence)
2. **Why does it matter?** (category, asset reference, provenance)
3. **How serious is it?** (severity = business impact, kept separate from
   confidence = reliability and verification = corroboration)
4. **What should we do?** (data-backed recommended actions, guided response)
5. **Is it resolved?** (cases with status + append-only accountability trail)
6. **Can we prove what we did?** (immutable case event log + audit records)

DarkWatch is one product inside the Offensor ecosystem, not a standalone silo:
it shares the same tenant model, RBAC/ABAC, audit log and console shell as
Engine, Proof, Forecast, Arena, Elite, Sovereign and Partners, and it is a
delegatable product in the Partners framework.

---

## Non-negotiable safety invariants

These are enforced in code and covered by tests — they are the difference
between a lawful intelligence product and a harmful one.

| Invariant | Where enforced |
|---|---|
| **No crawling of criminal marketplaces/forums.** DarkWatch integrates licensed providers; it ships no collector that scrapes illicit services. | Provider SDK: real adapters are descriptors that call a licensed API; the only built-in collector is the clearly-labelled simulated demo. |
| **No fabricated intelligence.** A provider that is not connected is shown as *not connected*; it never produces data. Demo data is flagged `simulated` everywhere. | `providerState.connectProvider` (real → `awaiting_credentials`, never `connected`); `runCollection` queries only `connected` providers; `simulated` boolean on every record + UI badges. |
| **No cleartext credentials, ever.** An indicator whose type names a secret (`password`, `api_key`, `private_key`, …) is refused at ingest. | `intel.sanitiseIndicators` throws on any `FORBIDDEN_INDICATOR_TYPE`. |
| **Never test/replay exposed credentials against customer or third-party systems.** DarkWatch stores minimal non-sensitive indicators and records response *intent* only; it executes nothing externally. | No active-testing code path exists; guided-response actions are append-only log entries. |
| **Severity ≠ confidence ≠ verification.** Business impact, reliability and corroboration are distinct fields and are never conflated. A provider claim is never auto-promoted to a confirmed breach. | Distinct columns in the data model and UI; `verification` capped at `provider_reported` for provider claims. |
| **Tenant isolation.** No organisation can see another's monitors, intelligence or cases. | Postgres RLS (ENABLE + FORCE) on all five DarkWatch tables; isolation tested directly. |
| **Personal monitoring requires consent.** Monitoring a named executive/employee requires a recorded consent acknowledgement before the monitor can be active. | `monitors.createMonitor` consent gate for `PERSONAL_MONITOR_KINDS`. |

---

## Data model (`@offensor/darkwatch`, migration `0014_darkwatch.sql`)

Five tenant-scoped tables, all with ENABLE + FORCE RLS:

- **`darkwatch_monitors`** — the approved entities an org watches (organisation
  name, domain, brand, email domain, executive, employee, supplier, IP range,
  keyword). Carries subscribed `categories`, `status` (active/paused) and
  `consent_ack`. Unique on `(org_id, kind, value)`.
- **`darkwatch_providers`** — per-tenant provider connection state
  (`not_connected` / `awaiting_credentials` / `connected` / `error` /
  `disabled`). Unique on `(org_id, provider_key)`.
- **`darkwatch_intel`** — the canonical, provenance-preserving intelligence
  store. Every record keeps category, record type, provider, source ref,
  severity, confidence, verification, data classification, minimal indicators,
  `simulated` flag, and first/last/detected timestamps. Deduped on
  `(org_id, provider_key, source_ref)` — a repeat collection refreshes
  last-seen rather than duplicating.
- **`darkwatch_cases`** — investigation cases grouping related intel, with
  status (open/investigating/contained/resolved/false_positive), severity,
  owner and linked `intel_ids`.
- **`darkwatch_case_events`** — the append-only accountability trail (GRANT
  SELECT, INSERT only + `deny_mutation()` trigger). Records every status change
  and guided-response action with actor and timestamp.

### Record taxonomy

`record_type` keeps claims, corroboration and inference distinct:
`exposure_alert`, `provider_claim`, `ioc`, `corroborated_incident`,
`analyst_conclusion`, `ai_inference`.

`category`: `dark_web_exposure`, `deep_web_intel`, `credential_exposure`,
`ransomware_leak`, `brand_protection`, `threat_actor`, `supply_chain`, `ioc`.

---

## Provider integration framework (the honest production boundary)

DarkWatch ships a **provider-adapter SDK** (`src/providers/sdk.ts`) with a
`DarkWebIntelProvider` interface (`descriptor` / `health` / `search`). The
catalogue (`registry.ts`) registers:

- **`simulated_demo`** — the only built-in source that produces data. It emits
  deterministic, clearly-labelled sample records across every category, with
  `simulated: true`, no forbidden indicators, and never a `confirmed`
  verification. It exists purely to demonstrate the workflow.
- **11 real licensed providers** as descriptors — Recorded Future, Flashpoint,
  DarkOwl, SpyCloud, Searchlight Cyber, KELA, Intel 471, Flare, Constella,
  SOCRadar and Have I Been Pwned. Each real adapter's `search()` throws
  `ProviderNotConnectedError` until licensed credentials exist. Connecting one
  records it as **`awaiting_credentials`** — never `connected`, never
  operational — which is the transparent production boundary the directive
  requires.

**External dependency:** real intelligence requires licensed provider
credentials + commercial agreements (owner: founder / commercial). Until then,
every real provider is correctly shown as not connected, and only simulated
demo data (clearly labelled) is available. No real adapter has been fabricated
as working.

---

## API (`services/api`)

All routes are `/darkwatch/*`, auth-gated, RBAC/ABAC-enforced, tenant-scoped
and audited:

| Method | Path | Action | Notes |
|---|---|---|---|
| GET | `/darkwatch/overview` | read | Data-backed dashboard projection |
| GET / POST | `/darkwatch/monitors` | read / create | Create gates personal-kind consent |
| POST | `/darkwatch/monitors/:id/status` | update | pause / resume |
| DELETE | `/darkwatch/monitors/:id` | update | |
| GET | `/darkwatch/providers` | read | Catalogue + this tenant's state |
| POST | `/darkwatch/providers/:key/connect` | **manage** | Admin/owner only |
| POST | `/darkwatch/providers/:key/disconnect` | **manage** | Admin/owner only |
| GET | `/darkwatch/providers/:key/health` | read | |
| POST | `/darkwatch/collect` | run | Queries only connected providers |
| GET | `/darkwatch/intel` | read | Redacted unless `darkwatch:read_sensitive` |
| GET | `/darkwatch/intel/:id` | read | Redacted as above |
| GET / POST | `/darkwatch/cases` | read / create | |
| GET | `/darkwatch/cases/:id` | read | Case + append-only events |
| POST | `/darkwatch/cases/:id/status` | update | |
| POST | `/darkwatch/cases/:id/response` | update | Append-only guided-response action |

**RBAC:** `darkwatch:*` for admin/owner; operator gets
read/create/update/run/read_sensitive but **not** manage (so operators cannot
connect providers); analyst gets read/create/update/read_sensitive; viewer gets
`darkwatch:read` only (and therefore the redacted view). `darkwatch:read_sensitive`
gates un-redacted sensitive intel; the API computes redaction server-side via
`can(roles, "darkwatch:read_sensitive")` and the client never receives hidden
indicators.

---

## Console (`apps/console`)

Four screens under the **DarkWatch** product, with progressive disclosure
(simple for an SMB owner, powerful for an enterprise analyst):

1. **Exposure dashboard** — tiles (monitors, connected sources, findings, open
   cases), severity bar, top exposures, data-backed recommended actions, and a
   category-provenance table. A prominent banner labels the whole view as
   demonstration data whenever the only connected source is the simulated demo.
2. **Monitoring** — add/pause/remove monitors (with the consent gate for named
   people), the full provider catalogue with honest connection states, and a
   one-click collection run.
3. **Intelligence** — filterable findings list with severity / confidence /
   verification as *separate* columns, and a detail drawer showing full
   provenance, minimal indicators (redacted when sensitive), and an "open
   investigation case" action.
4. **Cases & response** — case list and a detail drawer with status controls,
   a guided-response recorder, and the append-only accountability trail.

Visual review: all four screens captured at desktop (1440×900) and mobile
(390×844) — see `screenshots/console/21–24`.

---

## Ecosystem integration

- **Partners:** `darkwatch` is a delegatable product; a customer can grant a
  managed-security partner read access to DarkWatch under the same explicit,
  revocable, audited delegation model as Proof.
- **Shared spine:** same tenant model, RBAC/ABAC decision point, audit log and
  console shell as every other product.
- **Future (M9 Unified Command Centre):** DarkWatch exposure feeds a unified
  org-wide risk view; deeper cross-product correlation (e.g. an exposed
  credential tied to an Engine finding or a Proof evidence record) is planned
  there and is intentionally **not** claimed as done here.

---

## Status (honest)

- **Implemented & tested:** full data model + RLS; provider SDK + catalogue;
  monitors, provider state, intel ingest/list/redact, collection, cases +
  guided response, dashboard; 22 domain tests + 5 API integration tests, all
  passing; demo seed; desktop + mobile visual review.
- **Awaiting credentials (external dependency):** all 11 real licensed
  providers — the integration boundary exists and is transparent; no live
  intelligence until credentials + commercial agreements are supplied.
- **Deferred to later milestones:** AI-assisted correlation/summarisation of
  intelligence (M8.4 / M11, cited, no fabrication); deep cross-product attack-path
  correlation and the unified command-centre surface (M9); notification/alert
  delivery channels (email/webhook/SIEM) beyond in-app (M8.5+).

---

## Release record (M8.2)

- **Merged PR:** [#13](https://github.com/Amit030609/OFFENSOR/pull/13) → `main`
  (merge method: merge commit; no force-push; required CI green pre-merge).
- **Merge commit:** `cc7d22b` (M8.1 foundation shipped earlier in PR #12, merge
  `e2d7edd`).
- **Post-merge verification on `main`:**
  - typecheck + production build: clean.
  - Full suite: **359 tests** passing, 0 failures.
  - Migrations: all 14 apply cleanly on a fresh database; the upgraded database
    carries all five DarkWatch tables with `rowsecurity=true, force=true`.
  - Live API: overview / intel / providers / cases return correct data-backed
    responses; admin sees sensitive intel; providers report 1 connected
    (simulated demo) + 11 not-connected (honest).
  - Live tenant isolation: a second org (Aegis partner) sees 0 monitors / 0
    intel / 0 cases; unauthenticated requests return 401.
  - All four console screens re-captured on `main`, desktop + mobile.
- **Production-readiness assessment:** the **DarkWatch product foundation** is
  release-ready — functional, tested, isolated, honest. It is **not** a live
  intelligence feed: real licensed-provider integrations remain an external
  dependency (credentials + commercial agreements) and are transparently shown
  as not connected until then. No live customer intelligence is produced today;
  only clearly-labelled simulated demonstration data.
- **Known limitation:** the top-nav product switcher truncates the 12th product
  label at 1440px; a redesigned global navigation is planned for M9.
