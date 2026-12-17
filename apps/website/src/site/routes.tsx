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
import { SolutionsHub, SolutionPage } from "../pages/Solutions.js";
import { IndustriesHub, IndustryPage } from "../pages/Industries.js";
import { Technology } from "../pages/Technology.js";
import { AI } from "../pages/AI.js";
import { Security } from "../pages/Security.js";
import { Integrations } from "../pages/Integrations.js";
import { Partners } from "../pages/Partners.js";
import { Resources } from "../pages/Resources.js";
import { Company } from "../pages/Company.js";
import { PRODUCTS } from "../content/products.js";
import { SOLUTIONS } from "../content/solutions.js";
import { INDUSTRIES } from "../content/industries.js";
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

const solutionRoutes: RouteDef[] = SOLUTIONS.map((s) => ({
  path: `/solutions/${s.slug}`,
  element: <SolutionPage slug={s.slug} />,
  meta: {
    title: `${s.name} — ${s.tagline} · ${SITE.name}`,
    description: s.summary,
    ogType: "article",
  },
}));

const industryRoutes: RouteDef[] = INDUSTRIES.map((i) => ({
  path: `/industries/${i.slug}`,
  element: <IndustryPage slug={i.slug} />,
  meta: {
    title: `${i.name} — ${i.tagline} · ${SITE.name}`,
    description: i.summary,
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
    path: "/solutions",
    element: <SolutionsHub />,
    meta: {
      title: `Solutions — start from the outcome you need · ${SITE.name}`,
      description:
        "Offensor solutions by security outcome: continuous validation, provable compliance, exposure management, authorised offensive assessment, a unified operating picture, and security for AI systems.",
    },
  },
  ...solutionRoutes,
  {
    path: "/industries",
    element: <IndustriesHub />,
    meta: {
      title: `Industries — built for the pressures of your sector · ${SITE.name}`,
      description:
        "How Offensor's shipped capabilities apply to financial services, government, critical infrastructure, healthcare and technology — mapped to real products, with no invented sector claims.",
    },
  },
  ...industryRoutes,
  {
    path: "/technology",
    element: <Technology />,
    meta: {
      title: `Technology & architecture — engineered so outcomes are provable · ${SITE.name}`,
      description:
        "Offensor's architecture: shared foundations, forced tenant isolation (RLS), RBAC/ABAC, signed and verifiable evidence (SHA-256, Merkle, Ed25519), authorised orchestration behind a safety kernel, and immutable audit.",
    },
  },
  {
    path: "/ai",
    element: <AI />,
    meta: {
      title: `AI — used with discipline, not as decoration · ${SITE.name}`,
      description:
        "How Offensor treats AI: as a security surface you assess through Engine's scope-gated AI Agents domain, and as a tool used carefully inside the platform — grounded, cited, and never fabricating.",
    },
  },
  {
    path: "/security",
    element: <Security />,
    meta: {
      title: `Security & trust — a security company has to be secure · ${SITE.name}`,
      description:
        "How Offensor protects your data: forced tenant isolation (RLS), least-privilege RBAC/ABAC, signed tamper-evident evidence, immutable audit, a safety-first assessment stance, and responsible disclosure.",
    },
  },
  {
    path: "/integrations",
    element: <Integrations />,
    meta: {
      title: `Integrations — built to connect on one contract · ${SITE.name}`,
      description:
        "Offensor integrates through one versioned evidence schema and a single API gateway. See exactly what connects today, what is awaiting credentials, and what is planned — with no fabricated integrations.",
    },
  },
  {
    path: "/partners",
    element: <Partners />,
    meta: {
      title: `Partners & MSSP — deliver provable security at scale · ${SITE.name}`,
      description:
        "For MSSPs, consultancies and delivery partners: run Offensor across many customers on one platform, with per-customer isolation, verifiable evidence and one operating picture over your whole book.",
    },
  },
  {
    path: "/resources",
    element: <Resources />,
    meta: {
      title: `Resources — everything you need to evaluate us · ${SITE.name}`,
      description:
        "No gated whitepapers. The pages that let a serious buyer understand what Offensor is, how it works, how evidence is signed and verified, and where its honest boundaries are.",
    },
  },
  {
    path: "/company",
    element: <Company />,
    meta: {
      title: `Company — we exist to make security provable · ${SITE.name}`,
      description:
        "Offensor is building one integrated platform for provable cybersecurity. Our principles: evidence over assertion, honesty as a product requirement, safety before capability, and one system by design.",
    },
  },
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
