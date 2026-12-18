/**
 * The simulated discovery source. It performs NO real network activity: it
 * deterministically derives a small, realistic-looking external surface from a
 * scope value so the product can be demonstrated end-to-end. Every asset and
 * exposure it returns is flagged simulated and must be rendered as such.
 */
import type { SurfaceAssetKind, ExposureCategory, Severity, Confidence } from "../types.js";

export interface SimAsset {
  kind: SurfaceAssetKind;
  value: string;
  label?: string;
  parentValue?: string;
  attributes: Record<string, unknown>;
}
export interface SimExposure {
  assetValue: string;
  title: string;
  category: ExposureCategory;
  severity: Severity;
  confidence: Confidence;
  internetExposed: boolean;
  kev: boolean;
  cve?: string;
  evidence: Record<string, unknown>;
}
export interface SimResult { assets: SimAsset[]; exposures: SimExposure[] }

/** Deterministic pseudo-randomness from a string, so a scope always yields the same demo surface. */
function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}

/**
 * Build a simulated external surface for a domain scope. Produces a handful of
 * subdomains, their hosts/IPs, a couple of services and a certificate, plus a
 * realistic spread of exposures (an expiring cert, an exposed admin panel, an
 * open database port, a known CVE on a web endpoint).
 */
export function simulateDomainSurface(domain: string): SimResult {
  const seed = hash(domain);
  const subs = ["www", "api", "vpn", "mail", "staging", "admin"].slice(0, 3 + (seed % 3));
  const assets: SimAsset[] = [{ kind: "domain", value: domain, attributes: { registrar: "demo-registrar", simulated: true } }];
  const exposures: SimExposure[] = [];

  subs.forEach((sub, i) => {
    const fqdn = `${sub}.${domain}`;
    const octet = 10 + ((seed >> (i * 3)) % 240);
    const ip = `198.51.100.${octet}`; // RFC 5737 TEST-NET-2 — never a real host
    assets.push({ kind: "subdomain", value: fqdn, parentValue: domain, attributes: { simulated: true } });
    assets.push({ kind: "ip", value: ip, parentValue: fqdn, attributes: { simulated: true, rfc5737: true } });
    const ports = sub === "admin" ? [443, 8080] : sub === "api" ? [443, 5432] : [443];
    assets.push({ kind: "service", value: `${fqdn}:443`, parentValue: fqdn, attributes: { port: 443, protocol: "https", ports, simulated: true } });

    if (sub === "admin") {
      exposures.push({
        assetValue: `${fqdn}:443`, title: `Administrative interface exposed on ${fqdn}`,
        category: "exposed_admin_interface", severity: "high", confidence: "medium", internetExposed: true, kev: false,
        evidence: { observed: "HTTP 200 on /admin login form", port: 8080, simulated: true },
      });
    }
    if (sub === "api") {
      exposures.push({
        assetValue: `${fqdn}:443`, title: `Database port reachable on ${fqdn}`,
        category: "open_port", severity: "critical", confidence: "medium", internetExposed: true, kev: false,
        evidence: { observed: "TCP 5432 (PostgreSQL) responded to connect", port: 5432, simulated: true },
      });
      exposures.push({
        assetValue: `${fqdn}:443`, title: `Outdated web framework with a known exploited vulnerability on ${fqdn}`,
        category: "known_vulnerability", severity: "high", confidence: "medium", internetExposed: true, kev: true,
        cve: "CVE-2021-44228",
        evidence: { observed: "Server banner indicates a vulnerable version", note: "KEV flag is illustrative demo data", simulated: true },
      });
    }
  });

  // A certificate asset + an expiry exposure.
  const certVal = `cert:${domain}`;
  assets.push({ kind: "certificate", value: certVal, parentValue: domain, attributes: { issuer: "Demo CA", daysToExpiry: 12, simulated: true } });
  exposures.push({
    assetValue: certVal, title: `TLS certificate for ${domain} expires soon`,
    category: "expiring_certificate", severity: "medium", confidence: "high", internetExposed: true, kev: false,
    evidence: { daysToExpiry: 12, issuer: "Demo CA", simulated: true },
  });

  return { assets, exposures };
}
