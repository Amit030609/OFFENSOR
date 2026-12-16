# Offensor — Customer Journey

_Last updated: 2026-12-16. Target-state journey; implementation status noted._

The platform must assume customers do **not** already know Offensor and guide
them to value. Status: the backend supports auth, orgs, memberships, assets,
assessments, evidence and scoring today; the **journey UI** (public site,
onboarding, unified console) is built from M5/M8.

## 1. Discovery (public website — M8)
Homepage · product portfolio · per-product pages · security domains · platform
architecture · industry solutions · trust & security · docs · demo/contact ·
partner programme · deployment options · commercial enquiry. Clear value, **no
unsupported claims**.

## 2. Registration & onboarding (M8, backend partly live)
Sign-up → email verification → secure login → organisation creation → org details
& industry → profile → team invitations & roles → initial objectives → asset
onboarding → integration onboarding → first assessment setup → guided tour →
**first meaningful outcome**. Progressive, not a configuration wall.

Backend today: `registerUser`, organisation creation, `addMembership` (roles),
asset model, Engine scope/run creation, Proof evidence — all callable via the API
and tested. The guided onboarding **flow** is UI work.

## 3. First-time experience (M5 console)
After onboarding the customer should immediately see: what Offensor found, what
needs attention, their posture (Offensor Score + grade), top risks, recommended
actions, available evidence, and which products to use next. Every empty state
offers a real next step; sample data (if any) is clearly a **demo** environment.

## 4. Ongoing use (M5–M7 consoles)
Daily monitoring · assessments (Engine) · campaigns (Arena) · threat/risk forecast
(Forecast) · evidence (Proof) · compliance tracking (Compliance Hub) · remediation
· reports · notifications · collaboration · audit preparation · account & subscription
admin. Customers complete meaningful tasks without engineering intervention.

## Journey acceptance (tested in M8)
New customer registration · org creation · user invitation · role assignment ·
asset onboarding · assessment creation · Engine execution within an authorised
scope · Arena campaign · Proof evidence generation · evidence verification ·
compliance mapping · report generation · partner access · cross-tenant denial ·
account suspension & session revocation. Deterministic fixtures; demo data clearly
separated from live data.
