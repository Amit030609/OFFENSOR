# GOV-06 — Acceptable Use Policy

> See [README.md](./README.md) for the status legend and no-certification note.

## Purpose

Define acceptable use of the Offensor platform and its offensive-security
capabilities, which must only ever be used against assets the user is
authorised to test.

## Policy & Controls

| Control | Status | Evidence |
|---|---|---|
| Authorised-scope model: testing is bound to approved scopes | Implemented | Engine scope approval workflow (`createScope`/`approveScope`/`createRun`); `docs/ENGINE.md` |
| All privileged actions are attributable to a principal | Implemented | Append-only audit log records actor on security-relevant actions (GOV-10) |
| Abuse resistance on public endpoints | Partially implemented | `/leads` submission throttling (`services/api/src/app.ts`); broader login throttling is **Planned** |
| Prohibited-use terms (no unauthorised targeting) | Policy commitment | Stated here and in customer terms |

## Responsibilities

Users must hold authorisation for any target they assess. Operators enforce
scope approval. Engineering provides the technical guardrails.

## Gaps & not-yet-done

- Login brute-force throttling is Planned (GOV-02).
- Acceptable-use terms acceptance is a contractual/business control.
