/**
 * The simulated demo provider.
 *
 * This is the ONLY provider that may be "connected" without licensed
 * credentials, because it produces clearly-labelled DEMONSTRATION intelligence
 * so the product can be explored and demos are honest. Every record it returns
 * is marked `simulated: true` by the store and must be rendered as simulated.
 * It never emits cleartext credentials and never claims "confirmed" verification.
 */
import { createHash } from "node:crypto";
import {
  type DarkWebIntelProvider, type ProviderDescriptor, type ProviderConnection,
  type HealthResult, type SearchResult, type ProviderQuery, type NormalizedIntel,
} from "./sdk.js";
import type { IntelCategory } from "../types.js";

export const SIMULATED_PROVIDER_KEY = "simulated_demo";

const descriptor: ProviderDescriptor = {
  key: SIMULATED_PROVIDER_KEY,
  name: "Offensor Simulated Intelligence (Demo)",
  summary: "Clearly-labelled demonstration intelligence for exploring DarkWatch. Not a real source.",
  categories: [
    "dark_web_exposure", "credential_exposure", "ransomware_leak",
    "brand_protection", "threat_actor", "supply_chain", "ioc",
  ],
  provenance: "simulated_demo",
  requiresCredentials: false,
  coverageNote: "Simulated data only — every record is flagged as demonstration and must never be treated as real intelligence.",
};

/** Deterministic pseudo-reference so re-collection dedupes instead of duplicating. */
const ref = (parts: string[]) => "sim-" + createHash("sha256").update(parts.join("|")).digest("hex").slice(0, 16);

function recordsFor(query: ProviderQuery): NormalizedIntel[] {
  const out: NormalizedIntel[] = [];
  const v = query.value;
  const want = new Set(query.categories);
  const now = Date.now();
  const iso = (daysAgo: number) => new Date(now - daysAgo * 86400_000).toISOString();

  const push = (cat: IntelCategory, rec: Omit<NormalizedIntel, "category" | "sourceRef"> & { seed: string }) => {
    if (!want.has(cat)) return;
    const { seed, ...rest } = rec;
    out.push({ category: cat, sourceRef: ref([cat, v, seed]), ...rest });
  };

  push("credential_exposure", {
    seed: "cred1", recordType: "exposure_alert",
    title: `Corporate email addresses on ${v} referenced in a historical breach set (demo)`,
    summary: "A licensed provider would report exposed corporate email addresses tied to a known breach. No passwords are ever retrieved or stored.",
    severity: "high", confidence: "medium", verification: "provider_reported",
    assetRef: v, dataClassification: "restricted",
    indicators: [
      { type: "breach_name", value: "ExampleCorp-2021 (demo)" },
      { type: "email_ref", value: `17 addresses @${v} (count only)` },
    ],
    firstSeenAt: iso(420), lastSeenAt: iso(12),
  });

  push("brand_protection", {
    seed: "brand1", recordType: "exposure_alert",
    title: `Look-alike domain impersonating ${v} (demo)`,
    summary: "A typosquatting domain resolving to a cloned login page would be reported for takedown review.",
    severity: "high", confidence: "high", verification: "provider_reported",
    assetRef: v, dataClassification: "public",
    indicators: [
      { type: "lookalike_domain", value: `${v.replace(/\./, "-secure.")}` },
      { type: "url", value: `https://${v.replace(/\./, "-secure.")}/login` },
    ],
    firstSeenAt: iso(5), lastSeenAt: iso(1),
  });

  push("ransomware_leak", {
    seed: "ransom1", recordType: "provider_claim",
    title: `Ransomware group claim referencing the industry of ${v} (demo)`,
    summary: "An UNVERIFIED claim on a leak site. Presented as an alleged claim, not a confirmed breach.",
    severity: "medium", confidence: "low", verification: "unverified",
    assetRef: v, dataClassification: "restricted",
    indicators: [{ type: "actor_alias", value: "DemoLockers (demo)" }],
    firstSeenAt: iso(3), lastSeenAt: iso(3),
  });

  push("threat_actor", {
    seed: "actor1", recordType: "provider_claim",
    title: `Threat-actor chatter mentioning ${v}'s sector (demo)`,
    summary: "Forum discussion referencing the target sector; relevance only, no confirmed targeting.",
    severity: "low", confidence: "low", verification: "provider_reported",
    assetRef: v, dataClassification: "restricted",
    indicators: [{ type: "cve", value: "CVE-2024-00000 (demo reference)" }],
    firstSeenAt: iso(30), lastSeenAt: iso(7),
  });

  push("supply_chain", {
    seed: "supply1", recordType: "provider_claim",
    title: `Supplier breach disclosure potentially affecting ${v} (demo)`,
    summary: "A third-party disclosure that may create downstream exposure; connect vendor-risk review.",
    severity: "medium", confidence: "medium", verification: "provider_reported",
    assetRef: v, dataClassification: "restricted",
    indicators: [{ type: "domain", value: "supplier-example.com (demo)" }],
    firstSeenAt: iso(14), lastSeenAt: iso(9),
  });

  push("dark_web_exposure", {
    seed: "dark1", recordType: "exposure_alert",
    title: `Mentions of ${v} on monitored marketplace indices (demo)`,
    summary: "Aggregated provider index hits referencing the organisation. No marketplace content is retrieved.",
    severity: "medium", confidence: "low", verification: "provider_reported",
    assetRef: v, dataClassification: "restricted",
    indicators: [{ type: "other", value: "3 index hits (count only)" }],
    firstSeenAt: iso(60), lastSeenAt: iso(4),
  });

  push("ioc", {
    seed: "ioc1", recordType: "ioc",
    title: `Indicators associated with a campaign relevant to ${v} (demo)`,
    summary: "Structured indicators (IPs, hashes, domains) a feed would deliver for detection.",
    severity: "info", confidence: "medium", verification: "provider_reported",
    assetRef: v, dataClassification: "public",
    indicators: [
      { type: "ip", value: "203.0.113.10 (demo)" },
      { type: "file_hash", value: "da39a3ee5e6b4b0d3255bfef95601890afd80709 (demo)" },
      { type: "domain", value: "malicious-demo.example" },
    ],
    firstSeenAt: iso(2), lastSeenAt: iso(1),
  });

  return out;
}

export const simulatedProvider: DarkWebIntelProvider = {
  descriptor: () => descriptor,
  async health(_conn: ProviderConnection): Promise<HealthResult> {
    return { status: "ok", note: "Simulated demo provider — produces labelled demonstration intelligence only." };
  },
  async search(_conn: ProviderConnection, query: ProviderQuery): Promise<SearchResult> {
    return { records: recordsFor(query), simulated: true };
  },
};
