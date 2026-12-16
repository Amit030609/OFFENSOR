import { describe, it, expect, beforeEach, afterAll } from "vitest";
import { resetDb, makeOrg, tenant, analyst } from "./helpers.js";
import { closeAllPools } from "@offensor/data";
import type { OrgId } from "@offensor/platform-core";
import { ingestEvidence } from "@offensor/proof";
import { captureSnapshot } from "@offensor/arena";
import type { UnsignedEvidenceRecord, Severity, FindingStatus } from "@offensor/evidence-schema";
import {
  classifyTier,
  projectScores,
  dailySlope,
  confidenceFromSamples,
  exposureOutlook,
  generateForecast,
  getForecast,
  listForecasts,
} from "../src/index.js";

const pr = analyst();
function ctx(orgId: OrgId) {
  return { ...tenant(orgId), principal: pr };
}
let orgA: Awaited<ReturnType<typeof makeOrg>>;

function rec(id: string, severity: Severity, status: FindingStatus, proven: boolean): UnsignedEvidenceRecord {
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

beforeEach(async () => {
  await resetDb();
  orgA = await makeOrg("Acme", "acme");
});
afterAll(async () => {
  await closeAllPools();
});

describe("readiness tiers", () => {
  it("classifies deterministically", () => {
    expect(classifyTier({ score: 200, trend: "flat", evidenceCoverage: 0.9, openProven: 3 })).toBe("exposed");
    expect(classifyTier({ score: 900, trend: "improving", evidenceCoverage: 0.8, openProven: 0 })).toBe("resilient");
    expect(classifyTier({ score: 900, trend: "declining", evidenceCoverage: 0.8, openProven: 0 })).toBe("managed");
    expect(classifyTier({ score: 450, trend: "flat", evidenceCoverage: 0.1, openProven: 0 })).toBe("developing");
    expect(classifyTier({ score: 650, trend: "flat", evidenceCoverage: 0.5, openProven: 0 })).toBe("managed");
  });
});

describe("projection engine (pure, probabilistic)", () => {
  it("derives confidence from sample count", () => {
    expect(confidenceFromSamples(1)).toBe("low");
    expect(confidenceFromSamples(3)).toBe("medium");
    expect(confidenceFromSamples(6)).toBe("high");
  });

  it("fits a daily slope from dated history", () => {
    const slope = dailySlope([
      { score: 400, at: "2026-01-01T00:00:00Z" },
      { score: 500, at: "2026-01-11T00:00:00Z" },
    ]);
    expect(slope).toBeCloseTo(10, 5); // +100 over 10 days
  });

  it("always returns a hold scenario and adds trend when history allows, clamped 0..1000", () => {
    const one = projectScores([{ score: 900, at: "2026-01-01T00:00:00Z" }], 30);
    expect(one.map((s) => s.scenario)).toEqual(["hold"]);
    expect(one[0]!.kind).toBe("projection");
    expect(one[0]!.disclaimer).toMatch(/not a guarantee/i);

    const two = projectScores(
      [
        { score: 900, at: "2026-01-01T00:00:00Z" },
        { score: 980, at: "2026-01-11T00:00:00Z" },
      ],
      100,
    );
    const trend = two.find((s) => s.scenario === "trend")!;
    expect(trend.projectedScore).toBe(1000); // clamped
  });
});

describe("exposure outlook (honest, non-predictive)", () => {
  it("summarises open proven exposure and never claims an incident", async () => {
    await ingestEvidence(ctx(orgA.id), { source: "manual", record: rec("F-1", "critical", "open", true) });
    await ingestEvidence(ctx(orgA.id), { source: "manual", record: rec("F-2", "high", "open", true) });
    await ingestEvidence(ctx(orgA.id), { source: "manual", record: rec("F-3", "low", "fixed", false) });
    const out = await exposureOutlook(ctx(orgA.id), 90);
    expect(out.openProven).toBe(2);
    expect(out.bySeverity.critical).toBe(1);
    expect(out.exposureIndex).toBe(5 + 4);
    expect(out.disclaimer).toMatch(/does not predict/i);
  });

  it("reports zero exposure cleanly", async () => {
    const out = await exposureOutlook(ctx(orgA.id), 90);
    expect(out.openProven).toBe(0);
    expect(out.statement).toMatch(/no demonstrated exposure/i);
  });
});

describe("forecast generation", () => {
  it("generates, persists, and labels an immutable probabilistic forecast", async () => {
    await ingestEvidence(ctx(orgA.id), { source: "manual", record: rec("F-1", "critical", "open", true) });
    await captureSnapshot(ctx(orgA.id));

    const forecast = await generateForecast(ctx(orgA.id), { horizonDays: 60 });
    expect(forecast.horizonDays).toBe(60);
    expect(["resilient", "managed", "developing", "exposed"]).toContain(forecast.tier);
    expect(forecast.projections.length).toBeGreaterThanOrEqual(1);
    expect(forecast.projections.every((p) => p.kind === "projection" && p.disclaimer.length > 0)).toBe(true);
    expect(["low", "medium", "high"]).toContain(forecast.confidence);
    expect(forecast.basis.samples).toBeGreaterThanOrEqual(1);
    expect(forecast.exposure.openProven).toBe(1);
    expect(forecast.disclaimer).toMatch(/not guarantees or statements of fact/i);

    const fetched = await getForecast(ctx(orgA.id), forecast.id);
    expect(fetched?.id).toBe(forecast.id);
    const list = await listForecasts(ctx(orgA.id));
    expect(list.length).toBe(1);
  });

  it("works before any snapshot exists (low confidence, hold scenario)", async () => {
    const forecast = await generateForecast(ctx(orgA.id), {});
    expect(forecast.confidence).toBe("low");
    expect(forecast.projections.some((p) => p.scenario === "hold")).toBe(true);
  });
});

describe("tenant isolation", () => {
  it("keeps forecasts private to their tenant", async () => {
    const orgB = await makeOrg("Globex", "globex");
    await generateForecast(ctx(orgA.id), {});
    expect((await listForecasts(ctx(orgB.id))).length).toBe(0);
    expect((await listForecasts(ctx(orgA.id))).length).toBe(1);
  });
});
