import { describe, it, expect, beforeEach, afterAll } from "vitest";
import { tenant } from "@offensor/platform-core";
import { withAdmin, withTenant, getPool, closeAllPools, createOrganization } from "@offensor/data";
import { appendAudit, queryAudit } from "../src/audit-log.js";
import { EventBus, recordEvent, drainOutbox, type DomainEvent } from "../src/events.js";

async function resetDb(): Promise<void> {
  await withAdmin((db) => db.query("TRUNCATE organizations RESTART IDENTITY CASCADE"));
}

let orgA: Awaited<ReturnType<typeof createOrganization>>;
let orgB: Awaited<ReturnType<typeof createOrganization>>;

beforeEach(async () => {
  await resetDb();
  orgA = await createOrganization({ name: "Acme", slug: "acme" });
  orgB = await createOrganization({ name: "Globex", slug: "globex" });
});

afterAll(async () => {
  await closeAllPools();
});

describe("audit log", () => {
  it("appends and queries entries within a tenant", async () => {
    await appendAudit(tenant(orgA.id), {
      actor: { id: "usr_1", label: "alice@acme.com" },
      action: "asset:create",
      resourceType: "asset",
      resourceId: "ast_1",
      outcome: "success",
    });
    const entries = await queryAudit(tenant(orgA.id));
    expect(entries).toHaveLength(1);
    expect(entries[0]!.action).toBe("asset:create");
    expect(entries[0]!.actorLabel).toBe("alice@acme.com");
  });

  it("isolates audit entries by tenant", async () => {
    await appendAudit(tenant(orgA.id), { actor: { label: "a" }, action: "x" });
    await appendAudit(tenant(orgB.id), { actor: { label: "b" }, action: "y" });
    expect((await queryAudit(tenant(orgA.id))).map((e) => e.action)).toEqual(["x"]);
    expect((await queryAudit(tenant(orgB.id))).map((e) => e.action)).toEqual(["y"]);
  });

  it("the app role has no UPDATE/DELETE privilege on the audit log", async () => {
    const e = await appendAudit(tenant(orgA.id), { actor: { label: "a" }, action: "x" });
    // First line of defence: the RLS-constrained app role simply lacks the grant.
    await expect(
      withTenant(tenant(orgA.id), (db) =>
        db.query(`UPDATE audit_log SET action = 'tampered' WHERE id = $1`, [e.id]),
      ),
    ).rejects.toThrow(/permission denied/i);
    await expect(
      withTenant(tenant(orgA.id), (db) => db.query(`DELETE FROM audit_log WHERE id = $1`, [e.id])),
    ).rejects.toThrow(/permission denied/i);
  });

  it("is append-only even for the privileged owner role (trigger enforced)", async () => {
    const e = await appendAudit(tenant(orgA.id), { actor: { label: "a" }, action: "x" });
    // Second line of defence: the immutability trigger fires for the table owner
    // too. The owner is itself subject to FORCE RLS, so we must make the row
    // visible (set the tenant GUC) for the UPDATE/DELETE to match it and trip
    // the trigger — proving the trigger, not RLS, is what blocks mutation.
    const client = await getPool("owner").connect();
    try {
      await client.query("BEGIN");
      await client.query("SELECT set_config('app.current_org', $1, true)", [orgA.id]);
      await expect(
        client.query(`UPDATE audit_log SET action = 'tampered' WHERE id = $1`, [e.id]),
      ).rejects.toThrow(/append-only/i);
      await client.query("ROLLBACK");

      await client.query("BEGIN");
      await client.query("SELECT set_config('app.current_org', $1, true)", [orgA.id]);
      await expect(
        client.query(`DELETE FROM audit_log WHERE id = $1`, [e.id]),
      ).rejects.toThrow(/append-only/i);
      await client.query("ROLLBACK");
    } finally {
      client.release();
    }
    // The entry is still intact and unchanged.
    const [row] = await queryAudit(tenant(orgA.id), { action: "x" });
    expect(row?.id).toBe(e.id);
  });

  it("filters by resource and action", async () => {
    await appendAudit(tenant(orgA.id), { actor: { label: "a" }, action: "asset:create", resourceType: "asset", resourceId: "ast_1" });
    await appendAudit(tenant(orgA.id), { actor: { label: "a" }, action: "asset:update", resourceType: "asset", resourceId: "ast_1" });
    await appendAudit(tenant(orgA.id), { actor: { label: "a" }, action: "login", resourceType: "session" });
    expect((await queryAudit(tenant(orgA.id), { resourceType: "asset" })).length).toBe(2);
    expect((await queryAudit(tenant(orgA.id), { action: "login" })).length).toBe(1);
  });
});

describe("domain-event outbox", () => {
  it("records an event and drains it to the bus, marking it delivered", async () => {
    await recordEvent(tenant(orgA.id), { type: "assessment.started", payload: { id: "as_1" } });

    const bus = new EventBus();
    const seen: DomainEvent[] = [];
    bus.subscribe("assessment.started", (e) => {
      seen.push(e);
    });

    const dispatched = await drainOutbox(tenant(orgA.id), bus);
    expect(dispatched).toBe(1);
    expect(seen).toHaveLength(1);
    expect(seen[0]!.payload.id).toBe("as_1");

    // Draining again delivers nothing (already marked delivered).
    expect(await drainOutbox(tenant(orgA.id), bus)).toBe(0);
    expect(seen).toHaveLength(1);
  });

  it("isolates the outbox by tenant", async () => {
    await recordEvent(tenant(orgA.id), { type: "x" });
    await recordEvent(tenant(orgB.id), { type: "y" });
    const bus = new EventBus();
    const types: string[] = [];
    bus.subscribe("x", (e) => void types.push(e.type));
    bus.subscribe("y", (e) => void types.push(e.type));
    await drainOutbox(tenant(orgA.id), bus);
    expect(types).toEqual(["x"]); // B's event not visible to A's drain
  });
});
