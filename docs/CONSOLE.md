# Offensor Unified Console (`apps/console`)

The single, premium operator surface for the Offensor platform. One application
shell presents every shipped product — **Proof**, **Engine**, **Arena**,
**Forecast**, **Compliance Hub**, **Trust Centre**, **Elite**, **Labs**, **Sovereign**
and **Partners** — against the real backend, with forthcoming products shown as
explicitly disabled "coming soon" entries so the portfolio is complete and
honest.

## What it is

- **Stack:** React 18 + Vite 5, a dependency-free hash router, and a single
  typed API client. No UI framework, no component library — the look comes
  entirely from `@offensor/design-system` tokens (`--ofs-*`) and primitives
  (`ofs-*`), extended by a thin console layer (`cx-*`) that invents no new
  colours or fonts.
- **Shell:** obsidian top bar with the real Offensor mark, a product switcher,
  a contextual left sidebar per product, org/user chips, a skip link, and
  full keyboard-focus + reduced-motion + responsive (desktop → mobile) support.
- **Data path:** `src/api.ts` is the only way the UI reaches data. Every call
  goes through the `/api` gateway, which enforces auth → RBAC/ABAC → tenant
  isolation → audit. The browser never sees a private key — only signed
  records, public keys and server-computed projections.

## Screens

| Route | Screen | Backing data |
|---|---|---|
| `#/` | Command-centre overview | Proof score, Arena trend, Forecast tier, recent runs |
| `#/engine/scopes` | Authorisation scopes | create / approve / revoke scopes |
| `#/engine/runs` | Assessment runs | create + execute safe runs |
| `#/engine/runs/:id` | Run detail | pipeline steps (incl. **gated** steps), evidence produced |
| `#/arena/posture` | Posture & benchmark | snapshots, trend, honest cohort benchmark |
| `#/arena/campaigns` | Campaigns | create / close campaigns |
| `#/forecast` | Posture forecast | labelled projections + exposure outlook |
| `#/proof/evidence` | Evidence ledger | signed records, filters |
| `#/proof/evidence/:id` | Evidence detail | server-side signature verification |
| `#/proof/score` | Offensor Score | score breakdown, freshness, signing key |
| `#/compliance/frameworks` | Compliance Hub | adopt frameworks, assign control owners, evidence-backed coverage/gaps, immutable assessments |
| `#/trust/centre` | Trust Centre | trust profile, authorisations (from Engine), immutable risk acceptances, assurance documents |
| `#/elite/engagements` | Elite — engagements | create engagements, link authorised Engine scopes |
| `#/elite/engagements/:id` | Engagement detail | live Engine/Proof rollup, lifecycle, milestones, deliverables |
| `#/labs/advisories` | Labs — advisory library | stat tiles, status/category/domain filters, draft advisories |
| `#/labs/advisories/:id` | Advisory detail | publish lifecycle, domains/tags/references, grounded evidence links |
| `#/sovereign` | Sovereign — residency & deployment | residency profile, data-processing inventory, subprocessor registry, honest posture, rendered deployment config |
| `#/partners` | Partners — customer portfolio (partner view) | consent-scoped portfolio cards, anonymised benchmark (min cohort 3), link request, delegated-evidence drill-down |
| `#/partners/access` | Partners — access management (customer view) | approve/reject/revoke partner links with portfolio-scope chooser, grant/revoke delegations, immutable cross-tenant access history |

## Honesty guarantees (enforced in the UI)

- **No fabricated metrics.** Gauges, severity bars, sparklines and trends are
  computed only from signed evidence and captured snapshots.
- **No dead buttons / fake responses.** Every action calls the real API and
  surfaces the real result (or a real error) via a toast.
- **Demo data is labelled.** Seeded sample data carries a `(Demo)` suffix.
- **Gated capability stays gated.** The live-exploitation module is shown as a
  `Gated` pipeline step and is never executed.
- **Forecasts are scenarios.** Projections render their assumption, confidence
  and disclaimer; the exposure outlook states it does not predict a breach.
- **Benchmarks are cohort-gated.** Below the minimum cohort the UI says so and
  never shows a manufactured industry average.

## Running it locally

```bash
# 1. Postgres must be running and migrated
node packages/data/dist/cli/migrate.js

# 2. Seed clearly-labelled demo data (Meridian Financial) — includes a full
#    Engine run → Proof evidence → Arena snapshots → Forecast slice
node scripts/demo-seed.mjs

# 3. API gateway on :8080
PORT=8080 node --env-file-if-exists=.env services/api/dist/main.js

# 4. Console on :4174 (proxies /api → :8080)
OFFENSOR_API_URL=http://127.0.0.1:8080 pnpm --filter @offensor/console exec vite preview --port 4174 --strictPort
```

Demo login: `security.lead@meridian-demo.offensor.com` / `proof-demo-password-2026`.

## Tests & review

- `pnpm --filter @offensor/console test` — smoke tests for the formatting
  helpers, session persistence and the data-backed presentational components
  (rendered to static markup; no DOM dependency).
- `pnpm --filter @offensor/console typecheck && pnpm --filter @offensor/console build`
- `node scripts/console-capture.cjs` — Playwright visual review: logs in
  through the real UI and screenshots every screen at desktop and mobile widths
  into `screenshots/console/`.
