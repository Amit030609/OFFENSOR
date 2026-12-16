import { describe, it, expect, beforeEach } from "vitest";
import { withTenant } from "@offensor/data";
import { resetDb, makeOrg, ctx } from "./helpers.js";
import {
  createMonitor, listMonitors, setMonitorStatus,
  listProviders, connectProvider, providerHealth,
  ingestIntel, listIntel, getIntel, redactForRole,
  runCollection,
  openCase, caseDetail, setCaseStatus, recordResponseAction, listCases,
  darkwatchOverview,
  getProvider, SIMULATED_PROVIDER_KEY, ProviderNotConnectedError,
} from "@offensor/darkwatch";

async function org(slug: string) {
  const o = await makeOrg(`${slug} Co`, slug);
  return ctx(o.id);
}

describe("DarkWatch — monitors", () => {
  beforeEach(resetDb);

  it("creates a domain monitor with categories", async () => {
    const c = await org("acme");
    const m = await createMonitor(c, { kind: "domain", value: "acme.example", categories: ["credential_exposure", "brand_protection"] });
    expect(m.kind).toBe("domain");
    expect(m.categories).toContain("credential_exposure");
    const all = await listMonitors(c);
    expect(all).toHaveLength(1);
  });

  it("requires at least one intelligence category", async () => {
    const c = await org("acme");
    await expect(createMonitor(c, { kind: "domain", value: "acme.example", categories: [] }))
      .rejects.toThrow(/at least one intelligence category/);
  });

  it("refuses to monitor a named person without a recorded authorisation", async () => {
    const c = await org("acme");
    await expect(createMonitor(c, { kind: "executive", value: "jane.doe@acme.example", categories: ["credential_exposure"] }))
      .rejects.toThrow(/recorded authorisation/);
  });

  it("allows monitoring a named person WITH consent acknowledgement", async () => {
    const c = await org("acme");
    const m = await createMonitor(c, { kind: "executive", value: "jane.doe@acme.example", categories: ["credential_exposure"], consentAck: true });
    expect(m.consentAck).toBe(true);
  });
});

describe("DarkWatch — providers (honest boundary)", () => {
  beforeEach(resetDb);

  it("lists every real provider as not_connected by default, with the simulated demo present", async () => {
    const c = await org("acme");
    const providers = await listProviders(c);
    const sim = providers.find((p) => p.providerKey === SIMULATED_PROVIDER_KEY);
    expect(sim).toBeTruthy();
    expect(sim!.requiresCredentials).toBe(false);
    const real = providers.filter((p) => p.requiresCredentials);
    expect(real.length).toBeGreaterThan(5);
    expect(real.every((p) => p.status === "not_connected")).toBe(true);
  });

  it("connecting a REAL provider yields awaiting_credentials, never connected", async () => {
    const c = await org("acme");
    const v = await connectProvider(c, "spycloud");
    expect(v.status).toBe("awaiting_credentials");
    expect(v.status).not.toBe("connected");
  });

  it("connecting the simulated demo provider yields connected", async () => {
    const c = await org("acme");
    const v = await connectProvider(c, SIMULATED_PROVIDER_KEY);
    expect(v.status).toBe("connected");
  });

  it("a real provider adapter refuses collection until connected", async () => {
    const adapter = getProvider("recorded_future")!;
    await expect(adapter.search({ providerKey: "recorded_future", status: "awaiting_credentials" }, { monitorKind: "domain", value: "acme.example", categories: ["threat_actor"] }))
      .rejects.toBeInstanceOf(ProviderNotConnectedError);
  });

  it("reports provider health honestly", async () => {
    const c = await org("acme");
    const h = await providerHealth(c, "flashpoint");
    expect(h.status).toBe("not_connected");
  });
});

describe("DarkWatch — intelligence safety", () => {
  beforeEach(resetDb);

  it("NEVER stores a cleartext credential indicator", async () => {
    const c = await org("acme");
    await expect(ingestIntel(c, {
      category: "credential_exposure", title: "leak", providerKey: SIMULATED_PROVIDER_KEY, sourceRef: "x1",
      indicators: [{ type: "password" as never, value: "hunter2" }],
    })).rejects.toThrow(/cleartext credentials/i);
  });

  it("keeps severity and confidence as independent fields", async () => {
    const c = await org("acme");
    const rec = await ingestIntel(c, {
      category: "ransomware_leak", recordType: "provider_claim", title: "claim",
      providerKey: SIMULATED_PROVIDER_KEY, sourceRef: "r1",
      severity: "critical", confidence: "low", verification: "unverified",
    });
    expect(rec.severity).toBe("critical");
    expect(rec.confidence).toBe("low");
    expect(rec.verification).toBe("unverified");
  });

  it("does not auto-promote a provider claim to a confirmed incident", async () => {
    const c = await org("acme");
    const rec = await ingestIntel(c, {
      category: "ransomware_leak", recordType: "provider_claim", title: "alleged",
      providerKey: SIMULATED_PROVIDER_KEY, sourceRef: "r2", verification: "provider_reported",
    });
    expect(rec.verification).not.toBe("confirmed");
  });

  it("dedupes on (provider, source reference) — re-ingest does not duplicate", async () => {
    const c = await org("acme");
    await ingestIntel(c, { category: "ioc", title: "ioc a", providerKey: SIMULATED_PROVIDER_KEY, sourceRef: "same" });
    await ingestIntel(c, { category: "ioc", title: "ioc a", providerKey: SIMULATED_PROVIDER_KEY, sourceRef: "same" });
    const page = await listIntel(c, {});
    expect(page.total).toBe(1);
  });

  it("filters intelligence by category and severity", async () => {
    const c = await org("acme");
    await ingestIntel(c, { category: "brand_protection", title: "b", providerKey: SIMULATED_PROVIDER_KEY, sourceRef: "b1", severity: "high" });
    await ingestIntel(c, { category: "ioc", title: "i", providerKey: SIMULATED_PROVIDER_KEY, sourceRef: "i1", severity: "info" });
    const brand = await listIntel(c, { category: "brand_protection" });
    expect(brand.total).toBe(1);
    const high = await listIntel(c, { severity: "high" });
    expect(high.total).toBe(1);
  });

  it("redacts sensitive records for unprivileged roles", async () => {
    const c = await org("acme");
    const rec = await ingestIntel(c, {
      category: "credential_exposure", title: "sensitive", providerKey: SIMULATED_PROVIDER_KEY, sourceRef: "s1",
      dataClassification: "sensitive", indicators: [{ type: "email_ref", value: "5 addresses" }],
    });
    const redacted = redactForRole(rec, false);
    expect(redacted.indicators).toHaveLength(0);
    const full = redactForRole(rec, true);
    expect(full.indicators).toHaveLength(1);
  });
});

describe("DarkWatch — collection", () => {
  beforeEach(resetDb);

  it("collects clearly-simulated intelligence from the demo provider and skips unconnected real providers", async () => {
    const c = await org("acme");
    await createMonitor(c, { kind: "domain", value: "acme.example", categories: ["credential_exposure", "brand_protection", "ioc"] });
    await connectProvider(c, SIMULATED_PROVIDER_KEY);
    await connectProvider(c, "spycloud"); // awaiting_credentials → must be skipped

    const summary = await runCollection(c);
    expect(summary.collected).toBeGreaterThan(0);
    expect(summary.simulated).toBe(true);
    expect(summary.providersQueried).toContain(SIMULATED_PROVIDER_KEY);
    expect(summary.providersSkipped.some((s) => s.providerKey === "spycloud")).toBe(true);

    const page = await listIntel(c, {});
    expect(page.items.every((r) => r.simulated === true)).toBe(true);
  });

  it("re-running collection is idempotent (dedup holds)", async () => {
    const c = await org("acme");
    await createMonitor(c, { kind: "domain", value: "acme.example", categories: ["ioc", "brand_protection"] });
    await connectProvider(c, SIMULATED_PROVIDER_KEY);
    const first = await runCollection(c);
    const before = (await listIntel(c, {})).total;
    await runCollection(c);
    const after = (await listIntel(c, {})).total;
    expect(after).toBe(before);
    expect(first.collected).toBe(before);
  });
});

describe("DarkWatch — cases & response", () => {
  beforeEach(resetDb);

  it("opens a case over intel, records response actions, and advances status", async () => {
    const c = await org("acme");
    const rec = await ingestIntel(c, { category: "credential_exposure", title: "exposed", providerKey: SIMULATED_PROVIDER_KEY, sourceRef: "c1", severity: "high" });
    const kase = await openCase(c, { title: "Credential exposure response", severity: "high", intelIds: [rec.id] });
    expect(kase.intelIds).toContain(rec.id);

    await recordResponseAction(c, kase.id, { action: "credential_reset_requested", note: "reset 17 accounts" });
    await recordResponseAction(c, kase.id, { action: "mfa_enforced" });
    await setCaseStatus(c, kase.id, "contained");

    const detail = await caseDetail(c, kase.id);
    expect(detail.case.status).toBe("contained");
    // opened + 2 response actions + status_change
    expect(detail.events.length).toBe(4);
    expect(detail.events.some((e) => e.action === "credential_reset_requested")).toBe(true);
  });

  it("rejects attaching intel that does not belong to the tenant", async () => {
    const a = await org("acme");
    const b = await org("beta");
    const rec = await ingestIntel(b, { category: "ioc", title: "b-intel", providerKey: SIMULATED_PROVIDER_KEY, sourceRef: "bx" });
    await expect(openCase(a, { title: "x", intelIds: [rec.id] })).rejects.toThrow(/unknown intelligence record/);
  });

  it("case events are append-only (cannot be mutated)", async () => {
    const c = await org("acme");
    const kase = await openCase(c, { title: "case" });
    await expect(
      withTenant(c, (db) => db.query(`UPDATE darkwatch_case_events SET kind = 'tamper' WHERE case_id = $1`, [kase.id])),
    ).rejects.toThrow();
  });
});

describe("DarkWatch — tenant isolation (RLS)", () => {
  beforeEach(resetDb);

  it("an org cannot see another org's monitors, intel or cases", async () => {
    const a = await org("acme");
    const b = await org("beta");
    await createMonitor(a, { kind: "domain", value: "acme.example", categories: ["ioc"] });
    await ingestIntel(a, { category: "ioc", title: "a-intel", providerKey: SIMULATED_PROVIDER_KEY, sourceRef: "a1" });
    await openCase(a, { title: "a-case" });

    expect(await listMonitors(b)).toHaveLength(0);
    expect((await listIntel(b, {})).total).toBe(0);
    expect(await listCases(b)).toHaveLength(0);

    // Direct RLS check in B's tenant context sees zero of A's rows.
    const seen = await withTenant(b, (db) => db.query(`SELECT count(*)::int AS n FROM darkwatch_intel`));
    expect((seen[0] as { n: number }).n).toBe(0);
  });
});

describe("DarkWatch — dashboard", () => {
  beforeEach(resetDb);

  it("produces a data-backed overview and flags simulated-only intelligence", async () => {
    const c = await org("acme");
    await createMonitor(c, { kind: "domain", value: "acme.example", categories: ["credential_exposure", "brand_protection", "ioc", "ransomware_leak"] });
    await connectProvider(c, SIMULATED_PROVIDER_KEY);
    await runCollection(c);

    const ov = await darkwatchOverview(c);
    expect(ov.monitors.active).toBe(1);
    expect(ov.providers.connected).toBe(1);
    expect(ov.intel.total).toBeGreaterThan(0);
    expect(ov.intel.simulated).toBe(ov.intel.total);
    expect(ov.simulatedOnly).toBe(true);
    expect(ov.recommendedActions.some((r) => /simulated/i.test(r))).toBe(true);
  });
});
