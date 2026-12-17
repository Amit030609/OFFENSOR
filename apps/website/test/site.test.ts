/**
 * Website integrity tests. These guard the two things most likely to drift and
 * mislead: the product catalogue (every product must be presented completely and
 * truthfully as shipped) and the route/meta table that drives SEO.
 */
import { describe, it, expect } from "vitest";
import { PRODUCTS, PRODUCT_GROUPS, productsInGroup, SECURITY_DOMAINS } from "../src/content/products.js";
import { ROUTES, matchRoute, allPaths, NOT_FOUND } from "../src/site/routes.js";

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

describe("routes & SEO meta", () => {
  it("prerenders home, platform, contact and one page per product", () => {
    const paths = allPaths();
    expect(paths).toContain("/");
    expect(paths).toContain("/platform");
    expect(paths).toContain("/contact");
    for (const p of PRODUCTS) expect(paths).toContain(`/products/${p.key}`);
    // 1 home + 1 platform + 1 contact + 12 products
    expect(paths).toHaveLength(15);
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
