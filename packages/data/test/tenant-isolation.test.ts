/**
 * Tenant isolation is the platform's most important security property, so it is
 * tested against a real Postgres instance — not mocked. These tests prove that
 * Row-Level Security blocks cross-tenant access even when the application layer
 * is deliberately bypassed (raw SQL, missing tenant context, forged org_id).
 */

import { describe, it, expect, beforeEach, afterAll } from "vitest";
import { tenant, type OrgId } from "@offensor/platform-core";
import {
  createOrganization,
  getOwnOrganization,
  createWorkspace,
  listWorkspaces,
  getWorkspace,
  withTenant,
} from "../src/index.js";
import { getPool, closeAllPools } from "../src/pool.js";
import { withAdmin } from "../src/tenant-db.js";
import { resetDb } from "./helpers.js";

let orgA: Awaited<ReturnType<typeof createOrganization>>;
let orgB: Awaited<ReturnType<typeof createOrganization>>;

beforeEach(async () => {
  await resetDb();
  orgA = await createOrganization({ name: "Acme Corp", slug: "acme" });
  orgB = await createOrganization({ name: "Globex Inc", slug: "globex" });
});

afterAll(async () => {
  await closeAllPools();
});

describe("tenant isolation (Postgres RLS)", () => {
  it("a tenant sees only its own workspaces", async () => {
    await createWorkspace(tenant(orgA.id), { name: "A-prod", slug: "prod" });
    await createWorkspace(tenant(orgA.id), { name: "A-stage", slug: "stage" });
    await createWorkspace(tenant(orgB.id), { name: "B-prod", slug: "prod" });

    const a = await listWorkspaces(tenant(orgA.id));
    const b = await listWorkspaces(tenant(orgB.id));

    expect(a.map((w) => w.name).sort()).toEqual(["A-prod", "A-stage"]);
    expect(b.map((w) => w.name)).toEqual(["B-prod"]);
    expect(a.every((w) => w.org_id === orgA.id)).toBe(true);
  });

  it("a tenant cannot read another tenant's workspace by id", async () => {
    const bWs = await createWorkspace(tenant(orgB.id), { name: "B-secret", slug: "secret" });
    // A asks for B's workspace id directly:
    const seen = await getWorkspace(tenant(orgA.id), bWs.id);
    expect(seen).toBeNull();
    // B can still see its own:
    expect(await getWorkspace(tenant(orgB.id), bWs.id)).not.toBeNull();
  });

  it("a tenant sees only its own organisation record", async () => {
    const a = await getOwnOrganization(tenant(orgA.id));
    expect(a?.slug).toBe("acme");
    // Even scoped to A, a query cannot surface B's org row.
    const everythingVisibleToA = await withTenant(tenant(orgA.id), (db) =>
      db.query<{ slug: string }>("SELECT slug FROM organizations"),
    );
    expect(everythingVisibleToA.map((r) => r.slug)).toEqual(["acme"]);
  });

  it("RLS WITH CHECK rejects forging another tenant's org_id on insert", async () => {
    // Scoped to A, try to smuggle a row belonging to B via raw SQL.
    await expect(
      withTenant(tenant(orgA.id), (db) =>
        db.query(
          `INSERT INTO workspaces (id, org_id, name, slug) VALUES ($1, $2, $3, $4)`,
          ["ws_forged00000000000000000000", orgB.id, "evil", "evil"],
        ),
      ),
    ).rejects.toThrow(/row-level security/i);

    // Nothing leaked into B.
    expect(await listWorkspaces(tenant(orgB.id))).toHaveLength(0);
  });

  it("with NO tenant context, the app role sees nothing (default-deny)", async () => {
    await createWorkspace(tenant(orgA.id), { name: "A-prod", slug: "prod" });

    // Bypass withTenant entirely: raw app connection, no app.current_org set.
    const client = await getPool("app").connect();
    try {
      const ws = await client.query("SELECT * FROM workspaces");
      const orgs = await client.query("SELECT * FROM organizations");
      expect(ws.rows).toHaveLength(0);
      expect(orgs.rows).toHaveLength(0);
    } finally {
      client.release();
    }
  });

  it("FORCE RLS also constrains the owner role on data tables", async () => {
    await createWorkspace(tenant(orgA.id), { name: "A-prod", slug: "prod" });
    // Owner role, no tenant GUC: FORCE ROW LEVEL SECURITY means even owner is filtered.
    const rows = await withAdmin((db) => db.query("SELECT * FROM workspaces"));
    expect(rows).toHaveLength(0);
  });

  it("a rolled-back tenant transaction leaves no trace", async () => {
    await expect(
      withTenant(tenant(orgA.id), async (db) => {
        await db.query(
          `INSERT INTO workspaces (id, org_id, name, slug) VALUES ($1, $2, $3, $4)`,
          ["ws_rollback0000000000000000000", orgA.id, "temp", "temp"],
        );
        throw new Error("boom");
      }),
    ).rejects.toThrow("boom");

    expect(await listWorkspaces(tenant(orgA.id))).toHaveLength(0);
  });

  it("the tenant boundary is a hard string match, not a prefix", async () => {
    // Guard against a sloppy policy that might use LIKE/prefix matching.
    const fakeOrg = (orgA.id + "x") as OrgId;
    const seen = await listWorkspaces(tenant(fakeOrg));
    expect(seen).toHaveLength(0);
  });
});
