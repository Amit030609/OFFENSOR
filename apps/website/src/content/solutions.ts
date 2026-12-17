/**
 * Solutions — outcome-oriented entry points into the platform. Each solution is
 * a real combination of shipped products framed around a security outcome a
 * buyer actually has. Nothing here invents capability, metrics, customers or
 * integrations: every product reference maps to a shipped product in
 * products.ts, and honest scope limits are carried through.
 */
import type { ProductKey } from "./products.js";

export interface SolutionProductRef {
  key: ProductKey;
  role: string;
}

export interface Solution {
  slug: string;
  /** Short categorising eyebrow. */
  kicker: string;
  name: string;
  /** One tight line for cards and nav. */
  tagline: string;
  /** Two-to-three sentences for the hero and overview. */
  summary: string;
  /** The customer's problem, stated plainly. */
  problem: string;
  /** Why the usual approaches are insufficient. */
  inadequacy: string;
  /** What Offensor provides for this outcome. */
  provides: string;
  /** How it works, as concrete steps. */
  how: { title: string; text: string }[];
  /** Differentiated value and business outcomes. */
  value: string[];
  /** The shipped products that deliver this solution. */
  products: SolutionProductRef[];
  /** Optional factual signal row (no invented numbers). */
  signals?: { v: string; l: string }[];
  /** Optional honest scope note. */
  note?: string;
}

export const SOLUTIONS: Solution[] = [
  {
    slug: "continuous-validation",
    kicker: "Security outcome",
    name: "Continuous security validation",
    tagline: "Know your real posture every day, not once a year.",
    summary:
      "Replace the annual point-in-time test with continuous, authorised validation. Offensor runs assessment campaigns on a cadence, turns every finding into signed evidence, and tracks how your posture actually moves over time.",
    problem:
      "Most organisations learn their true security posture once a year, from a penetration test that is already out of date the day the report lands. Environments change daily — new services, new identities, new exposure — but the evidence of whether they are secure changes annually.",
    inadequacy:
      "Vulnerability scanners generate volume without proof or context, and annual engagements capture a single moment with no record of drift between them. Neither answers the question a board actually asks: is our posture getting better or worse, and can you prove it?",
    provides:
      "Offensor runs continuous, authorised validation. Engine performs assessment across six domains behind a safety kernel; every finding becomes an offensor.evidence/v1 record signed by Proof; Arena captures posture snapshots on a cadence and reports the trend. The result is a current, defensible picture that updates with your environment.",
    how: [
      { title: "Authorise and scope", text: "Define scope and authorisation once. Engine's safety kernel keeps every run inside it — no assessment happens outside what you have approved." },
      { title: "Assess continuously", text: "Engine runs authorised assessment across web & API, identity & cloud, and the other domains on the cadence you choose, not once a year." },
      { title: "Sign every finding", text: "Each finding is written as signed evidence — SHA-256 + Merkle integrity, Ed25519 signature — so it can be verified independently, not just trusted." },
      { title: "Track the trend", text: "Arena captures posture snapshots over time and reports movement, so you can see whether you are improving and show the evidence behind it." },
    ],
    value: [
      "A posture that is current, not a year stale",
      "Defensible, independently verifiable evidence for every finding",
      "A real trend line you can take to the board and to auditors",
      "Drift caught as it happens, not at the next annual test",
    ],
    products: [
      { key: "arena", role: "Continuous validation campaigns and posture trend" },
      { key: "engine", role: "Authorised assessment across six domains" },
      { key: "proof", role: "Signed, verifiable evidence for every finding" },
    ],
    signals: [
      { v: "6 domains", l: "Assessment coverage" },
      { v: "Ed25519", l: "Every finding signed" },
      { v: "On cadence", l: "Not once a year" },
      { v: "Trend", l: "Posture over time" },
    ],
  },
  {
    slug: "provable-compliance",
    kicker: "Security outcome",
    name: "Provable, audit-ready compliance",
    tagline: "Evidence you can prove, not screenshots you assemble.",
    summary:
      "Turn compliance from an annual scramble into a standing capability. Offensor maps cryptographically signed evidence to framework controls and lets you share an attested posture with customers — so audits get shorter and trust gets easier.",
    problem:
      "Compliance evidence is usually assembled by hand at audit time — screenshots, exported spreadsheets, and attestations that something was true on the day someone looked. The underlying claim is asserted, not proven, and reassembling it every cycle is expensive.",
    inadequacy:
      "GRC tools track control status by attestation and reminders, not by cryptographic proof. When an auditor or a customer asks 'how do you know,' the honest answer is often 'because we wrote it down' — which is exactly the gap Offensor was built to close.",
    provides:
      "Compliance Hub maps signed evidence from across the platform to the controls of the frameworks you report against. Trust Centre publishes an attested posture to customers and prospects. Because the evidence is signed by Proof, control coverage is backed by records that can be verified, not just claimed.",
    how: [
      { title: "Produce signed evidence", text: "Every product emits findings as signed evidence. There is no separate 'evidence collection' step bolted on at audit time — it is a by-product of running the platform." },
      { title: "Map to controls", text: "Compliance Hub maps that evidence to framework controls, so coverage is driven by what the platform actually observed, not by a manually maintained checklist." },
      { title: "Share with confidence", text: "Trust Centre presents an attested posture to customers and auditors, with the honest distinction between what is evidenced and what is attested kept intact." },
      { title: "Stand ready", text: "When an audit comes, the evidence is already there and already signed — the work is reviewing it, not reconstructing it." },
    ],
    value: [
      "Audit-ready evidence available on demand, not reassembled each cycle",
      "Control coverage backed by signed, verifiable records",
      "Shorter, calmer audits",
      "A credible, shareable trust posture for customers and prospects",
    ],
    products: [
      { key: "compliance", role: "Framework control mapping from signed evidence" },
      { key: "trust", role: "Customer-facing attested trust posture" },
      { key: "proof", role: "Cryptographically signed evidence backbone" },
    ],
    note: "Offensor maps evidence to framework controls and makes posture provable; it does not issue certifications. Certification remains the role of your accredited assessor — Offensor makes their job, and yours, far easier.",
  },
  {
    slug: "exposure-management",
    kicker: "Security outcome",
    name: "Continuous exposure management",
    tagline: "See your exposure, project it, and act on what matters first.",
    summary:
      "Understand your attack surface, where it is trending, and which exposure to fix first. Offensor combines authorised assessment, exposure projection and external monitoring into one prioritised, forward-looking view.",
    problem:
      "Security teams struggle to see their full exposure — across their own estate and beyond their perimeter — and even harder to know which of a thousand issues actually matters. Lists of vulnerabilities are not a plan.",
    inadequacy:
      "Scanners enumerate CVEs without business context or any sense of where exposure is heading. They tell you what is open today, not what it means, how it is trending, or what to do first.",
    provides:
      "Forecast models exposure and tiers risk so remediation is prioritised by impact, not by raw count. Engine grounds the picture in authorised assessment. DarkWatch extends visibility beyond the perimeter to external and surfaced exposure, so you are not only looking inward.",
    how: [
      { title: "Establish the baseline", text: "Engine's authorised assessment establishes what is actually exposed across your domains, as signed evidence rather than scanner noise." },
      { title: "Look outward", text: "DarkWatch monitors exposure beyond your perimeter and surfaces external signals, bringing the outside view alongside the inside one." },
      { title: "Project and tier", text: "Forecast projects how exposure is trending and tiers it by impact, so the list becomes a prioritised plan." },
      { title: "Act and re-measure", text: "Remediate the top tier, then re-measure — the loop closes with evidence, not assumption." },
    ],
    value: [
      "One prioritised view of exposure instead of a flat vulnerability list",
      "A forward projection, not just today's snapshot",
      "Visibility beyond your own perimeter",
      "Remediation effort spent where it changes your risk the most",
    ],
    products: [
      { key: "forecast", role: "Exposure projection and risk tiering" },
      { key: "darkwatch", role: "External and surfaced exposure monitoring" },
      { key: "engine", role: "Authorised assessment baseline" },
    ],
    note: "DarkWatch ships with one fully functional provider and a simulated-demo mode for the remaining licensed intelligence sources; those connect once their provider credentials are in place. The platform, schema and workflow are production-built today.",
  },
  {
    slug: "offensive-assessment",
    kicker: "Security outcome",
    name: "Authorised offensive assessment",
    tagline: "Offensive testing that is safe, repeatable and defensible.",
    summary:
      "Run offensive assessment with authorisation discipline built in. Offensor's safety-kernel-gated Engine, expert-led Elite engagements and research-grounded method give you adversarial insight you can trust and prove.",
    problem:
      "Offensive testing is where the hardest truths about security come from — but it is also where the most can go wrong. Running it safely, consistently, and strictly within authorisation is genuinely difficult, and the output is often a PDF that is hard to act on or verify.",
    inadequacy:
      "Ad-hoc red teaming and one-off engagements vary with whoever runs them, rarely enforce scope technically, and seldom leave signed, verifiable evidence. The insight is real but it is neither repeatable nor defensible.",
    provides:
      "Engine runs authorised assessment behind a safety kernel that enforces scope and authorisation as a technical control, not a promise. Elite delivers expert-led engagements on the same evidence backbone. Labs grounds the method in security research, so what the platform does is principled, not improvised.",
    how: [
      { title: "Scope as a control", text: "Authorisation and scope are enforced by Engine's safety kernel — live, higher-impact actions are gated, and nothing runs outside what you approved." },
      { title: "Assess across domains", text: "Engine covers web & API, identity & cloud, AI agents (scope-gated), quantum exposure, the human layer and OT — as read-only safe reference modules, with live exploitation gated." },
      { title: "Bring in expertise", text: "Elite engagements add expert-led offensive work on the same platform, so manual depth and platform rigour reinforce each other." },
      { title: "Prove the result", text: "Findings are signed evidence, so an offensive result can be verified and defended, not just read." },
    ],
    value: [
      "Offensive insight with authorisation enforced as a technical control",
      "Repeatable method instead of results that vary by operator",
      "Expert depth and platform rigour on one evidence backbone",
      "Findings you can verify and defend, not just a report",
    ],
    products: [
      { key: "engine", role: "Safety-kernel-gated authorised assessment" },
      { key: "elite", role: "Expert-led offensive engagements" },
      { key: "labs", role: "Research grounding the method" },
    ],
    note: "Offensor's assessment domains ship as read-only safe reference modules; live exploitation is gated behind explicit authorisation and scope. This is a deliberate safety stance, stated plainly rather than hidden.",
  },
  {
    slug: "unified-command",
    kicker: "Security outcome",
    name: "One security operating picture",
    tagline: "Every product, one operating picture, one place to decide.",
    summary:
      "Stop stitching a dozen consoles together to answer one question. Command Centre aggregates posture, evidence, remediation and notifications from across the platform into a single operating picture for the people who have to decide.",
    problem:
      "Security leaders answer to boards and regulators, but the information they need is scattered across tools that do not talk to each other. Assembling one coherent picture is a weekly manual exercise — and it is stale by the time it is done.",
    inadequacy:
      "SIEMs and dashboards aggregate alerts and logs, not provable posture across an entire security programme. They tell you what fired, not where you stand, what you can prove, and what is being done about it.",
    provides:
      "Because every Offensor product is built on the same shared foundations and evidence backbone, Command Centre can read them all. It aggregates posture, signed evidence, remediation tracking and notifications into one operating picture — not a bolt-on integration, but a native consequence of one platform.",
    how: [
      { title: "One platform, by design", text: "Every product shares identity, tenancy, assets, audit and the evidence backbone — so there is nothing to reconcile before it can be aggregated." },
      { title: "Aggregate the picture", text: "Command Centre pulls posture, evidence and exposure from across the products into a single view scoped to your organisation." },
      { title: "Track remediation", text: "Remediation and notifications are tracked in the same place, so the picture is not just where you stand but what is moving." },
      { title: "Decide and report", text: "One operating picture to make decisions from and to report upward — current, coherent and backed by evidence." },
    ],
    value: [
      "One place to look instead of a dozen consoles",
      "A picture that is coherent because the platform is one system",
      "Posture, evidence and remediation together, not in silos",
      "Board- and regulator-ready reporting without the weekly assembly",
    ],
    products: [
      { key: "command", role: "Cross-platform aggregation and operating picture" },
      { key: "proof", role: "The signed evidence it aggregates" },
      { key: "forecast", role: "Exposure and risk feeding the picture" },
    ],
  },
  {
    slug: "ai-security",
    kicker: "Security outcome",
    name: "Security for AI systems and agents",
    tagline: "Assess your AI exposure with the same evidence discipline.",
    summary:
      "Organisations are deploying AI systems and agents faster than they can secure them. Offensor's AI Agents assessment domain brings AI security into the same authorised, evidence-backed workflow as the rest of your estate.",
    problem:
      "AI systems and autonomous agents are moving into production quickly, with new and unfamiliar failure modes — prompt injection, tool and action abuse, data and model exposure. Most security programmes have no structured way to assess them.",
    inadequacy:
      "Traditional application security testing was not designed for agent behaviour, model boundaries or instruction-driven attack surface. Treating an AI agent like an ordinary web app misses most of what makes it risky.",
    provides:
      "Engine includes an AI Agents assessment domain, scope-gated like the rest of the platform, that brings AI systems into the same authorised, evidence-backed assessment workflow. Labs grounds the approach in research so the method keeps pace with a fast-moving field.",
    how: [
      { title: "Scope the AI system", text: "Define the AI system or agent and its authorised boundaries. The AI Agents domain is scope-gated — assessment stays strictly within what you approve." },
      { title: "Assess the real surface", text: "Bring AI-specific exposure into the same six-domain assessment model, as a read-only safe reference module with higher-impact actions gated." },
      { title: "Sign the findings", text: "AI findings become signed evidence like everything else, so AI exposure is tracked with the same rigour as the rest of your estate." },
      { title: "Keep pace", text: "Labs research keeps the method current as AI attack surface evolves — grounded in work, not in hype." },
    ],
    value: [
      "AI exposure assessed inside one evidence-backed workflow",
      "Scope and authorisation enforced for AI assessment too",
      "AI findings tracked with the same discipline as the rest of your estate",
      "A method grounded in research, not marketing",
    ],
    products: [
      { key: "engine", role: "AI Agents assessment domain (scope-gated)" },
      { key: "labs", role: "Research grounding the AI method" },
      { key: "proof", role: "Signed evidence for AI findings" },
    ],
    note: "AI security is delivered through Engine's scope-gated AI Agents assessment domain and is presented exactly as that — an assessment capability, not an autonomous AI defence product. Offensor does not make unverifiable AI claims.",
  },
];

export const SOLUTION_BY_SLUG: Record<string, Solution> = Object.fromEntries(
  SOLUTIONS.map((s) => [s.slug, s]),
);

export function solutionPaths(): string[] {
  return SOLUTIONS.map((s) => `/solutions/${s.slug}`);
}
