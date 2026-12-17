/**
 * Product storytelling — the narrative layer the product pages tell on top of
 * the factual catalogue in products.ts: the problem, how it works, what makes it
 * different, and the business value. Content is specific and accurate to the
 * shipped platform; it introduces no new capability claims beyond products.ts
 * and fabricates no metrics, customers or outcomes.
 */
import type { ProductKey } from "./products.js";

export interface HowStep {
  title: string;
  text: string;
}
export interface Differentiator {
  title: string;
  text: string;
}
export interface ProductStory {
  /** The problem this product exists to solve. */
  problem: string;
  /** A one-line framing of Offensor's answer. */
  answer: string;
  /** How it works — an ordered, honest narrative (3 steps). */
  how: HowStep[];
  /** What makes it different (3). */
  differentiation: Differentiator[];
  /** Business value — outcomes a buyer cares about (not fabricated metrics). */
  value: string[];
}

export const PRODUCT_STORY: Record<ProductKey, ProductStory> = {
  command: {
    problem:
      "Security leaders run a dozen tools and still can't answer a simple question: what is our actual risk right now, and what should we do about it first? Every product has its own dashboard, and none of them agree.",
    answer: "One read-only operating picture composed from every product — nothing invented, everything traceable.",
    how: [
      { title: "Compose, don't copy", text: "The Command Centre reads each product's own live data through the same Row-Level-Security context the product uses. It stores no duplicate truth; every number resolves back to a source record." },
      { title: "Consolidate and prioritise", text: "Findings from signed Proof evidence and DarkWatch exposure are merged, de-duplicated and ranked by a transparent risk model whose factors you can see — severity, whether it's proven, recency and product weighting." },
      { title: "Act and track", text: "Notifications are raised only from real events; remediation is tracked with an append-only history. The executive and technical views are the same truth at two altitudes." },
    ],
    differentiation: [
      { title: "Traceable, not aggregated-away", text: "Every tile links to the record behind it. There is no opaque 'risk score' you have to take on faith." },
      { title: "Explainable prioritisation", text: "The ranking shows its working. Analysts can trust it; auditors can review it." },
      { title: "No invented state", text: "If there's no data, it says so. No live-activity theatre, no decorative widgets." },
    ],
    value: [
      "A single answer to 'where do we stand and what's next' for the board and the SOC alike.",
      "Less time reconciling dashboards; more time remediating what matters.",
      "A defensible, auditable account of how risk was prioritised and handled.",
    ],
  },
  proof: {
    problem:
      "Security work produces findings, slides and PDFs — assertions that are impossible to verify later. When an auditor, customer or board asks 'prove it', teams scramble, and trust erodes.",
    answer: "Turn every finding into a cryptographically signed, independently verifiable evidence record.",
    how: [
      { title: "Canonicalise & hash", text: "Each finding becomes an offensor.evidence/v1 record, canonicalised and protected with SHA-256 and a Merkle tree so any tampering is detectable." },
      { title: "Sign & score", text: "Records are Ed25519-signed with keys that never reach the browser, then rolled into the transparent, evidence-weighted Offensor Score." },
      { title: "Map & export", text: "Evidence maps to framework controls and exports as signed packages your auditor can verify independently — via the CLI or the API, without trusting Offensor." },
    ],
    differentiation: [
      { title: "Verifiable by anyone", text: "Verification needs no access to Offensor — the cryptography stands on its own." },
      { title: "The backbone, not a bolt-on", text: "Every other product emits Proof evidence, so provability is a platform property, not a feature of one tool." },
      { title: "A score you can defend", text: "The Offensor Score is derived from signed evidence and shows its inputs — not a black box." },
    ],
    value: [
      "Answer 'prove it' in seconds, with evidence that holds up to independent scrutiny.",
      "Shorten audits and customer security reviews with portable, signed evidence.",
      "Replace trust-us reporting with verify-it reporting.",
    ],
  },
  engine: {
    problem:
      "Offensive assessment is powerful and dangerous. Run it carelessly and you cause outages or exceed authorisation; lock it down and you learn nothing. Most tooling forces that trade-off on you.",
    answer: "Authorised assessment across six domains behind a safety kernel, with every finding signed as evidence.",
    how: [
      { title: "Authorise the scope", text: "Work is bounded by explicit authorisation scopes — what may run, against what. Trust Centre reads these same scopes as the single source of truth." },
      { title: "Run safely", text: "Assessment modules ship as read-only safe reference modules across six domains; live exploitation is gated behind authorisation, never assumed." },
      { title: "Emit evidence", text: "Every finding is ingested into Proof as a signed evidence record, with a full, auditable run history." },
    ],
    differentiation: [
      { title: "Safety is structural", text: "The authorisation kernel is in the architecture, not a checkbox — the platform can't act outside sanctioned scope." },
      { title: "Six domains, one model", text: "Web & API, Identity & Cloud, AI Agents, Quantum Exposure, Human Layer and OT — unified under one orchestration backbone." },
      { title: "Provable by default", text: "Because findings become signed evidence, assessment output is defensible, not just a report." },
    ],
    value: [
      "Run modern offensive assessment without betting the business on tooling discretion.",
      "Give legal and governance a single, truthful view of what was authorised.",
      "Turn assessment into durable, verifiable evidence instead of a point-in-time PDF.",
    ],
  },
  arena: {
    problem:
      "An annual pen test is a photograph of a moving target. Posture drifts the day after the testers leave, and leadership has no honest, continuous read on whether things are getting better or worse.",
    answer: "Continuous validation that trends real posture over time — and benchmarks honestly.",
    how: [
      { title: "Campaign", text: "Group and schedule Engine runs into validation campaigns so testing is continuous, not episodic." },
      { title: "Snapshot & trend", text: "Capture posture snapshots scored from real Proof evidence, and trend them so direction — improving, holding, declining — is unambiguous." },
      { title: "Benchmark honestly", text: "Compare against peers without inflated or invented comparisons; the numbers are real or they're not shown." },
    ],
    differentiation: [
      { title: "Evidence-scored, not vibe-scored", text: "Snapshots are computed from signed Proof evidence, so trends mean something." },
      { title: "Honest benchmarking", text: "No fabricated peer data — a rare and deliberate stance in this category." },
      { title: "Direction over drama", text: "The point is the trendline, not a scary single number." },
    ],
    value: [
      "Know whether security is actually improving, continuously — not once a year.",
      "Catch regressions in days, not at the next audit.",
      "Give the board a credible, trended story instead of a one-off result.",
    ],
  },
  forecast: {
    problem:
      "Security leaders plan budget and headcount against a rear-view mirror. By the time a trend is obvious in the dashboard, the quarter — and the opportunity to get ahead of it — is gone.",
    answer: "Probabilistic projections of where posture and exposure are heading, from real history.",
    how: [
      { title: "Learn from history", text: "Forecast reads Arena snapshot history and current Proof evidence — real signals, not assumptions." },
      { title: "Project probabilistically", text: "It produces probabilistic posture projections and an exposure outlook that concentrate attention where it's trending wrong." },
      { title: "Translate to planning", text: "Outputs become readiness tiers — a planning signal leaders can act on before the trend bites." },
    ],
    differentiation: [
      { title: "Grounded in your data", text: "Projections come from your own snapshot history, not a generic industry model." },
      { title: "Outlook, not oracle", text: "Probabilistic and honest about uncertainty — a planning aid, not a false promise." },
      { title: "Decision-ready", text: "Readiness tiers map directly to budget and roadmap conversations." },
    ],
    value: [
      "Plan proactively against where you're heading, not where you were.",
      "Defend budget asks with a data-backed exposure outlook.",
      "Spot deterioration early enough to act.",
    ],
  },
  compliance: {
    problem:
      "Compliance is usually a parallel universe of spreadsheets, disconnected from the security work that actually proves control effectiveness. Audits become archaeology, and 'evidence' is a folder of screenshots.",
    answer: "Framework control coverage computed from the same signed evidence your security work already produces.",
    how: [
      { title: "Adopt & own", text: "Adopt sourced, versioned frameworks and assign explicit control ownership — never invented content." },
      { title: "Overlay real evidence", text: "Control coverage is driven by the evidence→control mapping Proof already computes; governance overlays ownership and adoptions on top." },
      { title: "Assess immutably", text: "Assessments are append-only, so the compliance trail is accountable and audit-ready by construction." },
    ],
    differentiation: [
      { title: "Evidence-backed coverage", text: "Coverage reflects real, signed evidence — not a self-attested checklist." },
      { title: "No invented frameworks", text: "Content is sourced and versioned; gaps are shown honestly." },
      { title: "One source of truth", text: "Security and compliance read the same evidence, so they can't drift apart." },
    ],
    value: [
      "Turn audit prep from weeks of archaeology into a live, evidenced view.",
      "Show control effectiveness with proof, not screenshots.",
      "Keep compliance and security permanently in step.",
    ],
  },
  trust: {
    problem:
      "Customers and regulators increasingly ask hard questions about authorisation, consent, risk acceptance and assurance — and the answers live in people's heads, email threads and stale documents.",
    answer: "A single governance surface for authorised scope, consent, risk acceptance and assurance.",
    how: [
      { title: "Surface authorisation", text: "The authorisations surface reads Engine's authorisation scopes directly — the single source of truth for what is sanctioned." },
      { title: "Record consent & acceptance", text: "Consent and explicit risk-acceptance decisions are captured as records, not recollections." },
      { title: "Generate assurance", text: "Assurance documents snapshot the Offensor Score, evidence totals and framework coverage into something you can share." },
    ],
    differentiation: [
      { title: "Reads, doesn't re-state", text: "Authorisation comes straight from Engine, so governance can't contradict operations." },
      { title: "Decisions on record", text: "Risk acceptance is an auditable act, not a verbal agreement." },
      { title: "Assurance from evidence", text: "Documents are built on signed Proof data, not marketing." },
    ],
    value: [
      "Answer trust, consent and authorisation questions from one place.",
      "Make risk-acceptance accountable and reviewable.",
      "Produce credible assurance material on demand.",
    ],
  },
  elite: {
    problem:
      "Expert security engagements run on slide decks and inboxes. Scope, deliverables and remediation live in disconnected documents, and the evidence behind the work is hard to tie back to what was promised.",
    answer: "Engagement management that ties planning, deliverables and remediation to real, signed evidence.",
    how: [
      { title: "Onboard & scope", text: "Engagements onboard against explicit authorised scopes, so work stays inside sanctioned boundaries." },
      { title: "Deliver against evidence", text: "Deliverables reference signed Proof evidence, and Engine runs roll up into findings for a clear engagement picture." },
      { title: "Drive remediation", text: "Remediation is tracked to outcomes, not left in a report nobody revisits." },
    ],
    differentiation: [
      { title: "Evidence-linked delivery", text: "What's delivered points at verifiable evidence, not prose." },
      { title: "Scope-aware by design", text: "Planning is bounded by authorised scope from the start." },
      { title: "Outcome-tracked", text: "The engagement isn't done when the report ships — it's done when risk is handled." },
    ],
    value: [
      "Run expert engagements with evidence and accountability built in.",
      "Give customers a transparent, verifiable view of the work.",
      "Close the loop from finding to fix.",
    ],
  },
  sovereign: {
    problem:
      "Government and regulated organisations can't adopt security platforms that quietly move data across borders or hold the keys. 'Trust us' is a non-starter when sovereignty is a legal requirement.",
    answer: "Governed residency, in-country and air-gapped deployment, and customer-managed keys — rendered as a reviewable configuration.",
    how: [
      { title: "Declare residency", text: "Residency and deployment declarations capture where data lives, with out-of-region subprocessors flagged rather than hidden." },
      { title: "Hold your own keys", text: "A customer-managed key posture keeps control where it belongs." },
      { title: "Render the configuration", text: "Sovereign produces a reviewable deployment-configuration artifact — honest about what is declared and attested versus enforced." },
    ],
    differentiation: [
      { title: "Honest about the boundary", text: "We state plainly what this layer governs and attests versus what infrastructure enforces — no sovereignty theatre." },
      { title: "Flags, not silence", text: "Out-of-region processing is surfaced, not buried." },
      { title: "Built for scrutiny", text: "A configuration a government reviewer can actually read." },
    ],
    value: [
      "Pursue sovereign and government opportunities without compromising on residency.",
      "Give reviewers a clear, honest deployment posture.",
      "Keep key control with the customer.",
    ],
  },
  labs: {
    problem:
      "Threat research is only useful if you can trust it and tie it to your own environment. Most 'intelligence' is unversioned, unaccountable, and disconnected from the evidence in front of you.",
    answer: "Versioned, validated threat research that connects to Engine domains and your own signed evidence.",
    how: [
      { title: "Model & catalogue", text: "Threat models and technique libraries are maintained as structured, versioned research artefacts." },
      { title: "Validate before publishing", text: "Research moves through a validated publication flow — not an unaccountable blog post." },
      { title: "Connect to your data", text: "Advisories are keyed to Engine assessment domains and may cite your own signed Proof evidence." },
    ],
    differentiation: [
      { title: "Versioned & accountable", text: "Research has provenance and history, not just a publish date." },
      { title: "Tied to your environment", text: "Advisories can reference your real evidence, making them actionable." },
      { title: "Domain-aligned", text: "Keyed to the same six domains Engine assesses." },
    ],
    value: [
      "Ground decisions in research you can trust and trace.",
      "Connect external threat knowledge to your own posture.",
      "Reduce noise with validated, versioned intelligence.",
    ],
  },
  partners: {
    problem:
      "MSSPs and consultancies need to deliver across many customer tenants — but most multi-tenant tooling either leaks data across customers or hands the provider a super-tenant that customers can't audit or revoke.",
    answer: "Partner delivery across many tenants with no super-tenant and no bypass — every read inside the customer's own RLS context.",
    how: [
      { title: "Link explicitly", text: "Partner organisations are linked to specific customer tenants — only what the customer connects." },
      { title: "Delegate revocably", text: "Customers grant revocable, audited, per-tenant delegations; partners see consent-scoped portfolio roll-ups." },
      { title: "Read in-context", text: "Every cross-tenant read executes inside the customer's own Row-Level-Security context — there is no super-tenant and no bypass." },
    ],
    differentiation: [
      { title: "No super-tenant", text: "The provider never gets a God-mode view — a genuine architectural guarantee, not a promise." },
      { title: "Customer-controlled", text: "Access is granted and revoked by the customer, and every use is audited." },
      { title: "Any product, same rules", text: "Even DarkWatch delegates under the same consent model." },
    ],
    value: [
      "Deliver managed security across a portfolio without owning a risky super-tenant.",
      "Give customers auditable, revocable control over partner access.",
      "Win trust-sensitive deals that other multi-tenant models can't.",
    ],
  },
  darkwatch: {
    problem:
      "Your real attack surface extends far beyond your perimeter — leaked credentials, exposed assets, chatter on sources you can't lawfully touch yourself. Most teams are blind to it until it's used against them.",
    answer: "Lawful external exposure monitoring behind a clean provider framework, feeding the unified risk picture.",
    how: [
      { title: "Monitor lawfully", text: "DarkWatch is provider-agnostic: licensed sources integrate behind a clean boundary, with a clearly simulated demo source for evaluation." },
      { title: "Investigate as cases", text: "Exposure findings are managed as cases, with role-aware redaction of sensitive material." },
      { title: "Feed the picture", text: "Findings flow into the Command Centre's consolidated risk view and can be delegated to partners under the customer-controlled model." },
    ],
    differentiation: [
      { title: "Lawful by construction", text: "A provider framework and strict boundaries — not a scrape-everything black box." },
      { title: "Honest about sources", text: "Demo data is always flagged simulated; credentials are never stored in cleartext." },
      { title: "Part of one risk view", text: "Exposure isn't a side console — it's part of your consolidated risk." },
    ],
    value: [
      "See exposure beyond your perimeter before an attacker exploits it.",
      "Handle sensitive findings lawfully and with role-appropriate care.",
      "Fold external exposure into one prioritised risk picture.",
    ],
  },
};
