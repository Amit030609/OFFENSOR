# Offensor AI Threat Intelligence (`@offensor/intel-ai`)

**Milestone M8.4.** An epistemically honest AI threat-intelligence layer that helps
an analyst make sense of the exposure and findings Offensor already holds —
summarising them, correlating the same indicator or asset across sources, and
mapping activity to MITRE ATT&CK — **without inventing facts, sources,
attribution or certainty**.

> The headline guarantee: the shipped analysis engine is **deterministic**. It
> derives every statement from real records in the tenant and labels how it was
> reached. A large-language model is **optional** and, when configured, is used
> only to re-narrate deterministic findings — never to introduce new facts.

## Why this design

"AI threat intelligence" is where security products most often over-claim:
confident narratives, invented attribution, and sources that cannot be checked.
Offensor takes the opposite stance. Trust comes from **traceability**, not
fluency. Every statement in a brief is:

- **Typed** by how it was reached, and
- **Cited** back to the real records it rests on, and
- **Confidence-graded** from the evidence, never inflated.

## The claim taxonomy (the heart of the no-fabrication guarantee)

| Claim type | Meaning | Confidence rule |
|---|---|---|
| `source_fact` | Restates a single cited record. | Inherits the record's own confidence (an `unverified` record stays `unverified`). |
| `correlated_indicator` | The same indicator or asset appears across ≥2 distinct records. | `high` when ≥3 corroborating records, else `medium`. |
| `inference` | A reasoned deduction — chiefly a MITRE ATT&CK mapping that ≥2 signals support. Explicitly *not* a stated fact. | Never exceeds the mapping's own `low`/`medium` confidence. |
| `hypothesis` | An explicitly unconfirmed possibility to verify. | Always `unverified`, and the statement says so. |

Attribution to a named actor, and any certainty the records do not support, are
never produced.

## How a brief is built

1. **Gather** (`gather.ts`) — read the tenant's DarkWatch exposure intelligence
   (`listIntel`) and normalised integration findings (`listFindings`) through
   each product's own read model, and project them into one neutral
   `NormalizedSignal` shape. Nothing is invented; every signal keeps the real
   record id it came from.
2. **Analyse** (`analyze.ts`) — deterministically:
   - cluster signals that share an indicator or asset → **correlations** +
     `correlated_indicator` claims;
   - restate the most severe findings as **`source_fact`** claims, each citing
     its own record;
   - map findings to **MITRE ATT&CK** (`attack.ts`) and, where ≥2 signals agree,
     raise an **`inference`** claim;
   - raise a conservative **`hypothesis`** for each high-severity correlation;
   - compose a **deterministic narrative** (counts, correlations, top techniques,
     and a note when every input is demonstration data).
3. **Persist** (`briefs.ts`) — store the typed, cited, self-contained brief
   (append-only) in `intel_briefs`, with an audit event.

## MITRE ATT&CK mapping

`attack.ts` holds a small, specific catalogue of real ATT&CK Enterprise
techniques (e.g. `T1110` Brute Force, `T1552` Unsecured Credentials, `T1078`
Valid Accounts, `T1566` Phishing, `T1190` Exploit Public-Facing Application,
`T1530` Data from Cloud Storage Object, `T1486` Data Encrypted for Impact,
`T1589` Gather Victim Identity Information). Each matcher returns a **rationale**
naming the signal that triggered it, and a `low`/`medium` confidence — a mapping
is always an **inference**, never an observation. Where the data does not clearly
support a technique, nothing is mapped rather than guessed.

## The model-provider boundary (awaiting-credentials)

A model provider is **optional**. The catalogue (`providers.ts`) offers
Anthropic, OpenAI, Azure OpenAI, Amazon Bedrock and Google Vertex AI. Per tenant,
a provider is:

```
not_configured → (connect) → awaiting_credentials → (provision handle) → configured
```

- **No secret is ever stored.** Provisioning records only an opaque
  `credential_ref` (a handle to your secret manager), exactly as the integration
  framework does.
- A `configured` provider sets a brief's `modelMode` to `model_assisted` — which
  means only that a model **may rephrase the narrative**. The facts, claims,
  correlations, citations and ATT&CK mappings are produced deterministically and
  are **identical** whether or not a provider is configured (asserted by test).
- With no provider configured, briefs are `deterministic` and say so.

## Multi-tenancy & security

- Both tables (`intel_model_providers`, `intel_briefs`) are tenant-scoped with
  `ENABLE` + `FORCE ROW LEVEL SECURITY`; `intel_briefs` is append-only
  (`GRANT SELECT, INSERT` only).
- Briefs and provider state never leak across tenants (asserted by domain and
  API tests).
- RBAC: `intel:read` (overview, briefs, providers) for every role down to viewer;
  `intel:create` (generate a brief) for analyst/operator and up; `intel:manage`
  (connect/provision/disable a provider) for admin/owner only.

## API surface (`/intel/*`)

| Method & path | Permission | Purpose |
|---|---|---|
| `GET /intel/overview` | `intel:read` | Engine + provider posture, recent briefs. |
| `GET /intel/providers` | `intel:read` | Model-provider catalogue + per-tenant state. |
| `POST /intel/providers/:key/configure` | `intel:manage` | Connect a provider → awaiting credentials. |
| `POST /intel/providers/:key/provision` | `intel:manage` | Record an opaque credential handle → configured. |
| `POST /intel/providers/:key/disable` | `intel:manage` | Disable a provider. |
| `GET /intel/briefs` | `intel:read` | List persisted briefs (optional `kind`, `limit`). |
| `POST /intel/briefs` | `intel:create` | Generate a brief (`kind`: exposure / correlation). |
| `GET /intel/briefs/:id` | `intel:read` | Fetch a full brief. |

## Console

**Threat intel** product, two screens:

- **Briefs** — generate exposure/correlation briefs; a drawer renders the full
  brief: narrative, correlations (severity + records cited), claims grouped by
  type with their citations and ATT&CK mappings, an ATT&CK coverage table, and
  the standing honesty disclaimer.
- **Model providers** — connect / provision / disable optional providers, with
  the awaiting-credentials boundary shown plainly and the "we never store a
  secret" note.

## Tests

- `packages/intel-ai` — 19 domain tests (gather, correlation, citation integrity,
  no confidence inflation, ATT&CK-as-inference, hypothesis honesty, empty state,
  brief persistence/round-trip, the full provider lifecycle, "model-assisted
  changes narration not facts", opaque-handle storage, tenant isolation).
- `services/api/test/intel-api.test.ts` — 6 end-to-end tests (deterministic brief
  lifecycle, provider boundary over HTTP, analyst-can-generate / viewer-read-only
  RBAC, tenant isolation, auth required).

## Honest status

- **Implemented, tested, integrated, demo-seeded, browser-verified:** the
  deterministic engine, ATT&CK mapping, brief persistence, the provider
  awaiting-credentials boundary, API, RBAC, and console.
- **Awaiting credentials (by design):** live model re-narration. The provider
  lifecycle and `model_assisted` labelling are complete, but no outbound model
  call is wired — a provider stores only an opaque handle, and the narrative
  shipped today is the deterministic one. This is intentional: the product never
  fabricates, and never calls a model the operator has not provisioned.
