# GOV-16 — Personnel Security Policy

> See [README.md](./README.md) for the status legend and no-certification note.

## Purpose

Reduce the risk from people — contributors and operators — through least
privilege, accountability and security awareness.

## Policy & Controls

| Control | Status | Evidence |
|---|---|---|
| Least-privilege technical access (roles) | Implemented | RBAC roles (GOV-02); non-superuser DB roles (GOV-01) |
| Individual accountability for actions | Implemented | Attributable append-only audit trail (GOV-10) |
| Onboarding/offboarding access provisioning | Policy commitment | Procedural; access granted/revoked by role |
| Security awareness / secure-coding expectation | Policy commitment | GOV-08 secure-coding practices; training is organisational |
| Background/vetting where appropriate | Policy commitment | Organisational, role-dependent |

## Responsibilities

The business owns hiring, vetting, onboarding/offboarding and awareness
training; engineering enforces least-privilege technical access.

## Gaps & not-yet-done

- Personnel vetting, formal awareness training and onboarding/offboarding
  checklists are organisational controls, not software features.
