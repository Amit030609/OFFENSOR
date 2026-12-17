# Offensor — Web Design System

The marketing website's visual language, design principles and reusable
component inventory. This is the approved foundation for every public page
family (W1–W6). It builds on `@offensor/design-system` (the product brand and
tokens) and adds a marketing-grade layer tuned for an enterprise cybersecurity
audience.

Scope: `apps/website`. The in-product console has its own system in
`docs/CONSOLE.md`; this document governs offensor.com, not the authenticated
application.

---

## 1. Founder design review — verdict

A founder-level review was run before extending the design across the remaining
page families, benchmarking against Palantir, Anduril, CrowdStrike, Wiz and
Palo Alto Networks.

**Verdict on W1 as shipped:** competent but not yet distinctive. It read as a
strong B2B SaaS template — repetitive cards, a generic card-grid rhythm, thin
product storytelling, and no crafted, data-true visualisations. CI-green and
merged status was explicitly **not** treated as design approval.

**Action taken (W2.5):** rather than preserve weak decisions because they were
merged, the visual language was upgraded to a distinctive "precision
instrument" system, product pages were rebuilt into real storytelling, and
honest, accurate diagrams replaced decorative filler. The result is the
approved foundation documented here. Everything that worked in W1 — the working
demo form with real backend persistence (`website_leads`, migration 0016),
prerendering, factual product status, and the passing test suite — was
preserved unchanged.

---

## 2. Design principles

1. **Evidence over adjectives.** Offensor's product thesis is "provable
   security — evidence, not assertions." The site must embody it: concrete
   signals (12 products, 6 domains, Ed25519, RLS forced), real architecture,
   and honest status — never vague superlatives or invented metrics.
2. **Precision instrument, not brochure.** The visual language borrows from
   engineering drawings and measurement instruments: registration/reticle
   marks, section indices, monospace signal rows, hairline rules. It should
   feel designed and measured, not templated.
3. **Distinctive, not generic-cyber.** No padlock-and-hexagon clichés, no
   generic "AI brain" graphics, no stock circuitry. The aperture/target motif
   (from the real Offensor mark) is the one recurring signature.
4. **Editorial rhythm.** Pages are paced like an argument — a positioning
   statement, then architecture, then ecosystem, then proof — using numbered
   section indices and editorial "pull" statements, not an undifferentiated
   stack of equal cards.
5. **Consistent, not identical.** A shared component kit gives every page the
   same DNA while letting each page family express its own content shape.
   Repetition of a single card pattern is a smell, not a feature.
6. **Honesty is a design constraint.** Status badges, scope notes and "what to
   expect" copy state exactly what is shipped, simulated, or awaiting
   credentials. Design never dresses up an unfinished capability as finished.
7. **Works without JS, reads in both themes.** SSR/prerendered HTML is the
   source of truth; reveals and interactivity are progressive enhancement. The
   `.no-js` path shows all content.

---

## 3. Foundation — tokens & type

Built on `@offensor/design-system` tokens (`--ofs-*`):

- **Colour.** Obsidian `#0A0B0E`, paper `#F4F4F1`, iron accent `#FF3D2E`,
  graphite `#17191E`. Iron is used sparingly — for the one line that matters in
  a diagram, section-index diamonds, emphasised words in pull statements, and
  primary CTAs. It is never a fill for whole blocks.
- **Type.** Geist (sans) and Geist Mono (mono), self-hosted woff2. Mono is the
  "instrument" voice: section labels, signal rows, spec strips, code tokens
  (`offensor.evidence/v1`). The marketing type ramp lives in
  `styles/site.css`.
- **Section tones.** `light` (paper), `dark` (graphite), `ink` (obsidian),
  `paper`. Alternating tone is how the page's rhythm is built; an ink band is
  reserved for proof/evidence moments.

CSS layering: `entry-client.tsx` imports, in order, `fonts.css`, `tokens.css`,
`site.css` (marketing layer), `foundation.css` (precision-instrument layer).

---

## 4. The precision-instrument layer (`styles/foundation.css`)

The distinctive signature. Each class is self-contained and theme-aware.

| Class | Purpose |
|---|---|
| `.sx` | Section index — `§01 — LABEL` set in mono with a hairline rule. The page's numbered spine. |
| `.reticle` (+ `.reticle__tr`, `.reticle__bl`) | Engineered corner registration marks around a framed region, via `::before`/`::after` and two corner spans. The signature "instrument" frame. |
| `.panel` (+ `.panel__bar`, `.panel__dots`, `.panel__body`) | Layered surface with a title bar and status dots — used to present diagrams and evidence as if on an instrument readout. |
| `.pull` (+ `.pull em`) | Editorial statement type; emphasised words render in iron. The argument's voice. |
| `.signalrow` | Four-column factual signal grid (value + label), mono values. Concrete, non-fabricated metrics only. |
| `.steps` / `.step` / `.step__n` | Numbered "how it works" sequence. |
| `.diffs` / `.diff` | Differentiator cards with an iron top border — deliberately distinct from product cards so "what makes us different" never looks like "another product." |
| `.values` / `.value` | Business-value list with iron ticks. |
| `.diagram` (+ `.wire`, `.wire-accent`, `.node`, `.node-accent`, `.lbl`, `.lbl-mut`, `.dot`) | Primitives for the hand-built SVG schematics. |
| `.hero__aperture` | Logo-echo motif for hero backgrounds. |
| `.specstrip` | Mono spec line for hero panels (e.g. domain · status · format). |
| `.band` | Full-width content band inside a section. |

---

## 5. Figures (`components/figures.tsx`)

Crafted, accurate, dependency-free SVG — no chart library, no stock art.

- **`SectionIndex({ n, label })`** — renders `.sx`.
- **`Reticle({ children })`** — wraps content in registration marks.
- **`Pull({ children, wide })`** — editorial statement.
- **`ApertureMotif()`** — concentric rings + crosshair + rotated iron square,
  echoing the real Offensor mark. The hero signature.
- **`ArchitectureDiagram()`** — accurate schematic of the real system:
  FOUNDATIONS (platform-core, data · RLS tenancy, iam · RBAC/ABAC,
  assets · audit · events, evidence-schema) → BACKBONES & PRODUCTS (Proof,
  Engine, and the twelve products) → API gateway → EXPERIENCE (Command Centre,
  Console, Website). One iron wire traces the evidence path. Rendered
  full-width in a reticle panel so the wires stay legible.
- **`EvidenceFlowDiagram()`** — Finding → signed evidence → Offensor Score →
  control coverage. Labelled illustrative; it depicts the real pipeline shape,
  not fabricated numbers.

Rule: a figure may only depict something the platform actually does. If a value
would be invented, it is omitted or the figure is labelled illustrative.

---

## 6. Core components (`components/primitives.tsx`, `Shell.tsx`, `Brand.tsx`, `icons.tsx`)

- **Layout:** `Container`, `Section` (tone-aware), `Eyebrow`, `SectionHead`,
  `CtaBand`.
- **Actions:** `Button` (primary/secondary), `TextLink`.
- **Reveal:** IntersectionObserver progressive reveal with a robust fallback —
  on mount, anything already in view shows immediately; a guaranteed
  `setTimeout` fallback guarantees nothing stays hidden. (This fixed a W1 bug
  where most reveals never fired and cards were invisible in captures.)
- **Shell:** `Header` (brand, nav, products mega-menu with Escape/outside-click
  close, mobile nav, CTA), `Footer`, skip link, `<main id="main">`.
- **Brand:** `Mark` — the real Offensor aperture mark (two interlocking arcs +
  rotated iron square), class-based fills for theming.
- **Icons:** a small, dependency-free 1.6px-stroke set
  (`ArrowRight`, `Caret`, `Check`, `Menu`, `Close`, `Shield`, `Lock`, `Layers`,
  `Fingerprint`, `Grid`, `Flow`, `Broadcast`) plus a distinct **`ProductGlyph`**
  per product. Every card grid uses distinct glyphs — no repeated icon across a
  grid (a W2.5 refinement to the shared-foundations cards).

---

## 7. Page patterns

**Homepage** (`pages/Home.tsx`): Hero with `ApertureMotif` + a reticle-framed
evidence panel + `signalrow` → §01 Positioning (`Pull` + value grid) → §02
Architecture (full-width `ArchitectureDiagram` in a reticle panel) → §03
Ecosystem (12 products) → §04 Evidence band (ink, `EvidenceFlowDiagram`) → §05
Differentiators (`.diff`) → §06 Domains → §07 Command highlight → `CtaBand`.

**Platform** (`pages/Platform.tsx`): "One integrated platform, not a bag of
tools." → §Architecture shared-foundations grid (six distinct glyphs) →
ecosystem by group → honest "how it fits together" note.

**Product page** (`pages/ProductPage.tsx`): the storytelling template every
product follows —
1. Hero: breadcrumb, glyph + honest status badge, kicker, name, summary, CTAs,
   reticle panel with spec strip + capabilities.
2. §01 **Problem** — `Pull` + the answer.
3. §02 **How it works** — numbered `.steps` + integration note.
4. §03 **What makes it different** — dark band, `.diffs` + honest-scope note.
5. §04 **Business value** — `.values` + reticle CTA aside.
6. Related products → `CtaBand`.

Narrative content lives in `content/product-stories.ts`
(`problem`, `answer`, `how[]`, `differentiation[]`, `value[]`) — accurate, no
fabricated metrics.

**Contact/demo** (`pages/Contact.tsx`): real form (POST `/api/leads` →
`website_leads`), honeypot, success state, and a "what to expect" aside that
truthfully states onward email/CRM delivery is still being connected while the
request is durably recorded.

---

## 8. Honesty guardrails (design-level)

- Every product status badge reflects `content/products.ts` status, which is
  kept in sync with `OFFENSOR_MASTER_EXECUTION_PLAN.md` (the canonical status
  source — not the stale catalogue).
- DarkWatch carries its "eleven licensed + simulated demo … awaiting
  credentials" note; Sovereign its "declared/attested, not enforced" note.
- No metric, customer, certification, integration or screenshot is invented.
- Success messages are never treated as proof a form works — the form is tested
  end-to-end against the real backend (`services/api/test/leads-api.test.ts`,
  plus a live browser submission in `scripts/website-capture.cjs`).

---

## 9. Build, test, review

- **Build:** `pnpm --filter @offensor/website build` → client bundle, SSR
  bundle, then `prerender.mjs` writes one static HTML per route + per-page
  meta, `sitemap.xml`, `robots.txt`, `404.html` (15 routes).
- **Preview:** `pnpm --filter @offensor/website preview` on `:4175`.
- **Tests:** `pnpm --filter @offensor/website test` (content/route integrity).
- **Visual review:** `scripts/website-capture.cjs` (desktop + mobile, DPR 2,
  mega-menu, live form submission).

---

## 10. Status

The precision-instrument system is the **approved design foundation**.
Verified at W2.5: workspace typecheck clean, workspace build clean, **394 tests
pass**, and a founder-level visual pass across homepage, platform, product
pages and contact. W3–W6 page families extend this system without re-deciding
it.

Production deployment remains **explicitly blocked** on Cloudflare credentials
and the GitHub default-branch switch to `main` — both tracked separately. A
completed website build is not a completed production deployment.
