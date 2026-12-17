/**
 * The route table and per-route metadata. Every entry is a real, prerendered
 * URL. `meta` drives the document title, description, canonical and Open Graph
 * tags emitted at build time (see prerender.mjs) and updated on client nav.
 */
import type { ReactElement } from "react";
import { Home } from "../pages/Home.js";
import { Platform } from "../pages/Platform.js";
import { ProductPage } from "../pages/ProductPage.js";
import { Contact } from "../pages/Contact.js";
import { NotFound } from "../pages/NotFound.js";
import { PRODUCTS } from "../content/products.js";
import { SITE } from "../content/site.js";

export interface RouteMeta {
  title: string;
  description: string;
  /** Open Graph type; defaults to "website". */
  ogType?: string;
}

export interface RouteDef {
  path: string;
  element: ReactElement;
  meta: RouteMeta;
}

const productRoutes: RouteDef[] = PRODUCTS.map((p) => ({
  path: `/products/${p.key}`,
  element: <ProductPage productKey={p.key} />,
  meta: {
    title: `${p.name} — ${p.tagline} · ${SITE.name}`,
    description: p.summary,
    ogType: "article",
  },
}));

export const ROUTES: RouteDef[] = [
  {
    path: "/",
    element: <Home />,
    meta: {
      title: `${SITE.name} — ${SITE.tagline}`,
      description: SITE.description,
    },
  },
  {
    path: "/platform",
    element: <Platform />,
    meta: {
      title: `Platform — one integrated security platform · ${SITE.name}`,
      description:
        "One platform, twelve integrated products, shared identity, tenancy, evidence and audit. See how Offensor fits together, from authorised assessment to a unified command centre.",
    },
  },
  ...productRoutes,
  {
    path: "/contact",
    element: <Contact />,
    meta: {
      title: `Request a demo · ${SITE.name}`,
      description:
        "Talk to the Offensor team. Request a demo or start a conversation about authorised assessment, continuous validation, sovereign deployment or partner delivery.",
    },
  },
];

export const NOT_FOUND: RouteDef = {
  path: "__notfound__",
  element: <NotFound />,
  meta: {
    title: `Page not found · ${SITE.name}`,
    description: "The page you were looking for could not be found.",
  },
};

export function matchRoute(path: string): RouteDef {
  return ROUTES.find((r) => r.path === path) ?? NOT_FOUND;
}

/** All prerenderable paths (real pages only). */
export function allPaths(): string[] {
  return ROUTES.map((r) => r.path);
}
