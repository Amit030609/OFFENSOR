import { describe, it, expect, beforeEach, afterAll } from "vitest";
import { resetDb, makeOrg, ctx } from "./helpers.js";
import { closeAllPools } from "@offensor/data";
import {
  createAdvisory,
  updateAdvisory,
  setAdvisoryStatus,
  listAdvisories,
  getAdvisory,
  libraryStats,
} from "../src/index.js";

let orgA: Awaited<ReturnType<typeof makeOrg>>;

beforeEach(async () => {
  await resetDb();
  orgA = await makeOrg("Acme", "acme");
});
afterAll(async () => {
  await closeAllPools();
});

describe("advisory CRUD", () => {
  it("creates with sane defaults and fetches", async () => {
    const a = await createAdvisory(ctx(orgA.id), {
      title: "Credential stuffing uptick",
      category: "threat_intel",
      severity: "high",
      domains: ["identity_cloud"],
      summary: "Increased password-spray against SSO.",
      references: [{ title: "Internal SOC note", url: "https://soc.acme.example/note/1" }],
      tags: ["identity", "sso"],
    });
    expect(a.status).toBe("draft");
    expect(a.category).toBe("threat_intel");
    expect(a.domains).toContain("identity_cloud");
    expect(a.references[0]!.title).toBe("Internal SOC note");

    const got = await getAdvisory(ctx(orgA.id), a.id);
    expect(got!.id).toBe(a.id);
  });

  it("rejects an empty title and unknown category/severity", async () => {
    await expect(createAdvisory(ctx(orgA.id), { title: "" })).rejects.toThrow(/title is required/i);
    // @ts-expect-error invalid
    await expect(createAdvisory(ctx(orgA.id), { title: "x", category: "nope" })).rejects.toThrow(/unknown advisory category/i);
    // @ts-expect-error invalid
    await expect(createAdvisory(ctx(orgA.id), { title: "x", severity: "nope" })).rejects.toThrow(/unknown severity/i);
  });

  it("updates fields and preserves the id", async () => {
    const a = await createAdvisory(ctx(orgA.id), { title: "Draft note" });
    const up = await updateAdvisory(ctx(orgA.id), a.id, {
      title: "Refined note",
      severity: "medium",
      domains: ["web_api", "ai_agents"],
      body: "Full detail here.",
    });
    expect(up.id).toBe(a.id);
    expect(up.title).toBe("Refined note");
    expect(up.severity).toBe("medium");
    expect(up.domains).toEqual(["web_api", "ai_agents"]);
    expect(up.body).toBe("Full detail here.");
  });
});

describe("publish lifecycle", () => {
  it("publishes (stamping publishedAt) then archives", async () => {
    const a = await createAdvisory(ctx(orgA.id), { title: "Detection rule" });
    const pub = await setAdvisoryStatus(ctx(orgA.id), a.id, "published");
    expect(pub.status).toBe("published");
    expect(pub.publishedAt).toBeTruthy();
    const firstPublishedAt = pub.publishedAt;

    // Re-publishing keeps the original timestamp.
    const again = await setAdvisoryStatus(ctx(orgA.id), a.id, "published");
    expect(String(again.publishedAt)).toBe(String(firstPublishedAt));

    const arch = await setAdvisoryStatus(ctx(orgA.id), a.id, "archived");
    expect(arch.status).toBe("archived");
  });
});

describe("filtering & stats", () => {
  it("filters by status, category and domain", async () => {
    const d = await createAdvisory(ctx(orgA.id), { title: "D", category: "detection", domains: ["web_api"] });
    await setAdvisoryStatus(ctx(orgA.id), d.id, "published");
    await createAdvisory(ctx(orgA.id), { title: "P", category: "playbook", domains: ["identity_cloud"] });

    expect((await listAdvisories(ctx(orgA.id), { status: "published" })).length).toBe(1);
    expect((await listAdvisories(ctx(orgA.id), { category: "playbook" })).length).toBe(1);
    expect((await listAdvisories(ctx(orgA.id), { domain: "web_api" })).length).toBe(1);
    expect((await listAdvisories(ctx(orgA.id), { domain: "ot_ics" })).length).toBe(0);

    const stats = await libraryStats(ctx(orgA.id));
    expect(stats.total).toBe(2);
    expect(stats.byStatus.published).toBe(1);
    expect(stats.byStatus.draft).toBe(1);
    expect(stats.byCategory.detection).toBe(1);
    expect(stats.byCategory.playbook).toBe(1);
  });
});

describe("tenant isolation (RLS)", () => {
  it("never leaks advisories across tenants", async () => {
    const orgB = await makeOrg("Globex", "globex");
    const a = await createAdvisory(ctx(orgA.id), { title: "Acme only" });
    expect((await listAdvisories(ctx(orgB.id))).length).toBe(0);
    expect(await getAdvisory(ctx(orgB.id), a.id)).toBeNull();
    expect((await libraryStats(ctx(orgB.id))).total).toBe(0);
    expect((await listAdvisories(ctx(orgA.id))).length).toBe(1);
  });
});
