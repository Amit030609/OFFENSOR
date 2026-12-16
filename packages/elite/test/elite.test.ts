import { describe, it, expect, beforeEach, afterAll } from "vitest";
import { resetDb, makeOrg, ctx, seedActiveRun } from "./helpers.js";
import { closeAllPools } from "@offensor/data";
import {
  createEngagement,
  listEngagements,
  getEngagement,
  updateEngagement,
  advanceEngagement,
  addMilestone,
  setMilestoneStatus,
  listMilestones,
  addDeliverable,
  setDeliverableStatus,
  listDeliverables,
  engagementOverview,
} from "../src/index.js";

let orgA: Awaited<ReturnType<typeof makeOrg>>;

beforeEach(async () => {
  await resetDb();
  orgA = await makeOrg("Acme", "acme");
});
afterAll(async () => {
  await closeAllPools();
});

describe("engagement lifecycle", () => {
  it("creates, lists and fetches an engagement with sane defaults", async () => {
    const e = await createEngagement(ctx(orgA.id), { name: "Q1 external pentest", type: "penetration_test" });
    expect(e.status).toBe("proposed");
    expect(e.type).toBe("penetration_test");
    expect(e.scopeIds).toEqual([]);

    const list = await listEngagements(ctx(orgA.id));
    expect(list.length).toBe(1);
    const got = await getEngagement(ctx(orgA.id), e.id);
    expect(got!.id).toBe(e.id);
  });

  it("rejects an empty name and an unknown type", async () => {
    await expect(createEngagement(ctx(orgA.id), { name: "" })).rejects.toThrow(/name is required/i);
    // @ts-expect-error — deliberately invalid type
    await expect(createEngagement(ctx(orgA.id), { name: "x", type: "nope" })).rejects.toThrow(/unknown engagement type/i);
  });

  it("advances forward only and stamps timestamps", async () => {
    const e = await createEngagement(ctx(orgA.id), { name: "Advisory", type: "advisory" });
    const scoping = await advanceEngagement(ctx(orgA.id), e.id, "scoping");
    expect(scoping.status).toBe("scoping");
    const active = await advanceEngagement(ctx(orgA.id), e.id, "active");
    expect(active.status).toBe("active");
    expect(active.startedAt).toBeTruthy();
    const delivered = await advanceEngagement(ctx(orgA.id), e.id, "delivered");
    expect(delivered.deliveredAt).toBeTruthy();

    // Cannot move backwards.
    await expect(advanceEngagement(ctx(orgA.id), e.id, "active")).rejects.toThrow(/cannot move/i);
  });

  it("patches mutable fields and scope links", async () => {
    const e = await createEngagement(ctx(orgA.id), { name: "Advisory" });
    const updated = await updateEngagement(ctx(orgA.id), e.id, {
      summary: "Scoped to external web estate.",
      leadUserId: "usr_LEAD00000000000000000001",
      scopeIds: ["asc_example1", "asc_example2"],
    });
    expect(updated.summary).toBe("Scoped to external web estate.");
    expect(updated.leadUserId).toBe("usr_LEAD00000000000000000001");
    expect(updated.scopeIds).toEqual(["asc_example1", "asc_example2"]);
  });
});

describe("milestones", () => {
  it("appends in order and tracks status", async () => {
    const e = await createEngagement(ctx(orgA.id), { name: "Pentest", type: "penetration_test" });
    const m1 = await addMilestone(ctx(orgA.id), { engagementId: e.id, title: "Kick-off" });
    const m2 = await addMilestone(ctx(orgA.id), { engagementId: e.id, title: "Testing" });
    expect(m1.position).toBe(0);
    expect(m2.position).toBe(1);

    const done = await setMilestoneStatus(ctx(orgA.id), m1.id, "done");
    expect(done.status).toBe("done");

    const list = await listMilestones(ctx(orgA.id), e.id);
    expect(list.map((m) => m.title)).toEqual(["Kick-off", "Testing"]);
  });

  it("rejects a milestone for a missing engagement", async () => {
    await expect(addMilestone(ctx(orgA.id), { engagementId: "eng_missing", title: "x" })).rejects.toThrow(/not found/i);
  });
});

describe("deliverables", () => {
  it("adds, references evidence, and transitions to delivered with a timestamp", async () => {
    const e = await createEngagement(ctx(orgA.id), { name: "Pentest", type: "penetration_test" });
    const d = await addDeliverable(ctx(orgA.id), {
      engagementId: e.id,
      title: "Final report",
      kind: "report",
      evidenceIds: ["evd_one", "evd_two"],
    });
    expect(d.status).toBe("draft");
    expect(d.evidenceIds).toEqual(["evd_one", "evd_two"]);

    const review = await setDeliverableStatus(ctx(orgA.id), d.id, "in_review");
    expect(review.status).toBe("in_review");
    const delivered = await setDeliverableStatus(ctx(orgA.id), d.id, "delivered");
    expect(delivered.status).toBe("delivered");
    expect(delivered.deliveredAt).toBeTruthy();

    const list = await listDeliverables(ctx(orgA.id), e.id);
    expect(list.length).toBe(1);
  });
});

describe("engagement overview (Engine + Proof integration)", () => {
  it("rolls up findings from runs executed under linked scopes only", async () => {
    // One linked run (counts) and one unlinked run (must be excluded).
    const linked = await seedActiveRun(orgA.id, "https://acme.example");
    const other = await seedActiveRun(orgA.id, "https://other.example");

    const e = await createEngagement(ctx(orgA.id), {
      name: "Acme pentest",
      type: "penetration_test",
      scopeIds: [linked.scopeId],
    });
    await addMilestone(ctx(orgA.id), { engagementId: e.id, title: "Kick-off" });
    const d = await addDeliverable(ctx(orgA.id), { engagementId: e.id, title: "Report" });
    await setDeliverableStatus(ctx(orgA.id), d.id, "delivered");

    const ov = (await engagementOverview(ctx(orgA.id), e.id))!;
    expect(ov.engagement.id).toBe(e.id);
    expect(ov.runs.total).toBe(1); // only the linked run
    expect(ov.runs.completed).toBe(1);
    expect(ov.runs.findings).toBe(linked.summary.findings ?? 0);
    expect(ov.runs.findings).toBeGreaterThan(0);
    // The other run's findings are NOT counted.
    expect(ov.runs.findings).not.toBe((linked.summary.findings ?? 0) + (other.summary.findings ?? 0));
    expect(ov.milestones.total).toBe(1);
    expect(ov.deliverables.delivered).toBe(1);
  });

  it("returns null for a missing engagement and empty rollup with no linked scopes", async () => {
    expect(await engagementOverview(ctx(orgA.id), "eng_missing")).toBeNull();
    const e = await createEngagement(ctx(orgA.id), { name: "Empty" });
    const ov = (await engagementOverview(ctx(orgA.id), e.id))!;
    expect(ov.runs.total).toBe(0);
    expect(ov.runs.findings).toBe(0);
  });
});

describe("tenant isolation (RLS)", () => {
  it("never leaks engagements, milestones or deliverables across tenants", async () => {
    const orgB = await makeOrg("Globex", "globex");
    const e = await createEngagement(ctx(orgA.id), { name: "Acme pentest" });
    await addMilestone(ctx(orgA.id), { engagementId: e.id, title: "Kick-off" });
    await addDeliverable(ctx(orgA.id), { engagementId: e.id, title: "Report" });

    expect((await listEngagements(ctx(orgB.id))).length).toBe(0);
    expect(await getEngagement(ctx(orgB.id), e.id)).toBeNull();
    expect((await listMilestones(ctx(orgB.id), e.id)).length).toBe(0);
    expect((await listDeliverables(ctx(orgB.id), e.id)).length).toBe(0);
    expect(await engagementOverview(ctx(orgB.id), e.id)).toBeNull();

    expect((await listEngagements(ctx(orgA.id))).length).toBe(1);
  });
});
