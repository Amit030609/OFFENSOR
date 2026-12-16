import { describe, it, expect, beforeEach, afterAll } from "vitest";
import { resetDb, makeOrg, ctx, seedFinding } from "./helpers.js";
import { closeAllPools } from "@offensor/data";
import {
  adoptFramework,
  archiveAdoption,
  listAdoptions,
  assignControlOwner,
  listAssignments,
  computeComplianceStatus,
  captureAssessment,
  listAssessments,
  getAssessment,
} from "../src/index.js";

let orgA: Awaited<ReturnType<typeof makeOrg>>;

beforeEach(async () => {
  await resetDb();
  orgA = await makeOrg("Acme", "acme");
});
afterAll(async () => {
  await closeAllPools();
});

describe("framework adoptions", () => {
  it("adopts a catalogued framework idempotently and re-activates after archive", async () => {
    const a1 = await adoptFramework(ctx(orgA.id), "iso27001");
    expect(a1.frameworkId).toBe("iso27001");
    expect(a1.status).toBe("active");

    // idempotent: same adoption row re-activated
    const a2 = await adoptFramework(ctx(orgA.id), "iso27001");
    expect(a2.id).toBe(a1.id);

    const archived = await archiveAdoption(ctx(orgA.id), "iso27001");
    expect(archived.status).toBe("archived");

    const reactivated = await adoptFramework(ctx(orgA.id), "iso27001");
    expect(reactivated.id).toBe(a1.id);
    expect(reactivated.status).toBe("active");

    const list = await listAdoptions(ctx(orgA.id));
    expect(list.length).toBe(1);
  });

  it("rejects an empty framework id and an unknown framework", async () => {
    await expect(adoptFramework(ctx(orgA.id), "")).rejects.toThrow(/frameworkId is required/i);
    await expect(adoptFramework(ctx(orgA.id), "nope")).rejects.toThrow(/not found/i);
  });

  it("archive of a non-adopted framework throws not found", async () => {
    await expect(archiveAdoption(ctx(orgA.id), "soc2")).rejects.toThrow(/not found/i);
  });
});

describe("control ownership", () => {
  it("assigns and re-assigns a control owner (upsert per framework+control)", async () => {
    const first = await assignControlOwner(ctx(orgA.id), {
      frameworkId: "iso27001",
      controlRef: "A.8.3",
      ownerUserId: "usr_OWNER0000000000000000001",
      note: "Access team",
    });
    expect(first.ownerUserId).toBe("usr_OWNER0000000000000000001");

    const second = await assignControlOwner(ctx(orgA.id), {
      frameworkId: "iso27001",
      controlRef: "A.8.3",
      ownerUserId: "usr_OWNER0000000000000000002",
    });
    expect(second.id).toBe(first.id);
    expect(second.ownerUserId).toBe("usr_OWNER0000000000000000002");

    const all = await listAssignments(ctx(orgA.id));
    expect(all.length).toBe(1);
    const scoped = await listAssignments(ctx(orgA.id), "soc2");
    expect(scoped.length).toBe(0);
  });

  it("rejects an assignment missing framework or control", async () => {
    await expect(
      assignControlOwner(ctx(orgA.id), { frameworkId: "", controlRef: "A.8.3" }),
    ).rejects.toThrow(/frameworkId and controlRef are required/i);
  });
});

describe("compliance status & gap analysis (Proof integration)", () => {
  it("derives satisfied / attention / gap states from evidence coverage", async () => {
    await adoptFramework(ctx(orgA.id), "iso27001");
    // A.8.3: covered, closed+fixed -> satisfied
    await seedFinding(orgA.id, "F-1", "high", "fixed", false, [{ framework: "iso27001", ref: "A.8.3" }]);
    // A.8.9: covered, open+proven -> attention
    await seedFinding(orgA.id, "F-2", "critical", "open", true, [{ framework: "iso27001", ref: "A.8.9" }]);
    // A.8.16 and A.5.7: no evidence -> gap

    const status = await computeComplianceStatus(ctx(orgA.id));
    expect(status.frameworks.length).toBe(1);
    const iso = status.frameworks[0]!;
    expect(iso.frameworkId).toBe("iso27001");
    expect(iso.adopted).toBe(true);
    expect(iso.totalControls).toBe(4);
    expect(iso.satisfied).toBe(1);
    expect(iso.attention).toBe(1);
    expect(iso.gaps).toBe(2);
    expect(iso.coverageRatio).toBeCloseTo(0.25, 5);

    const byRef = new Map(iso.controls.map((c) => [c.ref, c]));
    expect(byRef.get("A.8.3")!.state).toBe("satisfied");
    expect(byRef.get("A.8.9")!.state).toBe("attention");
    expect(byRef.get("A.8.16")!.state).toBe("gap");
    expect(status.totals.adoptedFrameworks).toBe(1);
    expect(status.totals.gaps).toBe(2);
  });

  it("only includes adopted frameworks unless includeAll is set", async () => {
    await adoptFramework(ctx(orgA.id), "soc2");
    const adoptedOnly = await computeComplianceStatus(ctx(orgA.id));
    expect(adoptedOnly.frameworks.map((f) => f.frameworkId)).toEqual(["soc2"]);

    const all = await computeComplianceStatus(ctx(orgA.id), { includeAll: true });
    expect(all.frameworks.length).toBeGreaterThan(1);
    expect(all.frameworks.find((f) => f.frameworkId === "iso27001")!.adopted).toBe(false);
  });

  it("overlays control owners onto the status", async () => {
    await adoptFramework(ctx(orgA.id), "iso27001");
    await assignControlOwner(ctx(orgA.id), {
      frameworkId: "iso27001",
      controlRef: "A.8.3",
      ownerUserId: "usr_OWNER0000000000000000001",
    });
    const status = await computeComplianceStatus(ctx(orgA.id));
    const a83 = status.frameworks[0]!.controls.find((c) => c.ref === "A.8.3")!;
    expect(a83.ownerUserId).toBe("usr_OWNER0000000000000000001");
  });
});

describe("compliance assessments (immutable snapshots)", () => {
  it("captures a point-in-time snapshot that does not move when evidence changes", async () => {
    await adoptFramework(ctx(orgA.id), "iso27001");
    await seedFinding(orgA.id, "F-1", "high", "fixed", false, [{ framework: "iso27001", ref: "A.8.3" }]);

    const snap = await captureAssessment(ctx(orgA.id), "iso27001");
    expect(snap.frameworkId).toBe("iso27001");
    expect(snap.coveredControls).toBe(1);
    expect(snap.totalControls).toBe(4);
    expect(snap.summary.name).toBe("ISO/IEC 27001");

    // Add more coverage after the snapshot.
    await seedFinding(orgA.id, "F-2", "high", "fixed", false, [{ framework: "iso27001", ref: "A.8.9" }]);

    const refetched = await getAssessment(ctx(orgA.id), snap.id);
    expect(refetched!.coveredControls).toBe(1); // unchanged — immutable

    const live = await computeComplianceStatus(ctx(orgA.id));
    expect(live.frameworks[0]!.satisfied).toBe(2); // live view has moved on

    const list = await listAssessments(ctx(orgA.id), "iso27001");
    expect(list.length).toBe(1);
  });

  it("rejects capturing an unknown framework", async () => {
    await expect(captureAssessment(ctx(orgA.id), "nope")).rejects.toThrow(/not found/i);
  });
});

describe("tenant isolation (RLS)", () => {
  it("never leaks adoptions, assignments or assessments across tenants", async () => {
    const orgB = await makeOrg("Globex", "globex");
    await adoptFramework(ctx(orgA.id), "iso27001");
    await assignControlOwner(ctx(orgA.id), { frameworkId: "iso27001", controlRef: "A.8.3" });
    await seedFinding(orgA.id, "F-1", "high", "fixed", false, [{ framework: "iso27001", ref: "A.8.3" }]);
    await captureAssessment(ctx(orgA.id), "iso27001");

    expect((await listAdoptions(ctx(orgB.id))).length).toBe(0);
    expect((await listAssignments(ctx(orgB.id))).length).toBe(0);
    expect((await listAssessments(ctx(orgB.id))).length).toBe(0);

    // B's status shows no adopted frameworks (its own empty tenant).
    const bStatus = await computeComplianceStatus(ctx(orgB.id));
    expect(bStatus.totals.adoptedFrameworks).toBe(0);

    // A still sees its own data.
    expect((await listAdoptions(ctx(orgA.id))).length).toBe(1);
  });

  it("a tenant cannot read another tenant's assessment by id", async () => {
    const orgB = await makeOrg("Globex", "globex");
    await adoptFramework(ctx(orgA.id), "iso27001");
    await seedFinding(orgA.id, "F-1", "high", "fixed", false, [{ framework: "iso27001", ref: "A.8.3" }]);
    const snap = await captureAssessment(ctx(orgA.id), "iso27001");
    expect(await getAssessment(ctx(orgB.id), snap.id)).toBeNull();
  });
});
