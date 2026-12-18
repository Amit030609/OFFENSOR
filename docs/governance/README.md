# Offensor Governance Document Set

This directory holds Offensor's enterprise governance documents. They describe
the policies and controls that govern how the platform is built, operated and
secured, and — critically — they map each control to **real, verifiable
evidence** in this repository and classify how far it is actually implemented.

## Reconciliation to the governance subject list

The founder directive (§7) enumerates the governance subjects an enterprise
buyer's security assessment expects (information security, access control, data
classification, retention & privacy, backup, BC/DR, third-party risk, secure
SDLC, vulnerability management, encryption & key management, logging/monitoring,
incident response, risk management, personnel security, physical/environmental
security, acceptable use, change management, and a master security policy). This
set adopts those subjects as the authoritative list and renders them as **18
documents**, numbered `GOV-01` … `GOV-18`.

| # | Document | Primary evidence source |
|---|---|---|
| GOV-01 | [Information Security Policy (master)](./GOV-01-information-security-policy.md) | Whole platform; this set |
| GOV-02 | [Access Control Policy](./GOV-02-access-control.md) | `@offensor/iam` (RBAC/ABAC), Postgres RLS |
| GOV-03 | [Data Classification & Handling Policy](./GOV-03-data-classification.md) | `@offensor/governance` inventory; reporting classification |
| GOV-04 | [Data Retention & Disposal Policy](./GOV-04-data-retention.md) | Retention policies + `enforceRetention`; tenant erasure |
| GOV-05 | [Privacy & Data Protection Policy](./GOV-05-privacy.md) | PII registry; erasure; log redaction |
| GOV-06 | [Acceptable Use Policy](./GOV-06-acceptable-use.md) | Policy commitment; auth throttling |
| GOV-07 | [Change Management Policy](./GOV-07-change-management.md) | PR workflow + CI gate; migration checksums/manifest |
| GOV-08 | [Secure SDLC Policy](./GOV-08-secure-sdlc.md) | CI (typecheck/build/test), security review, RLS tests |
| GOV-09 | [Vulnerability & Patch Management Policy](./GOV-09-vulnerability-management.md) | Engine scanning; dependency posture |
| GOV-10 | [Logging, Monitoring & Audit Policy](./GOV-10-logging-monitoring.md) | `@offensor/observability`; append-only audit log; metrics |
| GOV-11 | [Incident Response Plan](./GOV-11-incident-response.md) | Audit trail; readiness; containment timeouts |
| GOV-12 | [Business Continuity & Disaster Recovery Policy](./GOV-12-bcdr.md) | `docs/RELIABILITY_DR.md`; DR drill evidence |
| GOV-13 | [Backup Policy](./GOV-13-backup.md) | `scripts/dr-verify.sh`; `DR_RESTORE_EVIDENCE.md` |
| GOV-14 | [Third-Party / Vendor Risk Management Policy](./GOV-14-vendor-risk.md) | Integration framework; provider SDK |
| GOV-15 | [Encryption & Key Management Policy](./GOV-15-encryption-key-management.md) | Session/evidence signing; TLS; key handling |
| GOV-16 | [Personnel Security Policy](./GOV-16-personnel-security.md) | Policy commitment; least-privilege roles |
| GOV-17 | [Risk Management Policy](./GOV-17-risk-management.md) | `@offensor/forecast`; readiness assessment |
| GOV-18 | [Physical & Environmental Security Policy](./GOV-18-physical-security.md) | Policy commitment; cloud-provider reliance |

## Status legend

Every control in every document carries one of these honest classifications:

- **Implemented** — the control exists in code/configuration and is covered by
  tests or committed evidence that is cited inline.
- **Partially implemented** — the mechanism exists but is incomplete, or depends
  on operator configuration to be fully effective.
- **Planned** — designed and documented, not yet built.
- **Policy commitment** — an organisational rule or intention, not a software
  control (e.g. personnel vetting). True of some subjects by nature.

## What this set does NOT claim

- **No certification or attestation.** Offensor holds **no** ISO 27001, SOC 2,
  PCI DSS, HIPAA, or other certification or third-party attestation. Nothing in
  these documents asserts, implies, or should be read as such. Where a document
  references a framework, it is to organise controls — never to claim
  conformance that has been audited.
- **No fabricated evidence.** Every "Implemented" claim cites a specific file,
  migration, test, endpoint, or committed evidence artifact. Measured numbers
  (performance, DR timings) are produced by runnable harnesses and are labelled
  with their environment and caveats.
- **No production operational history** is claimed; Offensor is not yet running
  in production (see `docs/DEPLOYMENT_BLOCKERS.md`).

## Document control

| Field | Value |
|---|---|
| Owner | Offensor engineering |
| Review cadence | At each enterprise-readiness milestone, and on material change |
| Status of this set | Internal governance baseline — living documents |
