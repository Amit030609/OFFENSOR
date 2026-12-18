import { describe, it, expect, beforeEach, afterAll } from "vitest";
import { closeAllPools } from "@offensor/data";
import { queryAudit } from "@offensor/audit";
import {
  DATA_CATEGORIES,
  ERASABLE_TABLES,
  RETENTION_CATEGORIES,
  inventorySummary,
  listRetentionPolicies,
  setRetentionPolicy,
  enforceRetention,
  retentionCatalogue,
  planTenantErasure,
  eraseTenant,
  listErasures,
  ErasureIncompleteError,
} from "../src/index.js";
import { resetDb, makeOrg, ctx, principal, withAdmin, seedRow } from "./helpers.js";
import { isPlatformError } from "@offensor/platform-core";

afterAll(async () => {
  await closeAllPools();
});

beforeEach(async () => {
  await resetDb();
});

const DAY = 86_400_000;

async function seedEvent(orgId: string, ageDays: number, id: string) {
  const occurred = new Date(Date.now() - ageDays * DAY).toISOString();
  await seedRow(
    orgId as never,
    `INSERT INTO domain_events (id, org_id, type, payload, occurred_at) VALUES ($1,$2,'test.event','{}'::jsonb,$3)`,
    [id, orgId, occurred],
  );
}

async function countEvents(orgId: string): Promise<number> {
  return withAdmin(async (db) => {
    await db.query("SELECT set_config('app.current_org', $1, true)", [orgId]);
    const [{ n }] = await db.query<{ n: number }>(
      `SELECT count(*)::int AS n FROM domain_events WHERE org_id = $1`,
      [orgId],
    );
    return n;
  });
}

describe("data inventory — completeness against the live schema", () => {
  it("covers EXACTLY the tenant (org_id) tables, minus the erasure ledger", async () => {
    const live = await withAdmin((db) =>
      db.query<{ table_name: string }>(
        `SELECT table_name FROM information_schema.columns
          WHERE table_schema = 'public' AND column_name = 'org_id'
          ORDER BY table_name`,
      ),
    );
    const liveOrgTables = new Set(live.map((r) => r.table_name));
    // erasure_log carries org_id but is the durable ledger — deliberately excluded.
    liveOrgTables.delete("erasure_log");

    const registered = new Set(ERASABLE_TABLES);

    const missing = [...liveOrgTables].filter((t) => !registered.has(t));
    const extra = [...registered].filter((t) => !liveOrgTables.has(t));

    expect({ missing, extra }).toEqual({ missing: [], extra: [] });
  });

  it("append-only flags match the deny_mutation triggers in the database", async () => {
    const trig = await withAdmin((db) =>
      db.query<{ event_object_table: string }>(
        `SELECT event_object_table FROM information_schema.triggers
          WHERE action_statement LIKE '%deny_mutation%'
          GROUP BY event_object_table`,
      ),
    );
    const dbAppendOnly = new Set(trig.map((r) => r.event_object_table));
    // Control-plane tables are append-only too but live OUTSIDE the tenant data
    // inventory by design (no org_id; not customer data), so they are not
    // DATA_CATEGORIES. Exclude them here, as the org-table check excludes the
    // erasure ledger above.
    dbAppendOnly.delete("platform_admin_events");
    const registryAppendOnly = new Set(
      DATA_CATEGORIES.filter((c) => c.appendOnly).map((c) => c.table),
    );
    expect([...registryAppendOnly].sort()).toEqual([...dbAppendOnly].sort());
  });

  it("every retention category is non-append-only and names a real age column", () => {
    for (const c of RETENTION_CATEGORIES) {
      expect(c.appendOnly).toBe(false);
      expect(c.retention?.ageColumn).toBeTruthy();
    }
    expect(inventorySummary().tenantTables).toBe(DATA_CATEGORIES.length);
  });
});

describe("retention policy configuration (RLS-enforced)", () => {
  it("rejects a non-retention-eligible category", async () => {
    const org = await makeOrg("Acme", "acme");
    await expect(
      setRetentionPolicy(ctx(org.id), { category: "audit_log", retentionDays: 30 }),
    ).rejects.toSatisfy((e: unknown) => isPlatformError(e));
  });

  it("rejects a sub-day retention window", async () => {
    const org = await makeOrg("Acme", "acme");
    await expect(
      setRetentionPolicy(ctx(org.id), { category: "domain_events", retentionDays: 0 }),
    ).rejects.toSatisfy((e: unknown) => isPlatformError(e));
  });

  it("upserts and lists a policy, and records an audit entry", async () => {
    const org = await makeOrg("Acme", "acme");
    const p1 = await setRetentionPolicy(ctx(org.id), { category: "domain_events", retentionDays: 90 });
    expect(p1.retentionDays).toBe(90);
    const p2 = await setRetentionPolicy(ctx(org.id), { category: "domain_events", retentionDays: 30 });
    expect(p2.id).toBe(p1.id); // upsert, not duplicate
    expect(p2.retentionDays).toBe(30);

    const list = await listRetentionPolicies(ctx(org.id));
    expect(list).toHaveLength(1);

    const audit = await queryAudit(ctx(org.id), { action: "governance.retention.policy.set" });
    expect(audit.length).toBeGreaterThanOrEqual(1);
  });

  it("isolates policies between tenants", async () => {
    const a = await makeOrg("Alpha", "alpha");
    const b = await makeOrg("Bravo", "bravo");
    await setRetentionPolicy(ctx(a.id), { category: "domain_events", retentionDays: 30 });
    expect(await listRetentionPolicies(ctx(b.id))).toHaveLength(0);
    expect(await listRetentionPolicies(ctx(a.id))).toHaveLength(1);
  });

  it("exposes a retention catalogue of eligible categories", () => {
    const cat = retentionCatalogue();
    expect(cat.length).toBe(RETENTION_CATEGORIES.length);
    expect(cat.map((c) => c.category)).toContain("domain_events");
  });
});

describe("retention enforcement (actually deletes, scoped per tenant)", () => {
  it("dry run counts without deleting", async () => {
    const org = await makeOrg("Acme", "acme");
    await seedEvent(org.id, 100, "de_old_1");
    await seedEvent(org.id, 5, "de_new_1");
    await setRetentionPolicy(ctx(org.id), { category: "domain_events", retentionDays: 30 });

    const run = await enforceRetention(org.id, { dryRun: true });
    expect(run.totalRows).toBe(1);
    expect(await countEvents(org.id)).toBe(2); // nothing deleted
  });

  it("deletes only rows past the window and audits the run", async () => {
    const org = await makeOrg("Acme", "acme");
    await seedEvent(org.id, 100, "de_old_1");
    await seedEvent(org.id, 100, "de_old_2");
    await seedEvent(org.id, 5, "de_new_1");
    await setRetentionPolicy(ctx(org.id), { category: "domain_events", retentionDays: 30 });

    const run = await enforceRetention(org.id, { actor: principal() });
    expect(run.totalRows).toBe(2);
    expect(await countEvents(org.id)).toBe(1); // only the fresh one remains

    const audit = await queryAudit(ctx(org.id), { action: "governance.retention.enforced" });
    expect(audit.length).toBe(1);
  });

  it("confines deletion to the tenant whose policy ran", async () => {
    const a = await makeOrg("Alpha", "alpha");
    const b = await makeOrg("Bravo", "bravo");
    await seedEvent(a.id, 100, "a_old");
    await seedEvent(b.id, 100, "b_old");
    await setRetentionPolicy(ctx(a.id), { category: "domain_events", retentionDays: 30 });

    await enforceRetention(a.id);
    expect(await countEvents(a.id)).toBe(0);
    expect(await countEvents(b.id)).toBe(1); // untouched
  });

  it("a disabled policy is not enforced", async () => {
    const org = await makeOrg("Acme", "acme");
    await seedEvent(org.id, 100, "de_old_1");
    await setRetentionPolicy(ctx(org.id), { category: "domain_events", retentionDays: 30, enabled: false });
    const run = await enforceRetention(org.id);
    expect(run.totalRows).toBe(0);
    expect(await countEvents(org.id)).toBe(1);
  });
});

describe("verified tenant erasure", () => {
  it("plans an erasure with live per-table counts", async () => {
    const org = await makeOrg("Acme", "acme");
    await seedEvent(org.id, 1, "de_1");
    await seedRow(
      org.id,
      `INSERT INTO audit_log (id, org_id, actor_label, action) VALUES ($1,$2,'t','probe')`,
      ["au_1", org.id],
    );
    const plan = await planTenantErasure(org.id);
    expect(plan.orgLabel).toBe("Acme");
    expect(plan.totalRows).toBeGreaterThanOrEqual(2);
    const tables = plan.tables.map((t) => t.table);
    expect(tables).toContain("domain_events");
    expect(tables).toContain("audit_log");
  });

  it("erases everything (append-only included) and proves zero residual", async () => {
    const org = await makeOrg("Acme", "acme");
    await seedEvent(org.id, 1, "de_1");
    await seedEvent(org.id, 50, "de_2");
    await seedRow(
      org.id,
      `INSERT INTO audit_log (id, org_id, actor_label, action) VALUES ($1,$2,'t','probe')`,
      ["au_1", org.id],
    );

    const result = await eraseTenant(org.id, { requestedBy: principal(), reason: "offboarding" });
    expect(result.verified).toBe(true);
    expect(result.residual).toHaveLength(0);
    expect(result.rowsDeleted).toBeGreaterThanOrEqual(3);

    // The org itself and all its rows are gone.
    const orgGone = await withAdmin((db) =>
      db.query<{ n: number }>(`SELECT count(*)::int AS n FROM organizations WHERE id = $1`, [org.id]),
    );
    expect(orgGone[0]!.n).toBe(0);
    expect(await countEvents(org.id)).toBe(0);
  });

  it("writes a durable erasure-log entry that SURVIVES the erasure", async () => {
    const org = await makeOrg("Acme", "acme");
    await seedEvent(org.id, 1, "de_1");
    const result = await eraseTenant(org.id, { requestedBy: principal(), reason: "right-to-erasure" });

    const ledger = await listErasures({ orgId: org.id });
    expect(ledger).toHaveLength(1);
    expect(ledger[0]!.id).toBe(result.id);
    expect(ledger[0]!.verified).toBe(true);
    expect(ledger[0]!.reason).toBe("right-to-erasure");
    expect(ledger[0]!.orgLabel).toBe("Acme");
  });

  it("does not touch other tenants", async () => {
    const a = await makeOrg("Alpha", "alpha");
    const b = await makeOrg("Bravo", "bravo");
    await seedEvent(a.id, 1, "a_1");
    await seedEvent(b.id, 1, "b_1");
    await eraseTenant(a.id, { requestedBy: principal() });
    expect(await countEvents(a.id)).toBe(0);
    expect(await countEvents(b.id)).toBe(1);
    const bOrg = await withAdmin((db) =>
      db.query<{ n: number }>(`SELECT count(*)::int AS n FROM organizations WHERE id = $1`, [b.id]),
    );
    expect(bOrg[0]!.n).toBe(1);
  });

  it("rejects erasing a non-existent organization", async () => {
    await expect(
      eraseTenant("org_DOESNOTEXIST000000000000001" as never, { requestedBy: principal() }),
    ).rejects.toSatisfy((e: unknown) => isPlatformError(e));
  });

  it("ErasureIncompleteError is exported for callers to distinguish", () => {
    expect(typeof ErasureIncompleteError).toBe("function");
  });
});
