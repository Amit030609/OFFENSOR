/**
 * Website integrity tests. These guard the two things most likely to drift and
 * mislead: the product catalogue (every product must be presented completely and
 * truthfully as shipped) and the route/meta table that drives SEO.
 */
import { describe, it, expect } from "vitest";
import { PRODUCTS, PRODUCT_GROUPS, productsInGroup, SECURITY_DOMAINS, PRODUCT_BY_KEY } from "../src/content/products.js";
import { ROUTES, matchRoute, allPaths, NOT_FOUND } from "../src/site/routes.js";
import { SOLUTIONS } from "../src/content/solutions.js";
import { INDUSTRIES } from "../src/content/industries.js";
import { structuredData } from "../src/site/structured-data.js";

describe("product catalogue", () => {
  it("lists exactly the twelve shipped products", () => {
    expect(PRODUCTS).toHaveLength(12);
    for (const p of PRODUCTS) expect(p.status).toBe("shipped");
  });

  it("gives every product the fields the pages rely on", () => {
    for (const p of PRODUCTS) {
      expect(p.name.length).toBeGreaterThan(1);
      expect(p.tagline.length).toBeGreaterThan(8);
      expect(p.summary.length).toBeGreaterThan(40);
      expect(p.capabilities.length).toBeGreaterThanOrEqual(3);
      expect(p.integrations.length).toBeGreaterThanOrEqual(1);
      expect(p.audience.length).toBeGreaterThan(8);
    }
  });

  it("assigns every product to a real group, and every group has products", () => {
    const groupKeys = new Set(PRODUCT_GROUPS.map((g) => g.key));
    for (const p of PRODUCTS) expect(groupKeys.has(p.group)).toBe(true);
    for (const g of PRODUCT_GROUPS) expect(productsInGroup(g.key).length).toBeGreaterThan(0);
  });

  it("covers the six Engine assessment domains", () => {
    expect(SECURITY_DOMAINS).toHaveLength(6);
  });
});

describe("solutions & industries content", () => {
  it("defines solutions that reference only real, shipped products", () => {
    expect(SOLUTIONS.length).toBeGreaterThanOrEqual(5);
    for (const s of SOLUTIONS) {
      expect(s.name.length).toBeGreaterThan(4);
      expect(s.summary.length).toBeGreaterThan(40);
      expect(s.problem.length).toBeGreaterThan(40);
      expect(s.inadequacy.length).toBeGreaterThan(40);
      expect(s.provides.length).toBeGreaterThan(40);
      expect(s.how.length).toBeGreaterThanOrEqual(3);
      expect(s.value.length).toBeGreaterThanOrEqual(3);
      expect(s.products.length).toBeGreaterThanOrEqual(1);
      for (const ref of s.products) expect(PRODUCT_BY_KEY[ref.key]).toBeDefined();
    }
  });

  it("defines industries that reference only real, shipped products", () => {
    expect(INDUSTRIES.length).toBeGreaterThanOrEqual(5);
    for (const ind of INDUSTRIES) {
      expect(ind.name.length).toBeGreaterThan(4);
      expect(ind.summary.length).toBeGreaterThan(40);
      expect(ind.context.length).toBeGreaterThan(40);
      expect(ind.pressures.length).toBeGreaterThanOrEqual(3);
      expect(ind.how.length).toBeGreaterThanOrEqual(3);
      expect(ind.value.length).toBeGreaterThanOrEqual(3);
      expect(ind.products.length).toBeGreaterThanOrEqual(1);
      for (const ref of ind.products) expect(PRODUCT_BY_KEY[ref.key]).toBeDefined();
    }
  });
});

describe("routes & SEO meta", () => {
  it("prerenders home, platform, contact, products, solutions, industries and the deep pages", () => {
    const paths = allPaths();
    expect(paths).toContain("/");
    expect(paths).toContain("/platform");
    expect(paths).toContain("/contact");
    expect(paths).toContain("/solutions");
    expect(paths).toContain("/industries");
    expect(paths).toContain("/technology");
    expect(paths).toContain("/ai");
    for (const c of ["/security", "/integrations", "/partners", "/resources", "/company"]) {
      expect(paths).toContain(c);
    }
    for (const p of PRODUCTS) expect(paths).toContain(`/products/${p.key}`);
    for (const s of SOLUTIONS) expect(paths).toContain(`/solutions/${s.slug}`);
    for (const i of INDUSTRIES) expect(paths).toContain(`/industries/${i.slug}`);
    // home + platform + contact + technology + ai + solutions hub + industries hub
    // + security + integrations + partners + resources + company (12 singletons)
    // + 12 products + N solutions + M industries
    expect(paths).toHaveLength(12 + PRODUCTS.length + SOLUTIONS.length + INDUSTRIES.length);
  });

  it("gives every route a non-empty title and description", () => {
    for (const r of ROUTES) {
      expect(r.meta.title.length).toBeGreaterThan(5);
      expect(r.meta.description.length).toBeGreaterThan(20);
    }
  });

  it("matches / to home and unknown paths to the 404 route", () => {
    expect(matchRoute("/")).toBe(ROUTES[0]);
    expect(matchRoute("/does-not-exist")).toBe(NOT_FOUND);
  });
});

describe("structured data (JSON-LD)", () => {
  function parse(path: string) {
    const html = structuredData(path);
    const m = html.match(/<script type="application\/ld\+json">([\s\S]*)<\/script>/);
    expect(m).not.toBeNull();
    const raw = m![1]!.replace(/\\u003c/g, "<").replace(/\\u003e/g, ">").replace(/\\u0026/g, "&");
    return JSON.parse(raw) as { "@graph": { "@type": string; itemListElement?: unknown[] }[] };
  }

  it("emits Organization and WebSite on every page", () => {
    const graph = parse("/")["@graph"];
    const types = graph.map((n) => n["@type"]);
    expect(types).toContain("Organization");
    expect(types).toContain("WebSite");
  });

  it("adds a breadcrumb trail on nested pages but not on home", () => {
    expect(parse("/")["@graph"].some((n) => n["@type"] === "BreadcrumbList")).toBe(false);
    const crumb = parse("/solutions/continuous-validation")["@graph"].find((n) => n["@type"] === "BreadcrumbList");
    expect(crumb).toBeDefined();
    // Home > Solutions > Continuous security validation
    expect(crumb!.itemListElement).toHaveLength(3);
  });

  it("escapes angle brackets so the JSON payload cannot break out of the script tag", () => {
    const html = structuredData("/");
    const inner = html.replace(/^<script type="application\/ld\+json">/, "").replace(/<\/script>$/, "");
    // The JSON payload itself must contain no raw angle brackets or ampersands.
    expect(inner).not.toMatch(/[<>&]/);
  });
});

describe("customer login entry point", () => {
  it("exposes a console login URL that targets a sign-in route", async () => {
    const { CONSOLE_LOGIN_URL } = await import("../src/content/site.js");
    // Must be an absolute URL to the console's sign-in (hash-routed) screen, so
    // the marketing site hands existing customers to the real console.
    expect(/^https?:\/\//.test(CONSOLE_LOGIN_URL)).toBe(true);
    expect(CONSOLE_LOGIN_URL).toContain("/#/login");
  });

  it("the shell renders a Customer login link pointing at the console", async () => {
    // Guard the wiring without a DOM: the Shell module must reference the
    // console login URL and label it "Customer login".
    const src = (await import("node:fs")).readFileSync(
      new URL("../src/components/Shell.tsx", import.meta.url),
      "utf8",
    );
    expect(src).toContain("CONSOLE_LOGIN_URL");
    expect(src).toContain("Customer login");
  });
});
