import { StrictMode } from "react";
import { renderToString } from "react-dom/server";
import { App } from "./App.js";
import { matchRoute, allPaths } from "./site/routes.js";
import { SITE } from "./content/site.js";
import { structuredData } from "./site/structured-data.js";

export { allPaths };

function esc(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

/** Render one route to static HTML plus the <head> markup for that URL. */
export function render(url: string): { html: string; head: string } {
  const path = url.split("?")[0]!.replace(/\/+$/, "") || "/";
  const route = matchRoute(path);
  const { title, description } = route.meta;
  const canonical = `${SITE.baseUrl}${path === "/" ? "" : path}`;
  const ogType = route.meta.ogType ?? "website";

  const head = [
    `<title>${esc(title)}</title>`,
    `<meta name="description" content="${esc(description)}" />`,
    `<link rel="canonical" href="${esc(canonical)}" />`,
    `<meta property="og:site_name" content="${esc(SITE.name)}" />`,
    `<meta property="og:title" content="${esc(title)}" />`,
    `<meta property="og:description" content="${esc(description)}" />`,
    `<meta property="og:type" content="${esc(ogType)}" />`,
    `<meta property="og:url" content="${esc(canonical)}" />`,
    `<meta name="twitter:card" content="summary_large_image" />`,
    `<meta name="twitter:title" content="${esc(title)}" />`,
    `<meta name="twitter:description" content="${esc(description)}" />`,
    `<meta name="robots" content="index, follow, max-image-preview:large" />`,
    structuredData(path),
  ].join("\n    ");

  const html = renderToString(
    <StrictMode>
      <App path={path} />
    </StrictMode>,
  );
  return { html, head };
}
