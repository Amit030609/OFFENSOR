import { describe, it, expect, beforeEach, afterAll } from "vitest";
import { resetDb, makeOrg, ctx, seedFinding, seedActiveScope } from "./helpers.js";
import { closeAllPools } from "@offensor/data";
import {
  getTrustProfile,
  upsertTrustProfile,
  acceptRisk,
  withdrawRiskAcceptance,
  listRiskAcceptances,
  listAuthorizations,
  generateAssuranceDoc,
  listAssuranceDocs,
  getAssuranceDoc,
} from "../src/index.js";

let orgA: Awaited<ReturnType<typeof makeOrg>>;

beforeEach(async () => {
  await resetDb();
  orgA = await makeOrg("Acme", "acme");
});
afterAll(async () => {
  await closeAllPools();
});

describe("trust profile", () => {
  it("returns null before one exists, then upserts", async () => {
    expect(await getTrustProfile(ctx(orgA.id))).toBeNull();

    const created = await upsertTrustProfile(ctx(orgA.id), {
      legalName: "Acme Corporation Ltd",
      statement: "We take security seriously.",
      contactEmail: "security@acme.example",
      published: true,
    });
    expect(created.legalName).toBe("Acme Corporation Ltd");
    expect(created.published).toBe(true);

    const updated = await upsertTrustProfile(ctx(orgA.id), {
      legalName: "Acme Corporation Ltd",
      published: false,
    });
    expect(updated.published).toBe(false);

    const fetched = await getTrustProfile(ctx(orgA.id));
    expect(fetched!.legalName).toBe("Acme Corporation Ltd");
  });
});

describe("testing authorizations (read from Engine scopes)", () => {
  it("reflects Engine scopes with derived lifecycle totals", async () => {
    const empty = await listAuthorizations(ctx(orgA.id));
    expect(empty.authorizations.length).toBe(0);
    expect(empty.totals.active).toBe(0);

    await seedActiveScope(orgA.id);
    const summary = await listAuthorizations(ctx(orgA.id));
    expect(summary.authorizations.length).toBe(1);
    expect(summary.authorizations[0]!.status).toBe("active");
    expect(summary.authorizations[0]!.domains).toContain("web_api");
    expect(summary.authorizations[0]!.targets).toBe(1);
    expect(summary.totals.active).toBe(1);
  });
});

describe("risk acceptances (immutable governance decisions)", () => {
  it("accepts and withdraws without deleting, preserving the record", async () => {
    const accepted = await acceptRisk(ctx(orgA.id), {
      findingId: "F-1",
      title: "Accept residual risk on legacy endpoint",
      reason: "Compensating controls in place; decommission scheduled Q2.",
    });
    expect(accepted.status).toBe("active");

    const withdrawn = await withdrawRiskAcceptance(ctx(orgA.id), accepted.id);
    expect(withdrawn.status).toBe("withdrawn");
    expect(withdrawn.id).toBe(accepted.id);

    // The record is still present (never deleted), now withdrawn.
    const all = await listRiskAcceptances(ctx(orgA.id));
    expect(all.length).toBe(1);
    expect(all[0]!.status).toBe("withdrawn");

    // Withdrawing again (no active row) throws not found.
    await expect(withdrawRiskAcceptance(ctx(orgA.id), accepted.id)).rejects.toThrow(/not found/i);
  });

  it("rejects an acceptance missing finding, title or reason", async () => {
    await expect(
      acceptRisk(ctx(orgA.id), { findingId: "", title: "x", reason: "y" }),
    ).rejects.toThrow(/findingId, title and reason are required/i);
  });
});

describe("assurance documents (immutable, honest snapshots)", () => {
  it("snapshots evidence-backed posture with a non-certification disclaimer", async () => {
    await seedFinding(orgA.id, "F-1", "critical", "open", true, [{ framework: "iso27001", ref: "A.8.3" }]);
    await seedFinding(orgA.id, "F-2", "high", "fixed", false, [{ framework: "iso27001", ref: "A.8.9" }]);
    await seedActiveScope(orgA.id);

    const doc = await generateAssuranceDoc(ctx(orgA.id), "Q4 assurance summary");
    expect(doc.title).toBe("Q4 assurance summary");
    expect(doc.kind).toBe("assurance_summary");
    expect(doc.content.evidence.total).toBeGreaterThanOrEqual(2);
    expect(doc.content.evidence.openProven).toBe(1);
    expect(doc.content.authorizations.active).toBe(1);
    expect(doc.content.frameworks.length).toBeGreaterThan(0);
    expect(doc.content.disclaimer).toMatch(/not a certification/i);

    const fetched = await getAssuranceDoc(ctx(orgA.id), doc.id);
    expect(fetched!.id).toBe(doc.id);

    // Immutable: adding evidence does not alter the stored snapshot.
    await seedFinding(orgA.id, "F-3", "high", "open", true, [{ framework: "iso27001", ref: "A.8.16" }]);
    const refetched = await getAssuranceDoc(ctx(orgA.id), doc.id);
    expect(refetched!.content.evidence.openProven).toBe(1);

    const list = await listAssuranceDocs(ctx(orgA.id));
    expect(list.length).toBe(1);
  });

  it("defaults the title when none is given", async () => {
    const doc = await generateAssuranceDoc(ctx(orgA.id));
    expect(doc.title).toBe("Assurance summary");
  });
});

describe("tenant isolation (RLS)", () => {
  it("never leaks profiles, risk acceptances or assurance docs across tenants", async () => {
    const orgB = await makeOrg("Globex", "globex");
    await upsertTrustProfile(ctx(orgA.id), { legalName: "Acme", published: true });
    await acceptRisk(ctx(orgA.id), { findingId: "F-1", title: "t", reason: "r" });
    const doc = await generateAssuranceDoc(ctx(orgA.id));

    expect(await getTrustProfile(ctx(orgB.id))).toBeNull();
    expect((await listRiskAcceptances(ctx(orgB.id))).length).toBe(0);
    expect((await listAssuranceDocs(ctx(orgB.id))).length).toBe(0);
    expect(await getAssuranceDoc(ctx(orgB.id), doc.id)).toBeNull();

    // A's authorizations are its own (B sees none of A's scopes).
    await seedActiveScope(orgA.id);
    expect((await listAuthorizations(ctx(orgB.id))).authorizations.length).toBe(0);
    expect((await listAuthorizations(ctx(orgA.id))).authorizations.length).toBe(1);
  });
});
