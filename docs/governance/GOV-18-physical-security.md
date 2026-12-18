# GOV-18 — Physical & Environmental Security Policy

> See [README.md](./README.md) for the status legend and no-certification note.

## Purpose

Protect the physical infrastructure on which the platform runs.

## Policy & Controls

| Control | Status | Evidence |
|---|---|---|
| Hosting in secured, access-controlled data centres | Policy commitment / provider | Offensor runs on managed cloud infrastructure; physical security is inherited from the cloud provider |
| Environmental protection (power, cooling, fire) | Policy commitment / provider | Inherited from the cloud provider |
| No customer data on end-user devices | Policy commitment | Platform is server-side; no local data stores by design |
| Media disposal | Policy commitment / provider | Handled by the cloud provider's media lifecycle |

## Honest note on inheritance

Offensor does not operate its own data centres. Physical and environmental
controls are **inherited** from the underlying cloud provider. We do **not**
claim the provider's certifications as our own; customers who require provider
attestations should request them from the provider directly once the production
hosting choice is finalised.

## Gaps & not-yet-done

- The production hosting provider is not yet finalised (see
  `docs/DEPLOYMENT_BLOCKERS.md`); provider-specific physical-security
  attestations will be referenced once it is.
