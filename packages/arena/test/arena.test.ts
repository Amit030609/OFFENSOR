import { describe, it, expect, beforeEach, afterAll } from "vitest";
import { resetDb, makeOrg, tenant, analyst } from "./helpers.js";
import { closeAllPools } from "@offensor/data";
import { NotFoundError, ValidationError, type OrgId } from "@offensor/platform-core";
import { ingestEvidence } from "@offensor/proof";
import type { UnsignedEvidenceRecord, Severity, FindingStatus } from "@offensor/evidence-schema";
import {
  createCampaign,
  addRun,
  closeCampaign,
  listCampaigns,
  listCampaignRuns,
  captureSnapshot,
  listSnapshots,
  latestSnapshot,
  postureTrend,
  computeBenchmark,
  gradeForScore,
  MIN_COHORT,
} from "../src/index.js";

const pr = analyst();
function ctx(orgId: OrgId) {
  return { ...tenant(orgId), principal: pr };
}

let orgA: Awaited<ReturnType<typeof makeOrg>>;

function record(id: string, severity: Severity, status: FindingStatus, proven: boolean): UnsignedEvidenceRecord {
  return {
    schema: "offensor.evidence/v1",
    id,
    asset: "https://acme.example",
    finding: `Finding ${id}`,
    severity,
    status,
    proven,
    evidence: [{ kind: "note", sha256: "a".repeat(64) }],
  };
}

async function ingestN(orgId: OrgId, specs: Array<[Severity, FindingStatus, boolean]>) {
  let i = 0;
  for (const [sev, st, proven] of specs) {
    await ingestEvidence(ctx(orgId), { source: "manual", record: record(`F-${orgId}-${i++}`, sev, st, proven) });
  }
}

beforeEach(async () => {
  await resetDb();
  orgA = await makeOrg("Acme", "acme");
});

afterAll(async () => {
  await closeAllPools();
});

describe("grade bands", () => {
  it("maps scores to deterministic letter grades", () => {
    expect(gradeForScore(1000)).toBe("A");
    expect(gradeForScore(850)).toBe("A");
    expect(gradeForScore(849)).toBe("B");
    expect(gradeForScore(500)).toBe("C");
    expect(gradeForScore(0)).toBe("F");
  });
});

describe("campaigns", () => {
  it("creates, lists, and closes a campaign", async () => {
    const c = await createCampaign(ctx(orgA.id), { name: "Q1 validation", domains: ["web_api"] });
    expect(c.status).toBe("active");
    expect(c.objective.domains).toEqual(["web_api"]);

    const list = await listCampaigns(ctx(orgA.id));
    expect(list.length).toBe(1);

    const closed = await closeCampaign(ctx(orgA.id), c.id);
    expect(closed.status).toBe("closed");
    expect(closed.closedAt).toBeDefined();
  });

  it("requires a name and rejects adding runs to a closed campaign", async () => {
    await expect(createCampaign(ctx(orgA.id), { name: "" })).rejects.toBeInstanceOf(ValidationError);
    const c = await createCampaign(ctx(orgA.id), { name: "temp" });
    await closeCampaign(ctx(orgA.id), c.id);
    await expect(addRun(ctx(orgA.id), c.id, "run_NONEXISTENT")).rejects.toBeInstanceOf(ValidationError);
  });

  it("rejects attaching a run that does not exist in the tenant", async () => {
    const c = await createCampaign(ctx(orgA.id), { name: "c" });
    await expect(addRun(ctx(orgA.id), c.id, "run_DOESNOTEXIST")).rejects.toBeInstanceOf(NotFoundError);
    expect((await listCampaignRuns(ctx(orgA.id), c.id)).length).toBe(0);
  });
});

describe("posture snapshots", () => {
  it("captures the Offensor Score and finding profile from real evidence", async () => {
    await ingestN(orgA.id, [
      ["critical", "open", true],
      ["high", "open", true],
      ["medium", "fixed", false],
    ]);
    const snap = await captureSnapshot(ctx(orgA.id));
    expect(snap.findings).toBe(3);
    expect(snap.openProven).toBe(2);
    expect(snap.bySeverity.critical).toBe(1);
    expect(snap.score).toBeGreaterThanOrEqual(0);
    expect(snap.score).toBeLessThanOrEqual(1000);
    expect(["A", "B", "C", "D", "F"]).toContain(snap.grade);

    const latest = await latestSnapshot(ctx(orgA.id));
    expect(latest?.id).toBe(snap.id);
  });

  it("reports an improving trend as posture gets better", async () => {
    // Weak posture first: two open+proven criticals.
    await ingestN(orgA.id, [["critical", "open", true], ["critical", "open", true]]);
    const first = await captureSnapshot(ctx(orgA.id));

    // Remediate them (new versions, fixed) → score should rise.
    await ingestEvidence(ctx(orgA.id), { source: "manual", record: record(`F-${orgA.id}-0`, "critical", "fixed", false) });
    await ingestEvidence(ctx(orgA.id), { source: "manual", record: record(`F-${orgA.id}-1`, "critical", "fixed", false) });
    const second = await captureSnapshot(ctx(orgA.id));

    expect(second.score).toBeGreaterThanOrEqual(first.score);
    const trend = await postureTrend(ctx(orgA.id));
    expect(trend.samples).toBe(2);
    expect(["improving", "flat"]).toContain(trend.direction);
    expect(trend.delta).toBe(second.score - first.score);
  });

  it("reports insufficient_data for a single snapshot", async () => {
    await captureSnapshot(ctx(orgA.id));
    const trend = await postureTrend(ctx(orgA.id));
    expect(trend.direction).toBe("insufficient_data");
  });
});

describe("peer benchmarking", () => {
  it("returns insufficient_peers below the cohort threshold", async () => {
    await ingestN(orgA.id, [["high", "open", true]]);
    await captureSnapshot(ctx(orgA.id));
    const b = await computeBenchmark(ctx(orgA.id));
    expect(b.status).toBe("insufficient_peers");
    expect(b.percentile).toBeUndefined();
    expect(b.cohortSize).toBeLessThan(MIN_COHORT);
    expect(b.source).toBe("offensor-platform-cohort");
  });

  it("computes an anonymised percentile once enough peers exist", async () => {
    // Acme: clean posture (no findings) → near-max score, should rank high.
    await captureSnapshot(ctx(orgA.id));

    // Six peers with progressively worse posture.
    for (let i = 0; i < 6; i++) {
      const peer = await makeOrg(`Peer ${i}`, `peer-${i}`);
      const specs: Array<[Severity, FindingStatus, boolean]> = Array.from({ length: i + 1 }, () => ["critical", "open", true]);
      await ingestN(peer.id, specs);
      await captureSnapshot(ctx(peer.id));
    }

    const b = await computeBenchmark(ctx(orgA.id));
    expect(b.status).toBe("ok");
    expect(b.cohortSize).toBe(6);
    expect(b.percentile).toBeGreaterThanOrEqual(80); // clean posture beats most peers
    expect(b.cohort).toBeDefined();
    // The benchmark exposes only aggregate figures, never peer identities.
    expect(Object.keys(b)).not.toContain("orgId");
  });
});

describe("tenant isolation", () => {
  it("keeps campaigns and snapshots private to their tenant", async () => {
    const orgB = await makeOrg("Globex", "globex");
    await createCampaign(ctx(orgA.id), { name: "A only" });
    await captureSnapshot(ctx(orgA.id));
    expect((await listCampaigns(ctx(orgB.id))).length).toBe(0);
    expect((await listSnapshots(ctx(orgB.id))).length).toBe(0);
    expect((await listCampaigns(ctx(orgA.id))).length).toBe(1);
    expect((await listSnapshots(ctx(orgA.id))).length).toBe(1);
  });
});
