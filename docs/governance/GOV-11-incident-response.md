# GOV-11 — Incident Response Plan

> See [README.md](./README.md) for the status legend and no-certification note.

## Purpose

Define how security incidents are detected, contained, investigated,
communicated and learned from.

## Phases & supporting controls

| Phase | Supporting control | Status | Evidence |
|---|---|---|---|
| Detect | Health/readiness, metrics, structured logs | Implemented | GOV-10 |
| Investigate | Immutable, attributable audit trail | Implemented | `audit_log` append-only (GOV-10) |
| Contain | Readiness-gated draining; request timeouts/containment in the gateway | Partially implemented | `GET /health/ready` returns 503 to drain a bad node; gateway timeouts |
| Contain (data) | Verified tenant erasure if data must be purged | Implemented | `eraseTenant()` (GOV-04) |
| Recover | Backup/restore, verified | Implemented | GOV-12, GOV-13; `docs/evidence/DR_RESTORE_EVIDENCE.md` |
| Communicate | Notification obligations, roles, timelines | Policy commitment | Procedural; defined here |
| Learn | Post-incident review | Policy commitment | Procedural |

## Roles

- **Incident lead** coordinates response and decisions.
- **Engineering on-call** investigates and remediates.
- **Owner/business** handles customer and regulatory communication.

## Gaps & not-yet-done

- Automated alerting thresholds and an on-call rotation are operator/business
  set-up, not configured in the repository.
- Communication timelines are a policy commitment pending production launch.
