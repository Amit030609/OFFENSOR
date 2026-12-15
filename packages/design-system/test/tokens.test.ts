import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { palette, contrastRatio, relativeLuminance, logoSvg, tokens } from "../src/index.js";

const stylesDir = join(dirname(fileURLToPath(import.meta.url)), "..", "styles");
const tokensCss = readFileSync(join(stylesDir, "tokens.css"), "utf8");
const offensorCss = readFileSync(join(stylesDir, "offensor.css"), "utf8");

describe("brand palette (verbatim from offensor.com)", () => {
  it("matches the published brand values exactly", () => {
    expect(palette.obsidian).toBe("#0A0B0E");
    expect(palette.graphite).toBe("#17191E");
    expect(palette.paper).toBe("#F4F4F1");
    expect(palette.iron).toBe("#FF3D2E");
    expect(palette.soft).toBe("#4A4E57");
    expect(palette.line).toBe("#DCDCD6");
    expect(palette.card).toBe("#FFFFFD");
  });
});

describe("tokens.css mirrors the TypeScript tokens", () => {
  it("defines each raw palette colour with the same hex", () => {
    const map: Record<string, string> = {
      "--ofs-obsidian": palette.obsidian,
      "--ofs-graphite": palette.graphite,
      "--ofs-paper": palette.paper,
      "--ofs-iron": palette.iron,
      "--ofs-soft": palette.soft,
      "--ofs-line": palette.line,
      "--ofs-card": palette.card,
    };
    for (const [varName, hex] of Object.entries(map)) {
      expect(tokensCss).toContain(`${varName}: ${hex};`);
    }
  });

  it("exposes the font tokens", () => {
    expect(tokensCss).toContain("--ofs-font-sans: Geist");
    expect(tokensCss).toContain('--ofs-font-mono: "Geist Mono"');
    expect(tokensCss).toContain("--ofs-radius-pill: 999px");
    expect(tokensCss).toContain("--ofs-radius-lg: 16px");
  });

  it("the bundle imports fonts, tokens and primitives", () => {
    expect(offensorCss).toContain("./fonts.css");
    expect(offensorCss).toContain("./tokens.css");
    expect(offensorCss).toContain("./primitives.css");
  });
});

describe("accessibility — WCAG contrast", () => {
  it("primary text on background meets AAA (>=7)", () => {
    expect(contrastRatio(tokens.semantic.text, tokens.semantic.bg)).toBeGreaterThanOrEqual(7);
  });
  it("paper text on the obsidian shell meets AAA (>=7)", () => {
    expect(contrastRatio(palette.paper, palette.obsidian)).toBeGreaterThanOrEqual(7);
  });
  it("muted text on background meets AA body (>=4.5)", () => {
    expect(contrastRatio(palette.soft, palette.paper)).toBeGreaterThanOrEqual(4.5);
  });
  it("accent-label on the iron button meets AA large/bold (>=3.0)", () => {
    expect(contrastRatio(palette.card, palette.iron)).toBeGreaterThanOrEqual(3.0);
  });
  it("luminance rejects an invalid hex", () => {
    expect(() => relativeLuminance("not-a-color")).toThrow(/invalid hex/);
  });
  it("contrast of a colour with itself is 1", () => {
    expect(contrastRatio(palette.iron, palette.iron)).toBeCloseTo(1, 5);
  });
});

describe("brand assets", () => {
  it("logoSvg returns the real Offensor mark (obsidian fill, correct viewBox)", () => {
    const svg = logoSvg();
    expect(svg).toContain("<svg");
    expect(svg).toContain('viewBox="-6 -6 112 112"');
    expect(svg.toUpperCase()).toContain("#0A0B0E");
  });
});
