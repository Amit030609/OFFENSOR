/**
 * JSON-LD structured data for search engines. Deliberately conservative: it
 * describes the organisation and the page hierarchy, and invents nothing —
 * no fabricated ratings, social profiles, addresses, prices or review counts.
 */
import { SITE } from "../content/site.js";
import { PRODUCT_BY_KEY, type ProductKey } from "../content/products.js";
import { SOLUTION_BY_SLUG } from "../content/solutions.js";
import { INDUSTRY_BY_SLUG } from "../content/industries.js";

const ORG_ID = `${SITE.baseUrl}/#organization`;

function organization(): Record<string, unknown> {
  return {
    "@type": "Organization",
    "@id": ORG_ID,
    name: SITE.name,
    url: SITE.baseUrl,
    description: SITE.description,
    logo: `${SITE.baseUrl}/offensor-mark.svg`,
  };
}

function website(): Record<string, unknown> {
  return {
    "@type": "WebSite",
    "@id": `${SITE.baseUrl}/#website`,
    name: SITE.name,
    url: SITE.baseUrl,
    publisher: { "@id": ORG_ID },
  };
}

/** Human label for a path segment, used for breadcrumbs. */
function labelFor(path: string): string | null {
  if (path === "/") return "Home";
  if (path === "/platform") return "Platform";
  if (path === "/solutions") return "Solutions";
  if (path === "/industries") return "Industries";
  if (path === "/technology") return "Technology";
  if (path === "/ai") return "AI";
  if (path === "/security") return "Security & trust";
  if (path === "/integrations") return "Integrations";
  if (path === "/partners") return "Partners";
  if (path === "/resources") return "Resources";
  if (path === "/company") return "Company";
  if (path === "/contact") return "Request a demo";
  const prod = path.match(/^\/products\/(.+)$/);
  if (prod) return PRODUCT_BY_KEY[prod[1] as ProductKey]?.name ?? null;
  const sol = path.match(/^\/solutions\/(.+)$/);
  if (sol) return SOLUTION_BY_SLUG[sol[1]!]?.name ?? null;
  const ind = path.match(/^\/industries\/(.+)$/);
  if (ind) return INDUSTRY_BY_SLUG[ind[1]!]?.name ?? null;
  return null;
}

/** Build the breadcrumb trail for a path (null for the home page). */
function breadcrumb(path: string): Record<string, unknown> | null {
  if (path === "/") return null;
  const segments = path.split("/").filter(Boolean);
  const trail: { name: string; url: string }[] = [{ name: "Home", url: SITE.baseUrl }];

  // Parent hub for nested routes.
  if (segments[0] === "products") trail.push({ name: "Platform", url: `${SITE.baseUrl}/platform` });
  if (segments[0] === "solutions" && segments.length > 1) trail.push({ name: "Solutions", url: `${SITE.baseUrl}/solutions` });
  if (segments[0] === "industries" && segments.length > 1) trail.push({ name: "Industries", url: `${SITE.baseUrl}/industries` });

  const label = labelFor(path);
  if (!label) return null;
  trail.push({ name: label, url: `${SITE.baseUrl}${path}` });

  return {
    "@type": "BreadcrumbList",
    itemListElement: trail.map((t, i) => ({
      "@type": "ListItem",
      position: i + 1,
      name: t.name,
      item: t.url,
    })),
  };
}

/**
 * Returns the JSON-LD graph for a path as a `<script type="application/ld+json">`
 * string, already HTML-safe (no raw "<" that could break out of the script).
 */
export function structuredData(path: string): string {
  const graph: Record<string, unknown>[] = [organization(), website()];
  const crumb = breadcrumb(path);
  if (crumb) graph.push(crumb);

  const json = JSON.stringify({ "@context": "https://schema.org", "@graph": graph });
  // Escape "<", ">" and "&" so the JSON can never terminate the script element.
  const safe = json.replace(/</g, "\\u003c").replace(/>/g, "\\u003e").replace(/&/g, "\\u0026");
  return `<script type="application/ld+json">${safe}</script>`;
}
