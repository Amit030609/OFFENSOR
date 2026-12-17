/**
 * The Offensor product ecosystem — the single source of truth for the website.
 *
 * Status and capability claims here are kept truthful against
 * OFFENSOR_MASTER_EXECUTION_PLAN.md (the canonical status source). Every product
 * listed is shipped: real backend domain, `/api` routes, automated tests and a
 * data-connected console UI. Honest limitations (e.g. DarkWatch's licensed
 * providers awaiting credentials, Sovereign's declared-not-enforced posture) are
 * stated on the product itself, never hidden. Do not add fabricated metrics,
 * customers, certifications or integrations to this file.
 */

export type ProductKey =
  | "command"
  | "proof"
  | "engine"
  | "arena"
  | "forecast"
  | "compliance"
  | "trust"
  | "elite"
  | "sovereign"
  | "labs"
  | "partners"
  | "darkwatch";

export type ProductGroupKey =
  | "unified"
  | "evidence"
  | "governance"
  | "exposure"
  | "delivery";

export interface ProductGroup {
  key: ProductGroupKey;
  label: string;
  blurb: string;
}

export interface Product {
  key: ProductKey;
  name: string;
  /** Short categorising label shown as an eyebrow. */
  kicker: string;
  group: ProductGroupKey;
  /** One tight line for cards and nav. */
  tagline: string;
  /** Two-to-three sentence summary for the product hero / overview. */
  summary: string;
  /** The verified build state. Every shipped product has the full chain. */
  status: "shipped";
  /** An honest, specific note about scope or current limits (optional). */
  note?: string;
  /** Concrete, real capabilities — no decorative claims. */
  capabilities: string[];
  /** How this product connects to the rest of the platform. */
  integrations: string[];
  /** A short "who it's for" framing. */
  audience: string;
}

export const PRODUCT_GROUPS: ProductGroup[] = [
  {
    key: "unified",
    label: "Unified command",
    blurb: "One operating picture across every product.",
  },
  {
    key: "evidence",
    label: "Evidence & validation",
    blurb: "Prove, orchestrate and continuously validate security posture.",
  },
  {
    key: "governance",
    label: "Governance & compliance",
    blurb: "Turn evidence into control coverage, assurance and authorised scope.",
  },
  {
    key: "exposure",
    label: "Exposure & research",
    blurb: "See what is exposed, and ground decisions in real threat research.",
  },
  {
    key: "delivery",
    label: "Delivery & deployment",
    blurb: "Expert engagements, partner delivery and sovereign deployment.",
  },
];

export const PRODUCTS: Product[] = [
  {
    key: "command",
    name: "Command Centre",
    kicker: "Unified command",
    group: "unified",
    tagline: "One operating picture across the entire platform.",
    summary:
      "The Command Centre composes a single, read-only operating picture over every Offensor product. It unifies posture, consolidates findings, prioritises risk transparently, searches across products, and tracks notifications and remediation — reusing each product's own data, inventing nothing.",
    status: "shipped",
    capabilities: [
      "Executive and technical views of a single organisation-wide posture",
      "Consolidated findings across Proof evidence and DarkWatch exposure",
      "Transparent, explainable risk prioritisation with visible factors",
      "Cross-product search over evidence, intelligence, advisories and engagements",
      "Notifications derived from real state and append-only remediation tracking",
    ],
    integrations: [
      "Reads the live read model of every product — Proof, Engine, Arena, Forecast, Compliance Hub, Trust Centre, Elite, Sovereign, Labs, Partners and DarkWatch",
      "Row-Level-Security-scoped; every figure is traceable to its source record",
    ],
    audience: "CISOs, security leaders and operators who need one place to look.",
  },
  {
    key: "proof",
    name: "Proof",
    kicker: "Evidence backbone",
    group: "evidence",
    tagline: "Cryptographically signed, verifiable security evidence.",
    summary:
      "Proof is the evidence backbone of the platform. Every finding produced anywhere in Offensor becomes a signed, canonicalised evidence record that Proof stores, verifies and scores — so security outcomes are provable, not asserted.",
    status: "shipped",
    capabilities: [
      "Canonical offensor.evidence/v1 records with SHA-256 + Merkle integrity",
      "Ed25519 signing and independent verification (CLI + API)",
      "The Offensor Score: a transparent, evidence-weighted posture grade",
      "Evidence-to-control mapping and signed, exportable evidence packages",
      "A dedicated customer-facing evidence console",
    ],
    integrations: [
      "Receives signed evidence from Engine, Arena, Forecast, Labs and more",
      "Feeds Compliance Hub control coverage and Trust Centre assurance documents",
    ],
    audience: "Security, assurance and audit teams who must show their work.",
  },
  {
    key: "engine",
    name: "Engine",
    kicker: "Assessment orchestration",
    group: "evidence",
    tagline: "Authorised assessment orchestration across six domains.",
    summary:
      "Engine is the orchestration backbone. It runs authorised assessments across six security domains behind a safety kernel, and emits every finding as signed Proof evidence. Live exploitation is scope-gated by design.",
    status: "shipped",
    note: "Assessment modules ship as read-only safe reference modules; live exploitation is gated behind explicit authorisation scopes.",
    capabilities: [
      "Six domains: Web & API, Identity & Cloud, AI Agents, Quantum Exposure, Human Layer, OT & Critical Infrastructure",
      "A safety kernel: authorised scopes govern what may run against what",
      "Every finding ingested into Proof as a signed evidence record",
      "Deterministic, auditable runs with full event history",
    ],
    integrations: [
      "Source of signed findings for Proof",
      "Authorisation scopes are the single source Trust Centre reads for its authorisations surface",
    ],
    audience: "Offensive and validation teams operating under clear authorisation.",
  },
  {
    key: "arena",
    name: "Arena",
    kicker: "Continuous validation",
    group: "evidence",
    tagline: "Continuous validation with honest benchmarking.",
    summary:
      "Arena turns point-in-time testing into continuous validation. It groups Engine runs into campaigns, captures posture snapshots over time, trends them, and benchmarks honestly against peers.",
    status: "shipped",
    capabilities: [
      "Validation campaigns that group and schedule Engine runs",
      "Posture snapshots scored from real Proof evidence",
      "Posture trends over time — improving, holding or declining",
      "Honest peer benchmarking (no inflated or invented comparisons)",
    ],
    integrations: [
      "Builds on Proof (evidence) and Engine (runs)",
      "Snapshot history feeds Forecast projections",
    ],
    audience: "Teams moving from annual tests to continuous assurance.",
  },
  {
    key: "forecast",
    name: "Forecast",
    kicker: "Predictive posture",
    group: "evidence",
    tagline: "Probabilistic posture projections and exposure outlook.",
    summary:
      "Forecast projects where posture is heading. From Arena snapshot history and current Proof evidence it produces probabilistic projections, an exposure outlook and readiness tiers — so leaders can plan, not just react.",
    status: "shipped",
    capabilities: [
      "Probabilistic posture projections from real snapshot history",
      "Exposure outlook that concentrates attention where it matters",
      "Readiness tiers that translate posture into a planning signal",
    ],
    integrations: ["Builds on Arena snapshots and Proof evidence"],
    audience: "Security leaders planning budget, headcount and roadmap.",
  },
  {
    key: "compliance",
    name: "Compliance Hub",
    kicker: "Control coverage",
    group: "governance",
    tagline: "Evidence-backed control coverage and gap analysis.",
    summary:
      "Compliance Hub turns signed evidence into framework control coverage. It manages framework adoptions and control ownership, runs immutable assessments, analyses gaps and reports — overlaying governance on the coverage Proof already computes.",
    status: "shipped",
    note: "Framework content is a sourced, versioned catalogue — never invented. Full libraries are expanded from authoritative sources.",
    capabilities: [
      "Framework adoptions and explicit control ownership",
      "Immutable, append-only assessments",
      "Gap analysis grounded in real evidence-to-control coverage",
      "Governance reporting over the Proof evidence chain",
    ],
    integrations: [
      "Overlays the evidence → control coverage Proof computes",
    ],
    audience: "GRC, compliance and audit-readiness teams.",
  },
  {
    key: "trust",
    name: "Trust Centre",
    kicker: "Governance surface",
    group: "governance",
    tagline: "Authorised scope, consent and assurance in one surface.",
    summary:
      "Trust Centre is the governance surface. It presents authorisation scopes (read from Engine as the single source of truth), consent and risk acceptance, and generates assurance documents that snapshot score, evidence totals and framework coverage.",
    status: "shipped",
    capabilities: [
      "Authorisations surface reading Engine scopes directly",
      "Consent and explicit risk acceptance records",
      "Assurance documents snapshotting score, evidence and coverage",
    ],
    integrations: [
      "Reads Engine authorisation scopes (single source of truth)",
      "Assurance documents draw on Proof score, evidence and framework coverage",
    ],
    audience: "Security governance, legal and customer-trust teams.",
  },
  {
    key: "elite",
    name: "Elite",
    kicker: "Expert engagements",
    group: "delivery",
    tagline: "Expert-led engagement management, end to end.",
    summary:
      "Elite manages expert-led security engagements: onboarding, planning against authorised scopes, deliverables that reference real evidence, and remediation — rolling runs up into findings for a clear engagement picture.",
    status: "shipped",
    capabilities: [
      "Engagement onboarding and scope-linked planning",
      "Deliverables that reference signed Proof evidence",
      "Run → finding roll-ups for an engagement overview",
      "Remediation tracking tied to outcomes",
    ],
    integrations: [
      "Links authorised scopes and rolls up Engine runs → findings",
      "Deliverables reference Proof evidence",
    ],
    audience: "Services teams and the customers they deliver for.",
  },
  {
    key: "sovereign",
    name: "Sovereign",
    kicker: "Sovereign deployment",
    group: "delivery",
    tagline: "Data residency, in-country and air-gapped deployment.",
    summary:
      "Sovereign governs how and where Offensor is deployed: data residency, in-country and air-gapped options, and customer-managed keys. It renders a deployment configuration artifact and flags out-of-region subprocessors.",
    status: "shipped",
    note: "Delivered as governance plus a rendered, honest deployment configuration — declarations are attested, not enforced by this layer. Infrastructure provisioning is a deployment-time activity.",
    capabilities: [
      "Residency and deployment declarations with out-of-region flagging",
      "Customer-managed key posture",
      "A rendered, reviewable deployment configuration artifact",
    ],
    integrations: ["Governs residency/deployment declarations across the platform"],
    audience: "Government, regulated and sovereignty-sensitive organisations.",
  },
  {
    key: "labs",
    name: "Labs",
    kicker: "Threat research",
    group: "exposure",
    tagline: "Versioned, validated threat research.",
    summary:
      "Labs is the research layer: threat models, technique libraries and versioned research artefacts, with validated publication. Advisories are keyed to Engine assessment domains and may cite an organisation's own signed evidence.",
    status: "shipped",
    capabilities: [
      "Threat models and technique libraries",
      "Versioned research artefacts with a validated publication flow",
      "Advisories keyed to Engine assessment domains",
    ],
    integrations: [
      "Advisories map to Engine domains and may cite the org's own Proof evidence",
    ],
    audience: "Threat researchers and security teams who need grounded intelligence.",
  },
  {
    key: "partners",
    name: "Partners",
    kicker: "Partner & MSSP delivery",
    group: "delivery",
    tagline: "Multi-tenant partner delivery without a super-tenant.",
    summary:
      "Partners enables MSSP and partner delivery across many customer tenants. Partner orgs see consent-scoped portfolio roll-ups and operate under customer-granted, revocable delegations — every cross-tenant read runs inside the customer's own Row-Level-Security context. There is no super-tenant and no bypass.",
    status: "shipped",
    capabilities: [
      "Partner organisations with explicitly linked customer tenants",
      "Consent-scoped portfolio roll-ups",
      "Customer-granted, revocable, audited per-tenant delegations",
      "White-label delivery",
    ],
    integrations: [
      "Any product can be delegated (including DarkWatch) under the same model",
      "Every cross-tenant read executes in the customer's RLS context — no bypass",
    ],
    audience: "MSSPs, consultancies and partners delivering for many customers.",
  },
  {
    key: "darkwatch",
    name: "DarkWatch",
    kicker: "External exposure",
    group: "exposure",
    tagline: "Lawful external exposure and dark-web monitoring.",
    summary:
      "DarkWatch monitors external exposure through a lawful provider framework — leaked credentials, exposed assets and surface intelligence — and feeds findings into the unified risk picture. It is built provider-agnostic, with licensed sources integrated behind a clean boundary.",
    status: "shipped",
    note: "Ships with a lawful provider framework (eleven licensed integrations plus a clearly simulated demo source). Live licensed providers are awaiting commercial credentials; demo data is always flagged as simulated and no credentials are ever stored in cleartext.",
    capabilities: [
      "Provider-agnostic exposure monitoring behind a lawful framework",
      "Case management for exposure findings",
      "Exposure findings feed the Command Centre's consolidated risk view",
      "Delegatable to partners under the customer-controlled model",
    ],
    integrations: [
      "Exposure findings flow into Command Centre consolidated findings and risk",
      "Delegatable through Partners under revocable, audited access",
    ],
    audience: "Teams tracking exposure beyond their own perimeter.",
  },
];

export const PRODUCT_BY_KEY: Record<ProductKey, Product> = Object.fromEntries(
  PRODUCTS.map((p) => [p.key, p]),
) as Record<ProductKey, Product>;

export function productsInGroup(group: ProductGroupKey): Product[] {
  return PRODUCTS.filter((p) => p.group === group);
}

/** The six Engine assessment domains, presented accurately. */
export interface SecurityDomain {
  name: string;
  blurb: string;
}

export const SECURITY_DOMAINS: SecurityDomain[] = [
  { name: "Web & API", blurb: "Application and API attack surface." },
  { name: "Identity & Cloud", blurb: "Identity, access and cloud configuration exposure." },
  { name: "AI Agents", blurb: "AI system and agent security — scope-gated." },
  { name: "Quantum Exposure", blurb: "Cryptographic exposure to quantum advances." },
  { name: "Human Layer", blurb: "The human attack surface and social exposure." },
  { name: "OT & Critical Infrastructure", blurb: "Operational technology and critical systems." },
];
