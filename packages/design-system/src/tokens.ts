/**
 * Offensor brand tokens.
 *
 * The palette values are taken VERBATIM from the live offensor.com stylesheet
 * (CSS custom properties --obs/--ink/--gra/--paper/--ir/--soft/--line/--card)
 * — not invented. Semantic tokens map those raw brand colours to UI roles so
 * every product renders one coherent brand. The CSS mirror of these values
 * lives in styles/tokens.css; tests assert the two stay in lock-step.
 */

/** Raw brand palette, exactly as published on offensor.com. */
export const palette = {
  /** Obsidian / ink — primary dark + text on light. */
  obsidian: "#0A0B0E",
  ink: "#0A0B0E",
  /** Graphite — raised dark surface. */
  graphite: "#17191E",
  /** Paper — primary light background. */
  paper: "#F4F4F1",
  /** Iron red — the single accent. Used sparingly. */
  iron: "#FF3D2E",
  /** Soft — muted/secondary text. */
  soft: "#4A4E57",
  /** Line — hairline borders/dividers on light. */
  line: "#DCDCD6",
  /** Card — near-white card surface on paper. */
  card: "#FFFFFD",
} as const;

export type PaletteName = keyof typeof palette;

/** Semantic roles (light theme is the product default; dark uses obsidian). */
export const semantic = {
  bg: palette.paper,
  surface: palette.card,
  surfaceRaised: palette.card,
  surfaceInverse: palette.obsidian,
  text: palette.ink,
  textMuted: palette.soft,
  textOnInverse: palette.paper,
  border: palette.line,
  borderStrong: palette.soft,
  accent: palette.iron,
  accentText: palette.card,
  focus: palette.iron,
  // Status colours derive from the brand: iron for critical, obsidian/soft for
  // neutral states; success/warn are tuned to sit beside iron without clashing.
  critical: palette.iron,
  high: "#E8552F",
  medium: "#C8892B",
  low: "#4A7A52",
  info: palette.soft,
  success: "#2E7D52",
} as const;

export const typography = {
  fontSans: `Geist, ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, Arial, sans-serif`,
  fontMono: `"Geist Mono", ui-monospace, SFMono-Regular, Menlo, Consolas, monospace`,
  weightRegular: 400,
  weightMedium: 500,
  weightSemibold: 600,
  // Modular-ish type scale (rem).
  size: {
    xs: "0.75rem",
    sm: "0.8125rem",
    base: "0.9375rem",
    md: "1rem",
    lg: "1.25rem",
    xl: "1.625rem",
    display: "2.5rem",
  },
  lineTight: 1.2,
  lineNormal: 1.55,
} as const;

/** 4px base spacing scale. */
export const spacing = {
  0: "0",
  1: "4px",
  2: "8px",
  3: "12px",
  4: "16px",
  5: "20px",
  6: "24px",
  8: "32px",
  10: "40px",
  12: "48px",
  16: "64px",
} as const;

/** Radii — 16px cards and pill controls, matching offensor.com. */
export const radius = {
  sm: "8px",
  md: "12px",
  lg: "16px",
  xl: "20px",
  pill: "999px",
  round: "50%",
} as const;

export const shadow = {
  sm: "0 1px 2px rgba(10,11,14,0.06)",
  md: "0 4px 16px rgba(10,11,14,0.08)",
  lg: "0 12px 40px rgba(10,11,14,0.12)",
} as const;

export const motion = {
  fast: "120ms",
  base: "200ms",
  slow: "320ms",
  ease: "cubic-bezier(0.2, 0, 0, 1)",
  easeOut: "cubic-bezier(0.16, 1, 0.3, 1)",
  easeSpring: "cubic-bezier(0.34, 1.56, 0.64, 1)",
} as const;

/**
 * Experience-layer effects (R1). Additive depth/signal/materiality built only
 * on the verbatim brand palette — the iron accent as "signal" (glow), obsidian
 * as layered depth, light surfaces with a refined focus ring. Mirrored in
 * styles/tokens.css as --ofs-* custom properties.
 */
export const effects = {
  accentStrong: "#E8341F",
  accentSoft: "rgba(255, 61, 46, 0.12)",
  accentGlow: "0 0 0 1px rgba(255, 61, 46, 0.35), 0 6px 24px rgba(255, 61, 46, 0.22)",
  ring: "0 0 0 3px rgba(255, 61, 46, 0.18)",
  gradIron: "linear-gradient(135deg, #FF5240 0%, #FF3D2E 45%, #E8341F 100%)",
  gradObsidian: "linear-gradient(180deg, #121419 0%, #0A0B0E 100%)",
  glassBg: "rgba(255, 255, 253, 0.72)",
  blur: "saturate(180%) blur(14px)",
  shadowHover: "0 10px 30px rgba(10, 11, 14, 0.10), 0 2px 6px rgba(10, 11, 14, 0.05)",
} as const;

// ---- WCAG contrast helpers (used by tokens tests) --------------------------

function channel(c: number): number {
  const s = c / 255;
  return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
}

export function relativeLuminance(hex: string): number {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) throw new Error(`invalid hex colour: ${hex}`);
  const n = parseInt(m[1]!, 16);
  const r = (n >> 16) & 0xff;
  const g = (n >> 8) & 0xff;
  const b = n & 0xff;
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
}

/** WCAG 2.1 contrast ratio between two hex colours (1..21). */
export function contrastRatio(a: string, b: string): number {
  const la = relativeLuminance(a);
  const lb = relativeLuminance(b);
  const [hi, lo] = la >= lb ? [la, lb] : [lb, la];
  return (hi + 0.05) / (lo + 0.05);
}

export const tokens = { palette, semantic, typography, spacing, radius, shadow, motion, effects } as const;
export type Tokens = typeof tokens;
