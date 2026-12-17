/**
 * Industry pages — how Offensor's real, shipped capabilities apply to the
 * pressures of a given sector. These pages describe generic, well-understood
 * sector characteristics and map them to actual products. They deliberately
 * contain NO fabricated market statistics, named customers, logos or claims of
 * sector-specific certification. Every product reference is a shipped product.
 */
import type { ProductKey } from "./products.js";

export interface IndustryProductRef {
  key: ProductKey;
  role: string;
}

export interface Industry {
  slug: string;
  kicker: string;
  name: string;
  tagline: string;
  summary: string;
  /** Accurate, non-fabricated context for the sector. */
  context: string;
  /** The pressures the sector faces (qualitative, not invented numbers). */
  pressures: { title: string; text: string }[];
  /** How Offensor's capabilities apply. */
  approach: string;
  /** Concrete mapping steps. */
  how: { title: string; text: string }[];
  /** Business value for this sector. */
  value: string[];
  products: IndustryProductRef[];
  note?: string;
}

export const INDUSTRIES: Industry[] = [
  {
    slug: "financial-services",
    kicker: "Industry",
    name: "Financial services",
    tagline: "Provable security for a regulated, high-value target.",
    summary:
      "Financial institutions are among the most regulated and most targeted organisations in the world. Offensor gives them continuous, authorised validation and evidence that is provable to regulators, auditors and customers alike.",
    context:
      "Banks, insurers, payment providers and fintechs operate under intense regulatory scrutiny and are a constant target for sophisticated adversaries. They must demonstrate control effectiveness continuously, not annually, and to several audiences at once — regulators, auditors, partners and their own boards.",
    pressures: [
      { title: "Continuous regulatory scrutiny", text: "Control effectiveness has to be demonstrable on demand, across multiple frameworks, not reconstructed at audit time." },
      { title: "A high-value, constantly probed estate", text: "The attack surface is large, changes daily, and is under continuous pressure from capable adversaries." },
      { title: "Evidence that must withstand challenge", text: "When a regulator or auditor asks 'how do you know,' assertion is not enough — the answer has to hold up." },
    ],
    approach:
      "Offensor runs continuous authorised validation across the estate, turns every finding into cryptographically signed evidence, and maps that evidence to the frameworks financial institutions report against. Posture becomes something you can prove continuously, to every audience, rather than assemble once a year.",
    how: [
      { title: "Validate continuously", text: "Arena and Engine run authorised assessment on a cadence, so control effectiveness is demonstrated continuously rather than at a single point in time." },
      { title: "Prove every control", text: "Proof signs every finding; Compliance Hub maps it to the frameworks you report against, so control coverage is backed by verifiable records." },
      { title: "Project and prioritise exposure", text: "Forecast tiers exposure by impact so remediation effort goes where it reduces real risk, which matters when the estate is large." },
      { title: "Report with confidence", text: "Command Centre gives leadership one operating picture to take to the board and to regulators — current and evidence-backed." },
    ],
    value: [
      "Control effectiveness demonstrable continuously, not annually",
      "Evidence that withstands regulator and auditor challenge",
      "Framework coverage backed by signed records",
      "One operating picture for board and regulatory reporting",
    ],
    products: [
      { key: "arena", role: "Continuous validation" },
      { key: "compliance", role: "Framework control mapping" },
      { key: "proof", role: "Signed, defensible evidence" },
      { key: "command", role: "Board and regulatory reporting" },
    ],
  },
  {
    slug: "government",
    kicker: "Industry",
    name: "Government & public sector",
    tagline: "Authorised assessment with sovereignty taken seriously.",
    summary:
      "Government and public-sector organisations carry a duty of care for citizen data and critical services, often under sovereignty and residency constraints. Offensor pairs authorised assessment with a sovereign deployment posture — described exactly as it is.",
    context:
      "Public-sector bodies protect citizen data and essential services, frequently under explicit requirements around data residency, sovereignty and chain of authorisation. They need rigorous, defensible security assessment that respects those constraints rather than working around them.",
    pressures: [
      { title: "Sovereignty and residency", text: "Where data and workloads live, and who can touch them, is a hard requirement — not a preference." },
      { title: "Authorisation discipline", text: "Assessment of government systems must be strictly bounded by authorisation, with scope enforced, not assumed." },
      { title: "Defensible, auditable evidence", text: "Public accountability means findings and decisions have to be recorded, attributable and defensible." },
    ],
    approach:
      "Engine enforces scope and authorisation as a technical control through its safety kernel. Sovereign expresses a sovereign deployment posture with an explicit, honest distinction between what is declared and attested and what is technically enforced. Proof makes every finding attributable and verifiable, which matters where public accountability is the standard.",
    how: [
      { title: "Bound assessment by authorisation", text: "Engine's safety kernel keeps assessment strictly within approved scope — a technical control, suited to sensitive government systems." },
      { title: "State the sovereign posture plainly", text: "Sovereign expresses deployment and sovereignty posture, with a clear line between declared/attested and technically enforced controls." },
      { title: "Keep an attributable record", text: "An immutable, append-only audit log and signed evidence make every sensitive action attributable and verifiable." },
      { title: "Report to oversight", text: "Command Centre provides a coherent, evidence-backed picture suited to oversight and accountability." },
    ],
    value: [
      "Assessment bounded by enforced authorisation",
      "An honest, explicit sovereign deployment posture",
      "Attributable, verifiable evidence for public accountability",
      "Coherent reporting for oversight",
    ],
    products: [
      { key: "sovereign", role: "Sovereign deployment posture" },
      { key: "engine", role: "Authorised, scope-gated assessment" },
      { key: "proof", role: "Attributable, verifiable evidence" },
    ],
    note: "Sovereign expresses declared and attested sovereignty posture; it does not by itself technically enforce every residency control. That distinction is stated on the product and honoured here — Offensor does not overstate what sovereignty features enforce.",
  },
  {
    slug: "critical-infrastructure",
    kicker: "Industry",
    name: "Critical infrastructure",
    tagline: "Safety-first assessment for OT and essential systems.",
    summary:
      "Energy, utilities, transport and industrial operators run systems where a careless test can cause real-world harm. Offensor's OT & Critical Infrastructure domain is built as a read-only safe reference capability, with higher-impact actions gated.",
    context:
      "Operators of critical infrastructure run operational technology where availability and physical safety come before everything else. Security assessment here cannot look like IT penetration testing — a disruptive action against an OT system can have consequences in the physical world.",
    pressures: [
      { title: "Safety before everything", text: "An assessment technique that is routine in IT can be unacceptable against live OT. Safety is the first constraint, not an afterthought." },
      { title: "Availability sensitivity", text: "Essential services cannot absorb disruption, so assessment must be careful, bounded and reversible by design." },
      { title: "Converged IT and OT exposure", text: "Modern estates blur the line between IT and OT, widening the attack surface that has to be understood." },
    ],
    approach:
      "Offensor's OT & Critical Infrastructure domain ships as a read-only safe reference module, with live, higher-impact actions gated behind explicit authorisation. Engine's safety kernel enforces scope as a technical control. The result is exposure understanding without the recklessness that OT environments cannot tolerate.",
    how: [
      { title: "Assess safely by default", text: "The OT domain is a read-only safe reference capability; anything higher-impact is gated behind explicit authorisation and scope." },
      { title: "Enforce scope technically", text: "Engine's safety kernel keeps assessment strictly within approved boundaries — essential where mistakes have physical consequences." },
      { title: "See converged exposure", text: "Bring OT exposure into the same model as the rest of the estate, so the converged attack surface is understood as one picture." },
      { title: "Prioritise by impact", text: "Forecast tiers exposure by impact, so scarce maintenance windows are spent on what matters most." },
    ],
    value: [
      "Exposure insight without unsafe testing",
      "Scope enforced as a technical control",
      "Converged IT/OT attack surface understood together",
      "Remediation prioritised for constrained maintenance windows",
    ],
    products: [
      { key: "engine", role: "OT & Critical Infrastructure assessment domain" },
      { key: "forecast", role: "Impact-tiered exposure" },
      { key: "command", role: "One operating picture across IT and OT" },
    ],
    note: "The OT & Critical Infrastructure domain is deliberately a read-only safe reference module; live exploitation is gated. This conservative stance is the point — Offensor does not claim to run disruptive tests against live critical systems.",
  },
  {
    slug: "healthcare",
    kicker: "Industry",
    name: "Healthcare & life sciences",
    tagline: "Protect sensitive data and prove you are doing it.",
    summary:
      "Healthcare and life-sciences organisations hold some of the most sensitive data there is, across sprawling identity and cloud estates. Offensor assesses that exposure continuously and makes the resulting posture provable to regulators and partners.",
    context:
      "Providers, payers and life-sciences organisations handle highly sensitive personal and clinical data across complex, fast-growing identity and cloud environments. They face strict data-protection obligations and a steady stream of partners and auditors asking them to demonstrate control.",
    pressures: [
      { title: "Highly sensitive data", text: "Patient and research data demand a high bar for protection and for demonstrating that protection to others." },
      { title: "Sprawling identity and cloud estates", text: "Rapid cloud adoption and many identities widen the attack surface and the configuration exposure that has to be assessed." },
      { title: "Demonstrable data protection", text: "Regulators and partners increasingly want proof of control, not a signed statement that controls exist." },
    ],
    approach:
      "Engine's Identity & Cloud assessment domain targets exactly where healthcare exposure tends to concentrate. Proof turns findings into signed evidence, and Compliance Hub and Trust Centre make data-protection posture demonstrable to regulators, partners and patients.",
    how: [
      { title: "Assess identity and cloud exposure", text: "Engine's Identity & Cloud domain assesses the access and configuration exposure where sensitive data is most often reached." },
      { title: "Prove protection", text: "Proof signs the evidence; Compliance Hub maps it to the frameworks healthcare organisations report against." },
      { title: "Share with partners", text: "Trust Centre presents an attested data-protection posture to partners and auditors without exposing the underlying detail." },
      { title: "Watch exposure over time", text: "Arena and Forecast keep the picture current as the estate grows and changes." },
    ],
    value: [
      "Exposure assessed where sensitive data is actually reached",
      "Data-protection posture that is demonstrable, not just stated",
      "A shareable trust posture for partners and auditors",
      "A picture that stays current as the cloud estate grows",
    ],
    products: [
      { key: "engine", role: "Identity & Cloud assessment domain" },
      { key: "compliance", role: "Data-protection framework mapping" },
      { key: "trust", role: "Attested posture for partners" },
    ],
  },
  {
    slug: "technology",
    kicker: "Industry",
    name: "Technology & SaaS",
    tagline: "Earn customer trust and keep earning it.",
    summary:
      "Technology and SaaS companies live or die on customer trust and ship faster than anyone. Offensor gives them continuous validation, a credible customer-facing trust posture, and a way to assess the AI they are racing to build in.",
    context:
      "SaaS and technology companies deploy continuously, carry their customers' data, and are asked to prove their security in every enterprise sales cycle. They need security that moves at their pace and a trust story they can hand to prospects without a month of back-and-forth.",
    pressures: [
      { title: "Security questionnaires at every deal", text: "Enterprise prospects demand evidence of security posture, and answering each one by hand is a tax on every sales cycle." },
      { title: "Continuous shipping, continuous change", text: "A posture assessed once is meaningless for a product that changes daily." },
      { title: "AI shipped into the product", text: "AI features and agents are going into products quickly, bringing new attack surface that has to be assessed." },
    ],
    approach:
      "Arena validates posture continuously to match a continuous-delivery pace. Trust Centre turns security posture into a credible, shareable asset that shortens sales cycles. Engine's AI Agents domain brings the AI being shipped into the product into the same evidence-backed assessment workflow.",
    how: [
      { title: "Validate at delivery pace", text: "Arena and Engine run authorised assessment on a cadence that matches continuous delivery, so posture keeps up with the product." },
      { title: "Turn trust into an asset", text: "Trust Centre presents an attested posture prospects can review, replacing much of the questionnaire back-and-forth." },
      { title: "Assess the AI you ship", text: "Engine's scope-gated AI Agents domain assesses AI features and agents with the same discipline as the rest of the product." },
      { title: "Prove it", text: "Proof signs the evidence behind all of it, so the trust story is backed by verifiable records." },
    ],
    value: [
      "Posture that keeps pace with continuous delivery",
      "A trust posture that shortens enterprise sales cycles",
      "AI features assessed with real security discipline",
      "Evidence prospects can actually verify",
    ],
    products: [
      { key: "arena", role: "Continuous validation at delivery pace" },
      { key: "trust", role: "Customer-facing trust posture" },
      { key: "engine", role: "AI Agents assessment domain" },
    ],
  },
];

export const INDUSTRY_BY_SLUG: Record<string, Industry> = Object.fromEntries(
  INDUSTRIES.map((i) => [i.slug, i]),
);

export function industryPaths(): string[] {
  return INDUSTRIES.map((i) => `/industries/${i.slug}`);
}
