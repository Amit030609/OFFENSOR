import { describe, it, expect, beforeEach } from "vitest";
import { withTenant } from "@offensor/data";
import { resetDb, makeOrg, ctx } from "./helpers.js";
import type { OrgId } from "@offensor/platform-core";
import {
  createScope, verifyScope, revokeScope, listScopes, isScopeVerified,
  listSources, connectSource, SIMULATED_SOURCE_KEY, SOURCE_CATALOGUE,
  runDiscovery,
  listSurfaceAssets, getSurfaceAsset, childrenOf, updateSurfaceAsset,
  listExposures, getExposure, listExposureEvents, addExposureNote, upsertExposure,
  exposureOverview,
} from "@offensor/exposure";

async function org(slug: string) {
  const o = await makeOrg(`${slug} Co`, slug);
  return ctx(o.id);
}
async function verifiedDomainScope(c: ReturnType<typeof ctx>, domain: string) {
  const s = await createScope(c, { scopeType: "domain", value: domain, verificationMethod: "manual_attestation" });
  return verifyScope(c, s.id, { attestation: true });
}

describe("exposure — scope authorisation", () => {
  beforeEach(resetDb);

  it("creates a domain scope as pending and verifies it by attestation", async () => {
    const c = await org("acme");
    const s = await createScope(c, { scopeType: "domain", value: "Acme.Example", verificationMethod: "manual_attestation" });
    expect(s.verificationStatus).toBe("pending");
    expect(s.value).toBe("acme.example"); // normalised
    const v = await verifyScope(c, s.id, { attestation: true });
    expect(v.verificationStatus).toBe("verified");
    expect(await isScopeVerified(c, s.id)).toBe(true);
  });

  it("rejects an invalid domain / CIDR / ASN", async () => {
    const c = await org("acme");
    await expect(createScope(c, { scopeType: "domain", value: "not a domain" })).rejects.toThrow(/valid domain/);
    await expect(createScope(c, { scopeType: "ip_range", value: "10.0.0.1" })).rejects.toThrow(/CIDR/);
    await expect(createScope(c, { scopeType: "asn", value: "banana" })).rejects.toThrow(/ASN/);
  });

  it("will NOT fake token-based verification (DNS/HTTP/meta)", async () => {
    const c = await org("acme");
    const s = await createScope(c, { scopeType: "domain", value: "acme.example", verificationMethod: "dns_txt" });
    expect(s.verificationToken).toMatch(/^offensor-verify=/);
    await expect(verifyScope(c, s.id)).rejects.toThrow(/cannot verify a dns_txt scope/i);
    expect(await isScopeVerified(c, s.id)).toBe(false);
  });

  it("requires an explicit attestation for manual verification", async () => {
    const c = await org("acme");
    const s = await createScope(c, { scopeType: "domain", value: "acme.example", verificationMethod: "manual_attestation" });
    await expect(verifyScope(c, s.id, { attestation: false })).rejects.toThrow(/attestation required/i);
  });

  it("revokes a scope and blocks discovery against it", async () => {
    const c = await org("acme");
    const s = await verifiedDomainScope(c, "acme.example");
    await revokeScope(c, s.id);
    await expect(runDiscovery(c, { scopeId: s.id })).rejects.toThrow(/verified scope/i);
  });
});

describe("exposure — discovery authorisation gate", () => {
  beforeEach(resetDb);

  it("REFUSES discovery without a verified scope (and audits the refusal)", async () => {
    const c = await org("acme");
    const s = await createScope(c, { scopeType: "domain", value: "acme.example" });
    await expect(runDiscovery(c, { scopeId: s.id })).rejects.toThrow(/verified scope/i);
    const audit = await withTenant(c, (db) => db.query<{ action: string; outcome: string }>(
      `SELECT action, outcome FROM audit_log WHERE action = 'exposure.discovery.refused'`));
    expect(audit.length).toBe(1);
    expect(audit[0]!.outcome).toBe("deny");
  });

  it("refuses a real (non-simulated) source even with a verified scope — no fake discovery", async () => {
    const c = await org("acme");
    const s = await verifiedDomainScope(c, "acme.example");
    await connectSource(c, "censys"); // becomes awaiting_credentials, never connected
    await expect(runDiscovery(c, { scopeId: s.id, sourceKey: "censys" })).rejects.toThrow(/not connected|licensed/i);
  });

  it("real sources never reach 'connected'; only the simulated source does", async () => {
    const c = await org("acme");
    await connectSource(c, "censys");
    await connectSource(c, SIMULATED_SOURCE_KEY);
    const sources = await listSources(c);
    const censys = sources.find((x) => x.sourceKey === "censys")!;
    const sim = sources.find((x) => x.sourceKey === SIMULATED_SOURCE_KEY)!;
    expect(censys.status).toBe("awaiting_credentials");
    expect(sim.status).toBe("connected");
    expect(SOURCE_CATALOGUE.find((d) => d.key === SIMULATED_SOURCE_KEY)!.simulated).toBe(true);
  });
});

describe("exposure — discovery, surface & exposures", () => {
  beforeEach(resetDb);

  it("discovers a simulated surface within a verified scope, all flagged simulated", async () => {
    const c = await org("acme");
    const s = await verifiedDomainScope(c, "acme.example");
    const summary = await runDiscovery(c, { scopeId: s.id });
    expect(summary.simulated).toBe(true);
    expect(summary.assetsDiscovered).toBeGreaterThan(0);
    expect(summary.exposuresFound).toBeGreaterThan(0);

    const assets = await listSurfaceAssets(c);
    expect(assets.length).toBeGreaterThan(0);
    expect(assets.every((a) => a.simulated)).toBe(true);
    // The domain is the root; subdomains link to it.
    const domain = assets.find((a) => a.kind === "domain")!;
    const kids = await childrenOf(c, domain.id);
    expect(kids.some((k) => k.kind === "subdomain")).toBe(true);

    const exposures = await listExposures(c);
    expect(exposures.every((e) => e.simulated)).toBe(true);
    expect(exposures.some((e) => e.category === "known_vulnerability" && e.kev)).toBe(true);
  });

  it("is idempotent: a second run re-sees assets rather than duplicating them", async () => {
    const c = await org("acme");
    const s = await verifiedDomainScope(c, "acme.example");
    const first = await runDiscovery(c, { scopeId: s.id });
    const second = await runDiscovery(c, { scopeId: s.id });
    expect(second.assetsDiscovered).toBe(0);
    expect(second.assetsSeen).toBe(first.assetsDiscovered + first.assetsSeen);
  });

  it("writes an append-only discovery event per exposure", async () => {
    const c = await org("acme");
    const s = await verifiedDomainScope(c, "acme.example");
    await runDiscovery(c, { scopeId: s.id });
    const exp = (await listExposures(c))[0]!;
    const events = await listExposureEvents(c, exp.id);
    expect(events[0]!.kind).toBe("discovered");
  });

  it("exposure_events are append-only (UPDATE/DELETE denied at the database)", async () => {
    const c = await org("acme");
    const s = await verifiedDomainScope(c, "acme.example");
    await runDiscovery(c, { scopeId: s.id });
    const exp = (await listExposures(c))[0]!;
    // Append-only is enforced in two layers: the app role is granted only
    // SELECT+INSERT (so a clean DB refuses with "permission denied"), and a
    // deny_mutation trigger blocks any role that does hold the grant.
    await expect(withTenant(c, (db) => db.query(`UPDATE exposure_events SET kind = 'x' WHERE exposure_id = $1`, [exp.id])))
      .rejects.toThrow(/permission denied|append-only|deny|not allowed|mutation/i);
    await expect(withTenant(c, (db) => db.query(`DELETE FROM exposure_events WHERE exposure_id = $1`, [exp.id])))
      .rejects.toThrow(/permission denied|append-only|deny|not allowed|mutation/i);
  });

  it("detects a RETURNED exposure after it was resolved", async () => {
    const c = await org("acme");
    const s = await verifiedDomainScope(c, "acme.example");
    const { exposure } = await upsertExposure(c, {
      surfaceAssetId: (await (async () => {
        await runDiscovery(c, { scopeId: s.id });
        return (await listSurfaceAssets(c))[0]!.id;
      })()),
      title: "Temp exposure", category: "misconfiguration", severity: "low",
    });
    // Mark it resolved directly, then re-upsert (as a new sighting) → returned.
    await withTenant(c, (db) => db.query(`UPDATE exposures SET resolved_at = now(), lifecycle_state = 'verified' WHERE id = $1`, [exposure.id]));
    const again = await upsertExposure(c, { surfaceAssetId: exposure.surfaceAssetId, title: "Temp exposure", category: "misconfiguration" });
    expect(again.returned).toBe(true);
    const refreshed = await getExposure(c, exposure.id);
    expect(refreshed.lifecycleState).toBe("returned");
    expect(refreshed.returnedCount).toBe(1);
    const events = await listExposureEvents(c, exposure.id);
    expect(events.some((e) => e.kind === "returned")).toBe(true);
  });

  it("surface asset can be confirmed / linked to a managed asset", async () => {
    const c = await org("acme");
    const s = await verifiedDomainScope(c, "acme.example");
    await runDiscovery(c, { scopeId: s.id });
    const asset = (await listSurfaceAssets(c))[0]!;
    const updated = await updateSurfaceAsset(c, asset.id, { state: "confirmed" });
    expect(updated.state).toBe("confirmed");
  });

  it("notes append to the exposure trail", async () => {
    const c = await org("acme");
    const s = await verifiedDomainScope(c, "acme.example");
    await runDiscovery(c, { scopeId: s.id });
    const exp = (await listExposures(c))[0]!;
    await addExposureNote(c, exp.id, "Triaged — scheduling remediation");
    const events = await listExposureEvents(c, exp.id);
    expect(events.some((e) => e.kind === "note")).toBe(true);
  });
});

describe("exposure — tenant isolation", () => {
  beforeEach(resetDb);

  it("one org cannot see another org's scopes, surface or exposures", async () => {
    const a = await org("acme");
    const b = await org("globex");
    const sa = await verifiedDomainScope(a, "acme.example");
    await runDiscovery(a, { scopeId: sa.id });

    expect(await listScopes(b)).toHaveLength(0);
    expect(await listSurfaceAssets(b)).toHaveLength(0);
    expect(await listExposures(b)).toHaveLength(0);

    // B cannot discover against A's scope id (RLS hides it → not found).
    await expect(runDiscovery(b, { scopeId: sa.id })).rejects.toThrow(/not found/i);
  });

  it("overview counts only the caller's own data and flags simulated", async () => {
    const a = await org("acme");
    const b = await org("globex");
    const sa = await verifiedDomainScope(a, "acme.example");
    await runDiscovery(a, { scopeId: sa.id });

    const ov = await exposureOverview(a);
    expect(ov.hasData).toBe(true);
    expect(ov.containsSimulated).toBe(true);
    expect(ov.exposures.total).toBeGreaterThan(0);

    const ovB = await exposureOverview(b);
    expect(ovB.hasData).toBe(false);
    expect(ovB.exposures.total).toBe(0);
  });
});
