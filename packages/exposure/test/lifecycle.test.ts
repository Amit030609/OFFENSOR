import { describe, it, expect, beforeEach } from "vitest";
import { withTenant } from "@offensor/data";
import { listRemediation } from "@offensor/command";
import { resetDb, makeOrg, ctx } from "./helpers.js";
import {
  createScope, verifyScope, runDiscovery,
  listExposures, getExposure, listExposureEvents, upsertExposure, listSurfaceAssets,
  computeScore, prioritiseExposures, explainExposure, PRIORITISATION_METHOD,
  validateExposure, mobiliseExposure, verifyRemediation,
} from "@offensor/exposure";

async function org(slug: string) { return ctx((await makeOrg(`${slug} Co`, slug)).id); }
async function discovered(slug: string) {
  const c = await org(slug);
  const s = await verifyScope(c, (await createScope(c, { scopeType: "domain", value: `${slug}.example`, verificationMethod: "manual_attestation" })).id, { attestation: true });
  await runDiscovery(c, { scopeId: s.id });
  return c;
}

describe("exposure — explainable prioritisation", () => {
  it("scores are deterministic and the factors sum to the score", () => {
    const r = computeScore({
      severity: "critical", internetExposed: true, kev: true, category: "known_vulnerability",
      confidence: "high", lastSeenAt: new Date().toISOString(), assetKind: "service",
    });
    const sum = Object.values(r.factors).reduce((a, b) => a + (b ?? 0), 0);
    expect(r.score).toBe(sum);
    expect(r.explanation).toHaveLength(5);
    expect(r.score).toBeGreaterThan(80); // critical + internet + KEV + service
  });

  it("a KEV exposure outranks an identical non-KEV one", () => {
    const base = { severity: "high" as const, internetExposed: true, category: "known_vulnerability" as const, confidence: "medium" as const, lastSeenAt: new Date().toISOString(), assetKind: "service" as const };
    const kev = computeScore({ ...base, kev: true });
    const noKev = computeScore({ ...base, kev: false });
    expect(kev.score).toBeGreaterThan(noKev.score);
    expect(kev.factors.exploit!).toBeGreaterThan(noKev.factors.exploit!);
  });

  it("an internet-facing exposure outranks an identical internal one", () => {
    const base = { severity: "high" as const, kev: false, category: "misconfiguration" as const, confidence: "medium" as const, lastSeenAt: new Date().toISOString(), assetKind: "host" as const };
    expect(computeScore({ ...base, internetExposed: true }).score)
      .toBeGreaterThan(computeScore({ ...base, internetExposed: false }).score);
    expect(PRIORITISATION_METHOD).toMatch(/explainable/);
  });

  it("stale evidence lowers the confidence/freshness contribution", () => {
    const base = { severity: "medium" as const, internetExposed: true, kev: false, category: "misconfiguration" as const, confidence: "high" as const, assetKind: "ip" as const };
    const fresh = computeScore({ ...base, lastSeenAt: new Date().toISOString() });
    const stale = computeScore({ ...base, lastSeenAt: new Date(Date.now() - 200 * 86_400_000).toISOString() });
    expect(fresh.factors.confidence!).toBeGreaterThan(stale.factors.confidence!);
  });
});

describe("exposure — prioritisation persistence", () => {
  beforeEach(resetDb);

  it("prioritising scores open exposures and moves them discovered→prioritised", async () => {
    const c = await discovered("acme");
    const before = await listExposures(c);
    expect(before.every((e) => e.lifecycleState === "discovered")).toBe(true);
    const { rescored } = await prioritiseExposures(c);
    expect(rescored).toBeGreaterThan(0);
    const after = await listExposures(c);
    expect(after.every((e) => e.lifecycleState === "prioritised")).toBe(true);
    expect(after[0]!.priorityScore).toBeGreaterThan(0);
    // listExposures is ordered by priority DESC.
    expect(after[0]!.priorityScore).toBeGreaterThanOrEqual(after[after.length - 1]!.priorityScore);
  });

  it("writes a score_change event and explains a single exposure", async () => {
    const c = await discovered("acme");
    await prioritiseExposures(c);
    const exp = (await listExposures(c))[0]!;
    const events = await listExposureEvents(c, exp.id);
    expect(events.some((e) => e.kind === "score_change")).toBe(true);
    const explained = await explainExposure(c, exp.id);
    expect(explained!.result.score).toBe(exp.priorityScore);
    expect(explained!.result.explanation.length).toBe(5);
  });
});

describe("exposure — CTEM lifecycle + remediation linkage", () => {
  beforeEach(resetDb);

  it("validate(true) → mobilise opens a remediation item → verify resolves it", async () => {
    const c = await discovered("acme");
    await prioritiseExposures(c);
    const exp = (await listExposures(c)).find((e) => e.severity === "critical" || e.severity === "high")!;

    const validated = await validateExposure(c, exp.id, "validated_true", "confirmed reachable");
    expect(validated.validationStatus).toBe("validated_true");
    expect(validated.lifecycleState).toBe("validated");

    const { remediationItemId } = await mobiliseExposure(c, exp.id, {});
    expect(remediationItemId).toBeTruthy();
    const board = await listRemediation(c, {});
    expect(board.items.some((i) => i.sourceProduct === "exposure" && i.sourceRef === exp.id)).toBe(true);
    expect((await getExposure(c, exp.id)).lifecycleState).toBe("mobilised");

    const verified = await verifyRemediation(c, exp.id, "patched");
    expect(verified.lifecycleState).toBe("verified");
    expect(verified.resolvedAt).toBeTruthy();
    const boardAfter = await listRemediation(c, {});
    const item = boardAfter.items.find((i) => i.sourceRef === exp.id)!;
    expect(item.status).toBe("resolved");

    const events = await listExposureEvents(c, exp.id);
    expect(events.map((e) => e.kind)).toEqual(expect.arrayContaining(["validated", "mobilised", "verified"]));
  });

  it("refuses to mobilise an unvalidated exposure", async () => {
    const c = await discovered("acme");
    const exp = (await listExposures(c))[0]!;
    await expect(mobiliseExposure(c, exp.id, {})).rejects.toThrow(/only a validated-true exposure/i);
  });

  it("a verified exposure that reappears is detected as returned", async () => {
    const c = await discovered("acme");
    await prioritiseExposures(c);
    const exp = (await listExposures(c))[0]!;
    await validateExposure(c, exp.id, "validated_true");
    await mobiliseExposure(c, exp.id, {});
    await verifyRemediation(c, exp.id);
    // Re-running discovery re-sees the same exposure → returned.
    const scope = (await withTenant(c, (db) => db.query<{ id: string }>(`SELECT id FROM exposure_scopes LIMIT 1`)))[0]!;
    await runDiscovery(c, { scopeId: scope.id });
    const after = await getExposure(c, exp.id);
    expect(after.lifecycleState).toBe("returned");
    expect(after.returnedCount).toBe(1);
  });

  it("accept-risk closes the exposure as accepted without remediation", async () => {
    const c = await discovered("acme");
    const exp = (await listExposures(c))[0]!;
    const accepted = await validateExposure(c, exp.id, "accepted_risk", "compensating control in place");
    expect(accepted.lifecycleState).toBe("accepted");
    expect(accepted.validationStatus).toBe("accepted_risk");
  });

  it("validate(false) dismisses a false positive and resolves it", async () => {
    const c = await discovered("acme");
    const exp = (await listExposures(c))[0]!;
    const dismissed = await validateExposure(c, exp.id, "validated_false", "not reachable in practice");
    expect(dismissed.validationStatus).toBe("validated_false");
    expect(dismissed.lifecycleState).toBe("accepted");
    expect(dismissed.resolvedAt).toBeTruthy();
  });
});
