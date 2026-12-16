# Offensor — Design System & UI Transformation Spec

_Last updated: 2026-12-16._

This is both the record of the shared design system and the **specification for
the UI/UX transformation** (M5+). The goal is a next-generation cybersecurity
command experience with a distinctive Offensor identity — not a generic
dashboard, not a competitor clone.

## Brand foundations (implemented in `@offensor/design-system`)

| Token | Value | Use |
| --- | --- | --- |
| `--ofs-obsidian` / ink | `#0A0B0E` | primary dark surface / text on light |
| `--ofs-paper` | `#F4F4F1` | light surface |
| `--ofs-iron` (accent) | `#FF3D2E` | brand accent, focus, critical |
| Sans | **Geist** | UI type |
| Mono | **Geist Mono** | hashes, ids, code, evidence |
| Radius `pill` | `999px` | buttons |
| Radius card | `16px` | cards/panels |

Assets: the **real offensor.com logo / mark** and bundled Geist fonts ship in the
package. The system exposes `ofs-*` CSS classes and `--ofs-*` tokens. **Never**
substitute a generic shield logo; if an asset is missing, raise a brand-asset
requirement rather than inventing one.

## Design principles

- **Intelligence over decoration.** Every pixel earns its place; no decorative
  gradients, glassmorphism, or animations without purpose.
- **Clarity under complexity.** Make hard security operations legible: what am I
  looking at, why it matters, what to do next, what happened when I acted.
- **Honesty in the UI.** No fabricated metrics or live-activity theatre. Sample
  data is clearly labelled demo. Empty states give a real next action.
- **Precision & restraint.** Tight type scale, generous but not empty space,
  mono for machine data, iron used sparingly as a signal.

## Component coverage (target; M5 builds these as shared primitives)

Buttons · inputs/forms (with accessible validation) · navigation (global + product
+ org) · data tables (sort/filter/paginate) · filters · modals · drawers ·
notifications/toasts · charts · status indicators (severity/trust/freshness) ·
empty states · loading states (skeletons) · error states · command palette ·
breadcrumbs · tabs. All themeable light/dark; all keyboard-navigable with visible
focus and sufficient contrast (WCAG AA target).

## Visualisations (data-backed only)

Posture trend lines · severity distributions · control-coverage heatmaps ·
evidence provenance chains · campaign timelines · exposure concentration · AI/asset
relationship graphs. Each must be driven by real API data and be interactive and
explainable. No placeholder charts presented as real data.

## Application shell (M5)

Unified shell hosting all products: global nav with **product switcher**,
**organisation switcher**, **global search / command palette**, **notifications**,
user profile, contextual help, breadcrumbs, activity. Navigation is consistent
across products; products/capabilities appear by subscription, role, deployment
and permissions. Responsive from large desktop to mobile browser.

## Review process

Every major UI milestone is run in a real browser (pre-installed Chromium +
Playwright), screenshotted at desktop and mobile, and captured in a visual review
document before being declared complete. Current reference screenshots for Proof
live in `docs/screenshots/`.

---

## Implementation status (M5)

This design system is implemented and shipped in two layers:

1. **`@offensor/design-system`** — the brand foundation: the real offensor.com
   palette (obsidian / paper / iron), Geist + Geist Mono, and typed tokens
   exposed as `--ofs-*` CSS variables plus `ofs-*` primitives (buttons, cards,
   pills, inputs, tables). Contrast and token↔CSS consistency are unit-tested.
2. **`apps/console` (`cx-*` layer)** — the application shell and product UI
   (top bar, product switcher, contextual sidebar, tiles, gauge, severity bars,
   sparklines, drawers, toasts, empty/loading/error states). It **invents no new
   colours or fonts** — every value derives from `--ofs-*` tokens — and is
   responsive (desktop → mobile) with `:focus-visible`, a skip link and
   `prefers-reduced-motion` support.

Reviewed in a real browser at desktop (1440×900) and mobile (390×844);
screenshots in [`screenshots/console/`](screenshots/console/). See
[`docs/CONSOLE.md`](docs/CONSOLE.md).
