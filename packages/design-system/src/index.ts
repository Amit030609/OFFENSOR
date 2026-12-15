/**
 * @offensor/design-system — the single source of Offensor's visual language.
 *
 * Exposes the typed brand tokens, plus resolvers for the vendored brand assets
 * (the real offensor.com logo and Geist fonts) and the stylesheet entry points.
 * Products import `styles/offensor.css` for the full system and use the `ofs-*`
 * classes and `--ofs-*` tokens.
 */

import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

export * from "./tokens.js";

/** Package root (dist/ and src/ are both one level below it). */
function packageRoot(): string {
  return join(dirname(fileURLToPath(import.meta.url)), "..");
}

/** Absolute path to a vendored asset, e.g. assetPath("offensor-mark.svg"). */
export function assetPath(relative: string): string {
  return join(packageRoot(), "assets", relative);
}

/** Absolute path to a stylesheet, e.g. stylePath("offensor.css"). */
export function stylePath(name: string): string {
  return join(packageRoot(), "styles", name);
}

/** Served sub-paths (for bundlers / static hosting). */
export const styleEntry = "styles/offensor.css" as const;
export const logoAsset = "assets/offensor-mark.svg" as const;

/** The real Offensor mark as an inline SVG string (for server-rendered shells). */
export function logoSvg(): string {
  return readFileSync(assetPath("offensor-mark.svg"), "utf8");
}
