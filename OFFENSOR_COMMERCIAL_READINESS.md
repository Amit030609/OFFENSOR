# Offensor — Commercial Readiness

_Last updated: 2026-12-16. Foundations stage. This defines the commercial model
and the per-product checklist; most commercial surfaces are M8._

## Tiers (target)
| Tier | Description |
| --- | --- |
| Trial / Demo | time- or scope-limited; clearly labelled demo data; guided first value |
| Paid subscription | per-org entitlements to products & domains |
| Enterprise | SSO, advanced RBAC, higher limits, support SLAs, audit exports |
| Partner | multi-tenant MSSP delivery, white-label, customer portfolios |
| Sovereign | private/in-country/air-gapped deployment, customer-managed keys |

## Entitlements & administration
- **Model exists:** organisations, memberships, roles (RBAC), tenant isolation.
- **Pending (M8):** subscription plans, product entitlements enforced at the
  gateway, usage limits, org/user administration UI, billing **integration
  boundary** (no billing provider connected — will be labelled *awaiting
  credentials*), customer support workflows.

## Per-product commercial checklist (template)
For each product, "commercially ready" means: real end-to-end workflows; RBAC+ABAC
entitlement checks; tenant isolation; audit/export; documentation (product +
API); accessible, reviewed UI; disclosed limitations; automated tests; deployed
config path. Current ✅ products (Engine, Arena, Forecast, Proof) have backend,
API, tests and docs; their **console UIs and entitlement gating** are M5/M8.

## Documentation & trust materials (status)
- Product docs: `docs/PROOF|ENGINE|ARENA|FORECAST.md` ✅
- Architecture / security / test / deploy: the `OFFENSOR_*` master docs ✅
- API reference: generated reference pending (M8)
- Customer trust materials / security whitepaper: pending (M6 Trust Centre + M8)

## Non-claims
No certifications, regulatory approvals, or completed third-party integrations
are claimed. Billing, SSO/IdP, and connector integrations are integration
boundaries **awaiting credentials**, documented as such and never represented as
operational.
