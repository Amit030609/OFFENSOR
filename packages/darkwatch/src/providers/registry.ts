/**
 * The DarkWatch provider catalogue.
 *
 * Candidate lawful intelligence providers from the directive's evaluation list,
 * each registered as a descriptor with a working adapter. These are CANDIDATES
 * for evaluation, not endorsements or live integrations: every real provider is
 * `not_connected` until licensed credentials and a commercial agreement exist,
 * and its adapter refuses collection until then. The simulated demo provider is
 * the only source that produces (clearly-labelled) data without credentials.
 */
import type { DarkWebIntelProvider, ProviderDescriptor } from "./sdk.js";
import { licensedProvider } from "./licensed.js";
import { simulatedProvider, SIMULATED_PROVIDER_KEY } from "./simulated.js";

const licensed = (d: ProviderDescriptor) => licensedProvider(d);

const CATALOGUE: Record<string, DarkWebIntelProvider> = {
  [SIMULATED_PROVIDER_KEY]: simulatedProvider,

  recorded_future: licensed({
    key: "recorded_future", name: "Recorded Future",
    summary: "Broad threat intelligence: dark web, threat actors, vulnerabilities and IOCs.",
    categories: ["dark_web_exposure", "threat_actor", "ioc", "ransomware_leak", "supply_chain"],
    provenance: "licensed_provider_api", requiresCredentials: true,
    coverageNote: "Enterprise threat-intelligence API; coverage depends on the licensed modules.",
  }),
  flashpoint: licensed({
    key: "flashpoint", name: "Flashpoint",
    summary: "Illicit-community and threat-actor intelligence through a licensed provider.",
    categories: ["dark_web_exposure", "threat_actor", "ransomware_leak"],
    provenance: "licensed_provider_api", requiresCredentials: true,
    coverageNote: "Provider-collected intelligence; Offensor does not access sources directly.",
  }),
  spycloud: licensed({
    key: "spycloud", name: "SpyCloud",
    summary: "Recaptured breach and malware-exfiltrated credential exposure (counts/indicators only).",
    categories: ["credential_exposure", "dark_web_exposure"],
    provenance: "licensed_provider_api", requiresCredentials: true,
    coverageNote: "Credential exposure indicators only — Offensor never retrieves or stores cleartext passwords.",
  }),
  darkowl: licensed({
    key: "darkowl", name: "DarkOwl",
    summary: "Darknet content indexing and exposure search through a licensed API.",
    categories: ["dark_web_exposure", "credential_exposure", "threat_actor"],
    provenance: "licensed_provider_api", requiresCredentials: true,
    coverageNote: "Provider-indexed darknet data; no direct marketplace access by Offensor.",
  }),
  searchlight: licensed({
    key: "searchlight", name: "Searchlight Cyber",
    summary: "Dark web monitoring and investigation intelligence through a licensed provider.",
    categories: ["dark_web_exposure", "threat_actor", "brand_protection"],
    provenance: "licensed_provider_api", requiresCredentials: true,
    coverageNote: "Provider-collected; coverage per the licensed plan.",
  }),
  kela: licensed({
    key: "kela", name: "KELA",
    summary: "Cybercrime intelligence: threat actors, leaks and exposure.",
    categories: ["dark_web_exposure", "threat_actor", "ransomware_leak", "credential_exposure"],
    provenance: "licensed_provider_api", requiresCredentials: true,
    coverageNote: "Provider-collected cybercrime intelligence.",
  }),
  intel471: licensed({
    key: "intel471", name: "Intel 471",
    summary: "Adversary and malware intelligence through a licensed provider.",
    categories: ["threat_actor", "ioc", "ransomware_leak"],
    provenance: "licensed_provider_api", requiresCredentials: true,
    coverageNote: "Adversary-intelligence API; coverage per subscription.",
  }),
  flare: licensed({
    key: "flare", name: "Flare",
    summary: "Digital-risk and dark-web exposure monitoring.",
    categories: ["dark_web_exposure", "credential_exposure", "brand_protection"],
    provenance: "licensed_provider_api", requiresCredentials: true,
    coverageNote: "Provider-collected exposure monitoring.",
  }),
  constella: licensed({
    key: "constella", name: "Constella Intelligence",
    summary: "Identity and breach exposure intelligence (indicators only).",
    categories: ["credential_exposure", "brand_protection"],
    provenance: "licensed_provider_api", requiresCredentials: true,
    coverageNote: "Identity exposure indicators; no cleartext secrets stored.",
  }),
  socradar: licensed({
    key: "socradar", name: "SOCRadar",
    summary: "External attack surface and dark-web/digital-risk intelligence.",
    categories: ["dark_web_exposure", "brand_protection", "credential_exposure", "supply_chain"],
    provenance: "licensed_provider_api", requiresCredentials: true,
    coverageNote: "Provider-collected digital-risk intelligence.",
  }),
  hibp: licensed({
    key: "hibp", name: "Have I Been Pwned",
    summary: "Breach exposure for monitored email domains, subject to API terms.",
    categories: ["credential_exposure"],
    provenance: "breach_notification_service", requiresCredentials: true,
    coverageNote: "Domain breach exposure via the official API; use subject to its terms. No passwords retrieved.",
  }),
};

/** The ordered catalogue (simulated demo first). */
export function listCatalogue(): ProviderDescriptor[] {
  return Object.values(CATALOGUE).map((p) => p.descriptor());
}

/** Resolve an adapter by key, or null if the key is not in the catalogue. */
export function getProvider(key: string): DarkWebIntelProvider | null {
  return CATALOGUE[key] ?? null;
}

export function getDescriptor(key: string): ProviderDescriptor | null {
  return CATALOGUE[key]?.descriptor() ?? null;
}

export { SIMULATED_PROVIDER_KEY };
