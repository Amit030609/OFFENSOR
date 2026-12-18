# Offensor Exposure — CTEM + External Attack Surface Management (M10)

Continuous Threat Exposure Management (CTEM) and External Attack Surface
Management (EASM) for Offensor. The capability helps a customer continuously
**discover**, **prioritise**, **validate**, **mobilise** and **verify** their
real external cyber exposure — and then **reassess** it — without ever
fabricating risk or scanning infrastructure the customer has not proven it
controls.

- **Package:** `@offensor/exposure`
- **API:** `/exposure/*` on the gateway (`@offensor/api`)
- **Console:** the **Exposure (CTEM)** product (`apps/console`)
- **Migrations:** `0021_exposure.sql`, `0022_exposure_remediation.sql`

---

## 1. Design principles (honesty by construction)

Offensor Exposure is deliberately **epistemically honest**. These invariants
are enforced in the domain layer and covered by its tests — they are not UI
copy:

1. **Authorisation gate.** Discovery is **refused** unless the organisation
   holds a **verified** scope authorisation for the target. No verified scope,
   no discovery. This is how the platform guarantees it never scans third-party
   infrastructure.
2. **No faked verification.** This codebase performs no external network checks.
   A token method (DNS TXT / HTTP file / meta tag) issues a token and stays
   `pending` until a real external verifier confirms it — the code refuses to
   fake a DNS lookup. Only `manual_attestation` (an explicit, recorded human
   authorisation) and a genuine `integration` can reach `verified` here.
3. **Real sources are never "connected" without credentials.** The only source
   that runs here is the built-in `simulated_demo`; every real source descriptor
   (Censys, Shodan, Certificate Transparency, cloud inventory) connects to
   `awaiting_credentials`, never `connected`.
4. **No fabricated exploitability.** The exploit scoring factor rewards only an
   evidence-backed KEV flag; nothing invents exploitability, attack paths or
   threat activity.
5. **Demonstration data is always flagged** `simulated = true` and is never
   mixed with verified real findings.
6. **No active exploitation.** Validation records an outcome a human determined;
   the platform performs no exploitation of its own.

---

## 2. Data model (migrations `0021`, `0022`)

All tables are tenant-scoped with Postgres RLS **ENABLE + FORCE** and the
standard `org_id = app_current_org()` policy. `exposure_events` is **append-only**
(a `deny_mutation` trigger plus `GRANT SELECT, INSERT` only).

| Table | Purpose |
| --- | --- |
| `exposure_scopes` | Authorisations the org controls (domain / ip_range / asn / cloud_account), their verification method + status + token. The safety gate. |
| `exposure_sources` | Per-tenant connection state for a discovery source. |
| `surface_assets` | The discovered external attack surface (domain, subdomain, ip, host, service, certificate, web_endpoint, cloud_resource), with source, first/last-seen, parent→child graph, and optional link to a managed `assets` record. |
| `exposures` | A prioritised, lifecycle-tracked finding on a surface asset, with the explainable `factors`, `priority_score`, lifecycle + validation state, KEV/CVE flags and `returned_count`. |
| `exposure_events` | Append-only lifecycle trail (discovered, score_change, validated, mobilised, verified, returned, note). |

All five tables are registered in the governance data inventory
(`@offensor/governance`), so retention and tenant erasure cover them.

---

## 3. The CTEM lifecycle

```
Discover → Prioritise → Validate → Mobilise → Verify → (Reassess)
```

- **Discover** (`runDiscovery`) — the single enforcement point for the
  authorisation gate. Refuses (and audits, `outcome: "deny"`) without a verified
  scope; only `simulated_demo` runs. Builds the surface graph and records
  exposures. Re-seeing a previously-resolved exposure marks it **returned** and
  increments `returned_count`.
- **Prioritise** (`prioritiseExposures`, `computeScore`) — an **explainable**
  score out of 100, the sum of five transparent factors:

  | Factor | Range | Basis |
  | --- | --- | --- |
  | Severity | 0–40 | critical 40 / high 30 / medium 18 / low 8 / info 3 |
  | Internet exposure | 0–15 | internet-facing 15, internal 5 |
  | Exploit intel | 0–25 | KEV 25 / known-vuln 12 / exposed interface or open port 10 / else 4 |
  | Asset criticality | 0–12 | service/web_endpoint 12 … certificate/domain 5 |
  | Confidence & freshness | 0–8 | confidence weight × evidence-age weight |

  Every exposure carries the points each factor contributed, so a customer can
  see exactly why one outranks another. There is no hidden model and no external
  predictive scoring.
- **Validate** (`validateExposure`) — records a human outcome: `validated_true`
  (real), `validated_false` (dismissed false positive, resolved) or
  `accepted_risk`.
- **Mobilise** (`mobiliseExposure`) — only a `validated_true` exposure can be
  mobilised. Opens a **remediation item on the existing Command Centre board**
  (`@offensor/command`, `sourceProduct: "exposure"`) and links it. There is no
  second remediation system.
- **Verify** (`verifyRemediation`) — marks the exposure verified + resolved and
  resolves the linked remediation item. If the exposure is later seen again,
  discovery detects it as **returned**.

---

## 4. AI exposure intelligence (grounded)

`exposureIntelligence(ctx)` produces a deterministic, **AI-labelled** analysis of
the tenant's **real** open exposures. Each insight cites the record it rests on
and is tagged by **basis**:

- `observed_fact` — restates a single cited record,
- `prioritised_risk` — a ranking from the explainable score,
- `exposure_pattern` — a correlation across ≥2 records,
- `inference` — a reasoned deduction, explicitly **not** a confirmed observation
  (e.g. "internet-facing + KEV ⇒ elevated urgency, not a confirmation of active
  exploitation"),
- `recommendation` — grounded strictly in each record's own lifecycle state.

`modelMode` is `deterministic` (no external model is wired); exploitability,
attack paths and threat activity are never fabricated.

**Prompt-injection safeguard.** Surface values, titles and evidence are
attacker-influenceable and are treated strictly as **data**. `sanitiseEvidenceText`
strips control characters and code fences, defuses injection lead-ins and caps
length; the engine never passes evidence to an instruction-following model. The
structural guarantee is that evidence text is never interpreted as an
instruction.

---

## 5. API (`/exposure/*`)

All routes require authentication and go through RBAC/ABAC and tenant-scoped
RLS. The `exposure` permission is granted: owner/admin `*`; operator
`read`/`create`/`run`/`manage`; analyst `read`/`create`; viewer `read`.

| Method & path | Permission | Purpose |
| --- | --- | --- |
| `GET /exposure/overview` | read | Aggregated dashboard counts. |
| `GET /exposure/intelligence` | read | Grounded AI analysis. |
| `GET /exposure/scopes` · `POST /exposure/scopes` | read · create | List / add a scope. |
| `POST /exposure/scopes/:id/verify` · `/revoke` | manage | Attest-verify / revoke. |
| `GET /exposure/sources` · `POST /exposure/sources/:key/connect`·`/disconnect` | read · manage | Source catalogue + connection state. |
| `POST /exposure/discovery/run` | run | Run discovery (refused `403` without a verified scope). |
| `GET /exposure/surface`·`/surface/:id` · `POST /exposure/surface/:id` | read · manage | Surface inventory + state changes. |
| `GET /exposure/exposures`·`/exposures/:id`·`/exposures/:id/events` | read | Prioritised list / detail / history. |
| `POST /exposure/exposures/:id/note`·`/validate`·`/mobilise`·`/verify` | create · manage | Lifecycle actions. |
| `POST /exposure/prioritise` | run | Recompute explainable scores. |

---

## 6. Console — the Exposure (CTEM) product

Four screens under the **Exposure (CTEM)** product in the console:

1. **Exposure overview** — surface / exposure / scope / source tiles, severity
   and lifecycle breakdowns, a demonstration-data banner, and the grounded AI
   intelligence panel (AI-labelled, basis-tagged, cited, with a "how to read"
   guide and the safeguards note).
2. **Scopes & sources** — add scope, attest & verify, revoke; connect/disconnect
   sources; run discovery.
3. **Surface inventory** — discovered assets with source and first/last-seen; a
   detail drawer with attributes, related assets, and confirm/manage/dismiss.
4. **Exposures** — prioritised list; a detail drawer with the explainable score
   breakdown, append-only history, and the Validate → Mobilise → Verify
   lifecycle actions linking remediation to the Command Centre board.

---

## 7. Testing

| Suite | Tests | Covers |
| --- | --- | --- |
| `packages/exposure` | 34 | scopes & the authorisation gate, no-faked-verification, discovery + idempotency + returned detection, append-only events, explainable scoring, lifecycle, grounded AI + prompt-injection inertness, tenant isolation |
| `services/api` (`exposure-api.test.ts`) | 9 | 401, RBAC boundary, scope gate over HTTP, real-source-not-connected, full lifecycle with linked remediation, tenant isolation |
| `apps/console` | 14 | includes the Exposure nav test; Vite build |

Browser verification (`scripts/verify-exposure-console.cjs`) logs in through the
real UI, screenshots all four screens + a detail drawer, and asserts the AI
panel is labelled, grounded, cited and safeguarded with no console errors.

---

## 8. What is real vs. demonstration

- **Production-ready:** the full data model with RLS + append-only trails; the
  authorisation gate; the explainable prioritisation; the CTEM lifecycle wired
  to the real remediation board; the grounded AI analysis with injection
  safeguards; the API with RBAC/ABAC/tenant isolation; the console.
- **Implemented but limited:** discovery runs only via the built-in
  `simulated_demo` source (clearly flagged). Real discovery connectors (Censys,
  Shodan, Certificate Transparency, cloud inventory) are catalogued and connect
  only to `awaiting_credentials` — they require licensed credentials and an
  authorised connector to run.
- **Never claimed:** no real external scanning, no fabricated exploitability or
  threat activity, no active exploitation.
