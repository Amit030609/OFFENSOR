import { describe, it, expect, beforeEach, afterAll } from "vitest";
import { resetDb, makeOrg, ctx } from "./helpers.js";
import { closeAllPools } from "@offensor/data";
import {
  getResidencyProfile,
  upsertResidencyProfile,
  addProcessingRecord,
  updateProcessingRecord,
  listProcessingRecords,
  addSubprocessor,
  setSubprocessorStatus,
  listSubprocessors,
  sovereigntyPosture,
  renderDeploymentConfig,
} from "../src/index.js";

let orgA: Awaited<ReturnType<typeof makeOrg>>;

beforeEach(async () => {
  await resetDb();
  orgA = await makeOrg("Acme", "acme");
});
afterAll(async () => {
  await closeAllPools();
});

describe("residency profile", () => {
  it("is absent until set, then upserts with defaults", async () => {
    expect(await getResidencyProfile(ctx(orgA.id))).toBeNull();
    const p = await upsertResidencyProfile(ctx(orgA.id), { residencyRegion: "eu-west" });
    expect(p.residencyRegion).toBe("eu-west");
    expect(p.deploymentModel).toBe("shared_cloud");
    expect(p.encryptionPosture).toBe("provider_managed");
    expect(p.attested).toBe(false);

    const p2 = await upsertResidencyProfile(ctx(orgA.id), { deploymentModel: "dedicated_cloud", attested: true });
    expect(p2.residencyRegion).toBe("eu-west"); // preserved
    expect(p2.deploymentModel).toBe("dedicated_cloud");
    expect(p2.attested).toBe(true);
  });

  it("rejects unknown enums", async () => {
    // @ts-expect-error invalid
    await expect(upsertResidencyProfile(ctx(orgA.id), { deploymentModel: "mars" })).rejects.toThrow(/deployment model/i);
    // @ts-expect-error invalid
    await expect(upsertResidencyProfile(ctx(orgA.id), { encryptionPosture: "rot13" })).rejects.toThrow(/encryption posture/i);
  });
});

describe("processing records & subprocessors", () => {
  it("adds, updates and lists processing records", async () => {
    const r = await addProcessingRecord(ctx(orgA.id), { dataCategory: "evidence", containsPii: true, retentionDays: 365 });
    expect(r.dataCategory).toBe("evidence");
    expect(r.containsPii).toBe(true);
    const up = await updateProcessingRecord(ctx(orgA.id), r.id, { residencyRegion: "eu-west", legalBasis: "contract" });
    expect(up.residencyRegion).toBe("eu-west");
    expect(up.legalBasis).toBe("contract");
    expect((await listProcessingRecords(ctx(orgA.id))).length).toBe(1);
  });

  it("rejects empty category and negative retention", async () => {
    await expect(addProcessingRecord(ctx(orgA.id), { dataCategory: "" })).rejects.toThrow(/data category is required/i);
    await expect(addProcessingRecord(ctx(orgA.id), { dataCategory: "x", retentionDays: -1 })).rejects.toThrow(/non-negative/i);
  });

  it("registers subprocessors and transitions status", async () => {
    const s = await addSubprocessor(ctx(orgA.id), { name: "CloudCo", region: "us", purpose: "hosting" });
    expect(s.status).toBe("active");
    const removed = await setSubprocessorStatus(ctx(orgA.id), s.id, "removed");
    expect(removed.status).toBe("removed");
    expect((await listSubprocessors(ctx(orgA.id))).length).toBe(1);
  });
});

describe("sovereignty posture (honest)", () => {
  it("reports gaps when unconfigured and never claims enforcement", async () => {
    const p = await sovereigntyPosture(ctx(orgA.id));
    expect(p.configured).toBe(false);
    expect(p.readyChecks).toBe(0);
    expect(p.totalChecks).toBeGreaterThan(0);
    expect(p.enforcement).toMatch(/not technically enforced/i);
    expect(p.checks.find((c) => c.key === "residency_region")!.state).toBe("gap");
  });

  it("flags an out-of-region active subprocessor", async () => {
    await upsertResidencyProfile(ctx(orgA.id), { residencyRegion: "eu-west", deploymentModel: "dedicated_cloud", encryptionPosture: "customer_managed_key", attested: true });
    await addProcessingRecord(ctx(orgA.id), { dataCategory: "evidence", residencyRegion: "eu-west", containsPii: true });
    await addSubprocessor(ctx(orgA.id), { name: "USVendor", region: "us" });
    const p = await sovereigntyPosture(ctx(orgA.id));
    expect(p.configured).toBe(true);
    expect(p.counts.outOfRegionSubprocessors).toBe(1);
    const sub = p.checks.find((c) => c.key === "subprocessor_residency")!;
    expect(sub.state).toBe("attention");
    expect(sub.detail).toMatch(/USVendor/);
    // attestation + region + dedicated + cmk + records all ok
    expect(p.readyChecks).toBeGreaterThanOrEqual(5);
  });
});

describe("deployment configuration artifact", () => {
  it("renders a configuration-only descriptor grounded in declarations", async () => {
    await upsertResidencyProfile(ctx(orgA.id), { residencyRegion: "eu-west", deploymentModel: "air_gapped", encryptionPosture: "hold_your_own_key", attested: true });
    await addProcessingRecord(ctx(orgA.id), { dataCategory: "identities", residencyRegion: "eu-west", containsPii: true, retentionDays: 90 });
    await addSubprocessor(ctx(orgA.id), { name: "EUHost", region: "eu-west", purpose: "hosting" });

    const cfg = await renderDeploymentConfig(ctx(orgA.id));
    expect(cfg.kind).toBe("SovereignDeployment");
    expect(cfg.status).toBe("configuration_only");
    expect(cfg.residency.region).toBe("eu-west");
    expect(cfg.residency.deploymentModel).toBe("air_gapped");
    expect(cfg.dataPlane.categories.length).toBe(1);
    expect(cfg.dataPlane.piiCategories).toBe(1);
    expect(cfg.subprocessors.length).toBe(1);
    expect(cfg.notes.some((n) => /not a running deployment/i.test(n))).toBe(true);
    expect(cfg.posture.outOfRegionSubprocessors).toBe(0);
  });
});

describe("tenant isolation (RLS)", () => {
  it("never leaks sovereign data across tenants", async () => {
    const orgB = await makeOrg("Globex", "globex");
    await upsertResidencyProfile(ctx(orgA.id), { residencyRegion: "eu-west" });
    await addProcessingRecord(ctx(orgA.id), { dataCategory: "evidence" });
    await addSubprocessor(ctx(orgA.id), { name: "AcmeVendor" });

    expect(await getResidencyProfile(ctx(orgB.id))).toBeNull();
    expect((await listProcessingRecords(ctx(orgB.id))).length).toBe(0);
    expect((await listSubprocessors(ctx(orgB.id))).length).toBe(0);
    expect((await sovereigntyPosture(ctx(orgB.id))).configured).toBe(false);

    expect((await listProcessingRecords(ctx(orgA.id))).length).toBe(1);
  });
});
