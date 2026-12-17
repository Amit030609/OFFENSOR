/**
 * M9.2 — notifications & remediation tracking.
 *
 * Verifies that notifications are raised ONLY from real events (and are
 * idempotent), that remediation items track to closure with an append-only
 * history that the database refuses to mutate, and that nothing crosses a
 * tenant boundary.
 */
import { describe, it, expect, beforeEach, afterAll } from "vitest";
import { closeAllPools, withTenant } from "@offensor/data";
import { createMonitor, connectProvider, runCollection, openCase } from "@offensor/darkwatch";
import {
  syncNotifications, listNotifications, markNotificationRead,
  createRemediation, updateRemediationStatus, listRemediation, remediationDetail,
} from "../src/index.js";
import { resetDb, makeOrg, ctx, tenant } from "./helpers.js";

afterAll(async () => { await closeAllPools(); });

async function addEvidence(orgId: string, o: { id: string; severity: string; status: string; proven: boolean; text: string }) {
  const record = { id: o.id, findingId: `fnd_${o.id}`, severity: o.severity, status: o.status, proven: o.proven, summary: o.text, evidence: [] };
  await withTenant(tenant(orgId as any), async (db) => {
    await db.query(
      `INSERT INTO evidence_records (id, org_id, finding_id, source, severity, status, proven, finding_text, record, key_id, signature)
       VALUES ($1,$2,$3,'manual',$4,$5,$6,$7,$8::jsonb,'key_test','sig_test')`,
      [o.id, orgId, `fnd_${o.id}`, o.severity, o.status, o.proven, o.text, JSON.stringify(record)],
    );
  });
}

let orgA: Awaited<ReturnType<typeof makeOrg>>;
let orgB: Awaited<ReturnType<typeof makeOrg>>;
beforeEach(async () => {
  await resetDb();
  orgA = await makeOrg("Acme", "acme");
  orgB = await makeOrg("Globex", "globex");
});

describe("notifications", () => {
  it("raises nothing for an organisation with no real events", async () => {
    const r = await syncNotifications(ctx(orgA.id));
    expect(r.created).toBe(0);
    const list = await listNotifications(ctx(orgA.id));
    expect(list.total).toBe(0);
    expect(list.unread).toBe(0);
  });

  it("raises notifications only from real findings/cases and is idempotent", async () => {
    await addEvidence(orgA.id, { id: "evr_crit", severity: "critical", status: "open", proven: true, text: "RCE in upload handler" });
    await addEvidence(orgA.id, { id: "evr_low", severity: "low", status: "open", proven: false, text: "Cookie flag" });
    await openCase(ctx(orgA.id), { title: "Leaked credentials for finance team", severity: "high" });

    const first = await syncNotifications(ctx(orgA.id));
    // critical finding + open case → 2; the low finding does NOT raise one.
    expect(first.created).toBe(2);

    const list = await listNotifications(ctx(orgA.id));
    expect(list.total).toBe(2);
    expect(list.unread).toBe(2);
    expect(list.items.some((n) => n.kind === "new_finding" && n.severity === "critical")).toBe(true);
    expect(list.items.some((n) => n.kind === "new_case")).toBe(true);
    // Every notification points at a real source record.
    expect(list.items.every((n) => n.sourceRef && n.sourceProduct)).toBe(true);

    // Idempotent: re-syncing the same state creates nothing new.
    const second = await syncNotifications(ctx(orgA.id));
    expect(second.created).toBe(0);
    expect((await listNotifications(ctx(orgA.id))).total).toBe(2);
  });

  it("marks notifications read without losing them", async () => {
    await addEvidence(orgA.id, { id: "evr_h", severity: "high", status: "open", proven: true, text: "SSRF" });
    await syncNotifications(ctx(orgA.id));
    const before = await listNotifications(ctx(orgA.id));
    expect(before.unread).toBe(1);
    await markNotificationRead(ctx(orgA.id), before.items[0]!.id);
    const after = await listNotifications(ctx(orgA.id));
    expect(after.total).toBe(1);
    expect(after.unread).toBe(0);
    // Re-sync must not resurrect it as unread.
    await syncNotifications(ctx(orgA.id));
    expect((await listNotifications(ctx(orgA.id))).unread).toBe(0);
  });

  it("isolates notifications per tenant", async () => {
    await addEvidence(orgA.id, { id: "evr_a", severity: "critical", status: "open", proven: true, text: "Only A" });
    await syncNotifications(ctx(orgA.id));
    await syncNotifications(ctx(orgB.id));
    expect((await listNotifications(ctx(orgA.id))).total).toBe(1);
    expect((await listNotifications(ctx(orgB.id))).total).toBe(0);
  });
});

describe("remediation", () => {
  it("tracks a finding to closure with an append-only history", async () => {
    const item = await createRemediation(ctx(orgA.id), {
      sourceProduct: "proof", sourceRef: "evr_x", title: "Patch RCE", severity: "critical",
    });
    expect(item.status).toBe("open");

    await updateRemediationStatus(ctx(orgA.id), item.id, { status: "in_progress", note: "assigned to platform" });
    const resolved = await updateRemediationStatus(ctx(orgA.id), item.id, { status: "resolved", note: "patched + retested" });
    expect(resolved.status).toBe("resolved");

    const detail = await remediationDetail(ctx(orgA.id), item.id);
    expect(detail.events.map((e) => e.kind)).toEqual(["created", "status_change", "status_change"]);
    expect(detail.events[1]!.fromStatus).toBe("open");
    expect(detail.events[1]!.toStatus).toBe("in_progress");
    expect(detail.events[2]!.toStatus).toBe("resolved");

    const board = await listRemediation(ctx(orgA.id));
    expect(board.total).toBe(1);
    expect(board.byStatus["resolved"]).toBe(1);
  });

  it("is idempotent per source finding", async () => {
    const a = await createRemediation(ctx(orgA.id), { sourceProduct: "darkwatch", sourceRef: "dwi_1", title: "Reset creds" });
    const b = await createRemediation(ctx(orgA.id), { sourceProduct: "darkwatch", sourceRef: "dwi_1", title: "Reset creds again" });
    expect(b.id).toBe(a.id);
    expect((await listRemediation(ctx(orgA.id))).total).toBe(1);
  });

  it("rejects an invalid source product", async () => {
    await expect(
      createRemediation(ctx(orgA.id), { sourceProduct: "engine" as any, sourceRef: "x", title: "nope" }),
    ).rejects.toThrow();
  });

  it("the remediation history is append-only at the database layer", async () => {
    const item = await createRemediation(ctx(orgA.id), { sourceProduct: "proof", sourceRef: "evr_y", title: "Fix XSS" });
    await expect(
      withTenant(tenant(orgA.id as any), (db) =>
        db.query(`UPDATE remediation_events SET note = 'tampered' WHERE item_id = $1`, [item.id])),
    ).rejects.toThrow();
    await expect(
      withTenant(tenant(orgA.id as any), (db) =>
        db.query(`DELETE FROM remediation_events WHERE item_id = $1`, [item.id])),
    ).rejects.toThrow();
  });

  it("isolates remediation per tenant", async () => {
    await createRemediation(ctx(orgA.id), { sourceProduct: "proof", sourceRef: "evr_a", title: "A only" });
    expect((await listRemediation(ctx(orgA.id))).total).toBe(1);
    expect((await listRemediation(ctx(orgB.id))).total).toBe(0);
  });
});
