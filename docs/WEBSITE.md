# Offensor — Public Website (`apps/website`)

_Status: W1–W6 shipped — foundation, homepage, platform overview, all twelve
product pages, solutions, industries, technology, AI, security & trust,
integrations, partners, resources and company pages, a working contact/demo form
with a real backend, plus SEO/structured data, accessibility and analytics
readiness. 35 prerendered routes. Production deployment remains blocked on
Cloudflare credentials and the GitHub default-branch switch (tracked separately
in `docs/DEPLOYMENT_BLOCKERS.md`)._

The public website is the brand and commercial front door for the Offensor
platform. It is a **static, prerendered** site: premium and fast, crawlable by
search engines, and built entirely on the real `@offensor/design-system` brand
(obsidian / paper / iron, Geist + Geist Mono, the real Offensor mark).

> The site's approved visual language, design principles and reusable component
> inventory — the "precision instrument" system established and signed off at the
> W2.5 founder design review — are documented in
> [`WEB_DESIGN_SYSTEM.md`](./WEB_DESIGN_SYSTEM.md). Extend that system for new
> page families rather than re-deciding it.

## Architecture

- **Stack:** React 18 + Vite 5, TypeScript (strict, matching the monorepo). No UI
  framework or component library — a small, dependency-free component set on top
  of the design-system tokens.
- **Routing:** a tiny SSR-safe history router (`src/site/router.tsx`). Every page
  is a real URL (`/`, `/platform`, `/products/<key>`, `/contact`), works without
  JavaScript, and is enhanced to instant client-side navigation when JS loads.
- **Prerender for SEO:** `pnpm build` runs three steps — a client build
  (`dist/client`), an SSR build (`dist/server`), then `prerender.mjs`, which
  renders **one static HTML file per route** with a per-page `<title>`,
  meta description, canonical and Open Graph/Twitter tags, plus `sitemap.xml`,
  `robots.txt` and a `404.html`. The client then hydrates for interactivity.
- **Content source of truth:** `src/content/products.ts` describes all twelve
  products. Status and capability claims there are kept truthful against
  `OFFENSOR_MASTER_EXECUTION_PLAN.md`. Honest limitations (DarkWatch's licensed
  providers awaiting credentials; Sovereign's declared-not-enforced posture) are
  stated on the product, never hidden. A unit test asserts all twelve are present
  and complete.

## Page inventory (W1–W6 — 35 prerendered routes)

| Route | Page |
| --- | --- |
| `/` | Homepage — hero, positioning, the twelve-product ecosystem, differentiators, the six assessment domains, Command Centre, CTA |
| `/platform` | Platform overview — shared foundations, architecture, all products, security model, domains |
| `/products/<key>` | One page per product (12), storytelling: problem → how → differentiation → value |
| `/solutions` + `/solutions/<slug>` | Solutions hub + 6 outcome pages (continuous validation, provable compliance, exposure management, offensive assessment, unified command, AI security) |
| `/industries` + `/industries/<slug>` | Industries hub + 5 sector pages (financial services, government, critical infrastructure, healthcare, technology & SaaS) |
| `/technology` | Technology & architecture deep-dive (foundations, RLS, RBAC/ABAC, signed evidence, safety kernel, audit) |
| `/ai` | AI capabilities — scope-gated assessment surface + disciplined internal use; explicit "what we don't claim" |
| `/security` | Security & trust — how customer data is protected; responsible disclosure; no claimed certifications |
| `/integrations` | Integrations — shipped extension points vs. awaiting-credentials vs. planned; no fabricated logos |
| `/partners` | Partners & MSSP — multi-customer delivery; honest about the forming commercial programme |
| `/resources` | Resources — an evaluation hub linking only to real pages; "verify it yourself" on signed evidence |
| `/company` | Company — mission and principles; no fabricated headcount, funding, customers or certifications |
| `/contact` | Request-a-demo journey with a working, validated form and a "what happens next" sequence |

Solutions and industries are content-driven (`src/content/solutions.ts`,
`src/content/industries.ts`); every product reference maps to a shipped product,
and a unit test enforces that. The approved visual language and component
inventory are documented in [`WEB_DESIGN_SYSTEM.md`](./WEB_DESIGN_SYSTEM.md).

## SEO, structured data & analytics

- **Per-route meta** — title, description, canonical, Open Graph/Twitter and a
  `robots` directive are emitted at build time and kept in step on client nav.
- **JSON-LD structured data** (`src/site/structured-data.ts`) — an
  `Organization` + `WebSite` graph on every page, plus a `BreadcrumbList` on
  nested pages. It invents nothing (no ratings, social profiles or addresses)
  and is HTML-escaped so the payload cannot break out of its `<script>` tag.
- **Sitemap** — all 35 routes with priorities reflecting the IA (home 1.0;
  platform and contact 0.9; hubs 0.8; detail pages 0.7).
- **Analytics readiness** (`src/lib/analytics.ts`) — a privacy-respecting,
  provider-agnostic event queue that sets **no cookies** and ships **no
  third-party tracker**. It records `page_view` and `demo_request_submitted`
  into `window.dataLayer` / an in-memory buffer, ready to connect to a real
  provider later without touching page code. No personal data is captured.

## Accessibility & performance

- One `<h1>` per page; semantic headings; labelled form fields; `aria-current`,
  `aria-expanded`, and an accessible mega-menu and mobile nav.
- A skip link, visible `:focus-visible` outlines, and `prefers-reduced-motion`
  handling (animations and the scroll-reveal collapse to instant).
- Decorative SVG is `aria-hidden`; diagrams carry `role="img"` + `aria-label`.
- Static, prerendered HTML with a dependency-free component set — fast first
  paint, no runtime UI framework beyond React hydration.
- An internal-link integrity check (run at QA) confirms zero dead internal
  links across all prerendered pages.

## The contact/demo form is real

A form that only shows a success message is not a working form. This one:

- **persists** every submission to the `website_leads` table (migration
  `0016_website_leads.sql`) via the public `POST /api/leads` endpoint;
- validates on the client **and** the server (name, valid email, explicit
  consent); unknown interests are dropped rather than stored;
- includes a **honeypot** field and an **in-memory rate limit** (5 / 10 min per
  source-IP hash) against spam;
- stores only a one-way SHA-256 hash of the submitter IP, never the raw address.

`website_leads` is deliberately **not** tenant data: a visitor has no
organisation, so it carries no `org_id`, has no RLS policy, and the tenant app
role is explicitly revoked from it — it is written only via the owner role
(`withAdmin`). See the migration header for the full rationale.

Automated tests (`services/api/test/leads-api.test.ts`) prove persistence,
validation, consent, honeypot and rate-limiting. The end-to-end submission was
also verified in a real browser against the running API.

**Onward delivery** (email / CRM / Slack) is intentionally out of scope and is
labelled "being connected" in the UI. Durable persistence is the honest,
testable backend that exists today.

## Build, preview, review

```bash
pnpm --filter @offensor/website build     # client + SSR + prerender → dist/client
pnpm --filter @offensor/website preview    # serve dist/client on :4175 (proxies /api → :8080)
```

Visual + functional review is scripted:

```bash
node scripts/website-capture.cjs           # desktop + mobile screenshots, mega-menu,
                                            # and a live contact-form submission
```

Screenshots land in `apps/website/screenshots/`.

## Accessibility & performance

- Skip link, visible `:focus-visible` outlines, `aria-current`, labelled nav and
  form controls, `prefers-reduced-motion` honoured, semantic landmarks.
- No blocking web fonts of third parties (Geist is self-hosted, `font-display:
  swap`). Prerendered HTML paints immediately; JS (~62 KB gzip) only enhances.

## Honesty guardrails

No fabricated customers, logos, testimonials, metrics or certifications. Trust
signals are capability statements grounded in the actual platform (signed
evidence, forced RLS, RBAC+ABAC, immutable audit, sovereign-ready). The hero
evidence panel is explicitly labelled **illustrative**.

## Outstanding dependencies (not resolved here)

- **Production deployment (Cloudflare):** the site is build- and preview-ready,
  but production deploy is **explicitly blocked** pending Cloudflare access. No
  production DNS, resources or credentials are touched.
- **GitHub default branch → `main`:** tracked separately; not resolved by this
  work.
- **Onward lead delivery (email/CRM):** awaiting credentials, as above.
