# GOV-15 — Encryption & Key Management Policy

> See [README.md](./README.md) for the status legend and no-certification note.

## Purpose

Protect data in transit and at rest, and manage cryptographic keys so that
private keys are never exposed.

## Policy & Controls

| Control | Status | Evidence |
|---|---|---|
| Transport encryption (HTTPS/TLS) for all external traffic | Policy commitment / operator | Terminated at the edge/CDN and load balancer in production |
| Session/evidence signing with an asymmetric private key | Implemented | `services/api` session signing (`keysFromPrivatePem`); PKCS#8 PEM |
| **Private signing key never shipped to any browser bundle** | Implemented | Only the server holds the private key; verifiers use the public key (`docs/DEPLOYMENT.md` §2) |
| Key supplied via environment, never committed | Implemented | `OFFENSOR_SESSION_SIGNING_KEY`; `.env` gitignored |
| Ephemeral key only in dev; production must set a persistent key | Implemented (guarded, documented) | Server generates an ephemeral key if unset; `docs/DEPLOYMENT.md` warns this is dev-only |
| Encryption at rest for the database/backups | Policy commitment / operator | Provided by managed Postgres / disk encryption in production |
| Key rotation procedure | Partially implemented | Rotation documented (GOV-11 lost-key response, `docs/RELIABILITY_DR.md` §4); automated rotation Planned |

## Responsibilities

Engineering ensures keys stay server-side and are env-supplied; operators
provision TLS, at-rest encryption and a secret manager in production.

## Gaps & not-yet-done

- At-rest encryption and TLS termination are operator/infrastructure controls.
- Automated key rotation tooling is Planned.
