/**
 * Command Centre aggregation tests. Verifies that the read-only composition
 * reflects real product data, reports empty products honestly, prioritises
 * transparently, searches across products, and never crosses a tenant
 * boundary.
 */
import { describe, it, expect, beforeEach, afterAll } from "vitest";
import { closeAllPools, withTenant } from "@offensor/data";
import { createMonitor, connectProvider, runCollection } from "@offensor/darkwatch";
import { orgPosture, consolidatedFindings, riskPrioritisation, crossProductSearch } from "../src/index.js";
import { resetDb, makeOrg, ctx, tenant } from "./helpers.js";

afterAll(async () => { await closeAllPools(); });

/** Insert a minimal current evidence row (we test the aggregator, not Proof's crypto). */
async function addEvidence(orgId: string, o: { id: string; severity: string; status: string; proven: boolean; text: string }) {
  // The `record` jsonb is the scored EvidenceRecord; proofScore reads it and
  // offensorScore needs severity/status/proven/evidence, so store a real shape.
  const record = {
    id: o.id,
    findingId: `fnd_${o.id}`,
    severity: o.severity,
    status: o.status,
    proven: o.proven,
    summary: o.text,
    evidence: [],
  };
  await withTenant(tenant(orgId as any), async (db) => {
    await db.query(
      `INSERT INTO evidence_records (id, org_id, finding_id, source, severity, status, proven, finding_text, record, key_id, signature)
       VALUES ($1,$2,$3,'manual',$4,$5,$6,$7,$8::jsonb,'key_test','sig_test')`,
      [o.id, orgId, `fnd_${o.id}`, o.severity, o.status, o.proven, o.text, JSON.stringify(record)],
    );
  });
}

async function seedDarkwatch(orgId: string) {
  const c = ctx(orgId as any);
  await createMonitor(c, { kind: "domain", value: "acme.example", categories: ["credential_exposure", "dark_web_exposure"] });
  await connectProvider(c, "simulated_demo");
  await runCollection(c);
}

let orgA: Awaited<ReturnType<typeof makeOrg>>;
let orgB: Awaited<ReturnType<typeof makeOrg>>;
beforeEach(async () => {
  await resetDb();
  orgA = await makeOrg("Acme", "acme");
  orgB = await makeOrg("Globex", "globex");
});

describe("Command Centre aggregation", () => {
  it("reports a fresh organisation honestly as no_data (no invented green zeros)", async () => {
    const posture = await orgPosture(ctx(orgA.id));
    const byKey = Object.fromEntries(posture.products.map((p) => [p.key, p.status]));
    expect(byKey["proof"]).toBe("no_data");
    expect(byKey["engine"]).toBe("no_data");
    expect(byKey["arena"]).toBe("no_data");
    expect(byKey["darkwatch"]).toBe("no_data");
    expect(posture.overall.basis).toBe("insufficient_data");
    expect(posture.exposure.openFindings).toBe(0);
  });

  it("composes posture + consolidated findings from real product data", async () => {
    await addEvidence(orgA.id, { id: "evr_crit1", severity: "critical", status: "open", proven: true, text: "SQL injection in invoice export" });
    await addEvidence(orgA.id, { id: "evr_low1", severity: "low", status: "fixed", proven: true, text: "Verbose error message" });
    await seedDarkwatch(orgA.id);

    const posture = await orgPosture(ctx(orgA.id));
    const proofPanel = posture.products.find((p) => p.key === "proof")!;
    expect(proofPanel.status).not.toBe("no_data");
    expect(proofPanel.headline).toMatch(/Offensor Score/);
    const darkPanel = posture.products.find((p) => p.key === "darkwatch")!;
    expect(darkPanel.status).not.toBe("no_data");
    // Consolidated open exposure includes the critical evidence severity.
    expect(posture.exposure.bySeverity["critical"]).toBeGreaterThanOrEqual(1);

    const findings = await consolidatedFindings(ctx(orgA.id));
    expect(findings.total).toBeGreaterThan(0);
    expect(findings.byProduct["proof"]).toBe(2);
    expect(findings.byProduct["darkwatch"]).toBeGreaterThan(0);
    // Critical sorts first.
    expect(findings.items[0]!.severity).toBe("critical");
    // Not simulated-only (real proof evidence present).
    expect(findings.simulatedOnly).toBe(false);
  });

  it("prioritises transparently: a proven critical outranks down-weighted simulated intel", async () => {
    await addEvidence(orgA.id, { id: "evr_crit2", severity: "critical", status: "open", proven: true, text: "Auth bypass" });
    await seedDarkwatch(orgA.id);

    const risk = await riskPrioritisation(ctx(orgA.id));
    expect(risk.items.length).toBeGreaterThan(0);
    const top = risk.items[0]!;
    expect(top.product).toBe("proof");
    expect(top.severity).toBe("critical");
    // Every item exposes its explainable factors.
    expect(top.factors.severity).toBe(100);
    expect(top.factors.proven).toBe(1.5);
    // Simulated darkwatch items are down-weighted (product factor 0.5).
    const sim = risk.items.find((i) => i.simulated);
    if (sim) expect(sim.factors.product).toBe(0.5);
    // Resolved/fixed evidence is excluded from prioritisation.
    expect(risk.items.every((i) => i.status === "open" || i.status === "in_progress")).toBe(true);
  });

  it("searches across products", async () => {
    await addEvidence(orgA.id, { id: "evr_search", severity: "high", status: "open", proven: false, text: "Cross-site scripting on dashboard" });
    const res = await crossProductSearch(ctx(orgA.id), "cross-site");
    expect(res.total).toBeGreaterThanOrEqual(1);
    expect(res.hits.some((h) => h.product === "proof" && /Cross-site/i.test(h.title))).toBe(true);

    const empty = await crossProductSearch(ctx(orgA.id), "   ");
    expect(empty.total).toBe(0);
  });

  it("never crosses a tenant boundary", async () => {
    await addEvidence(orgA.id, { id: "evr_isoA", severity: "critical", status: "open", proven: true, text: "Only in A" });
    await seedDarkwatch(orgA.id);

    const postureB = await orgPosture(ctx(orgB.id));
    expect(postureB.products.find((p) => p.key === "proof")!.status).toBe("no_data");
    expect(postureB.products.find((p) => p.key === "darkwatch")!.status).toBe("no_data");

    const findingsB = await consolidatedFindings(ctx(orgB.id));
    expect(findingsB.total).toBe(0);

    const searchB = await crossProductSearch(ctx(orgB.id), "Only in A");
    expect(searchB.total).toBe(0);
  });
});
