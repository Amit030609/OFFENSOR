import { describe, it, expect, beforeEach, afterAll } from "vitest";
import { tenant } from "@offensor/platform-core";
import { withAdmin, closeAllPools, createOrganization } from "@offensor/data";
import {
  createAsset,
  listAssets,
  getAsset,
  updateAsset,
  archiveAsset,
} from "../src/index.js";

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

describe("asset inventory", () => {
  it("creates and reads assets within a tenant", async () => {
    const a = await createAsset(tenant(orgA.id), {
      kind: "web_app",
      name: "Marketing site",
      identifier: "https://acme.example",
      classification: "public",
    });
    expect(a.orgId).toBe(orgA.id);
    expect(a.kind).toBe("web_app");
    const fetched = await getAsset(tenant(orgA.id), a.id);
    expect(fetched?.name).toBe("Marketing site");
  });

  it("isolates assets by tenant", async () => {
    await createAsset(tenant(orgA.id), { kind: "host", name: "a-host", identifier: "10.0.0.1" });
    const bHost = await createAsset(tenant(orgB.id), {
      kind: "host",
      name: "b-host",
      identifier: "10.0.0.1",
    });

    expect((await listAssets(tenant(orgA.id))).map((x) => x.name)).toEqual(["a-host"]);
    expect((await listAssets(tenant(orgB.id))).map((x) => x.name)).toEqual(["b-host"]);
    // A cannot read B's asset by id
    expect(await getAsset(tenant(orgA.id), bHost.id)).toBeNull();
  });

  it("filters by kind and status", async () => {
    await createAsset(tenant(orgA.id), { kind: "host", name: "h1", identifier: "h1" });
    await createAsset(tenant(orgA.id), { kind: "api", name: "api1", identifier: "api1" });
    const toArchive = await createAsset(tenant(orgA.id), { kind: "host", name: "h2", identifier: "h2" });
    await archiveAsset(tenant(orgA.id), toArchive.id);

    expect((await listAssets(tenant(orgA.id), { kind: "host" })).length).toBe(2);
    expect((await listAssets(tenant(orgA.id), { kind: "api" })).length).toBe(1);
    expect((await listAssets(tenant(orgA.id), { status: "active" })).map((a) => a.name).sort()).toEqual([
      "api1",
      "h1",
    ]);
    expect((await listAssets(tenant(orgA.id), { status: "archived" })).map((a) => a.name)).toEqual(["h2"]);
  });

  it("stores and updates classification and metadata", async () => {
    const a = await createAsset(tenant(orgA.id), {
      kind: "cloud_account",
      name: "prod-aws",
      identifier: "arn:aws:iam::111122223333:root",
      classification: "confidential",
      metadata: { region: "ap-southeast-1" },
    });
    expect(a.classification).toBe("confidential");
    expect(a.metadata.region).toBe("ap-southeast-1");

    const updated = await updateAsset(tenant(orgA.id), a.id, {
      classification: "restricted",
      metadata: { region: "ap-southeast-1", owner: "platform" },
    });
    expect(updated.classification).toBe("restricted");
    expect(updated.metadata.owner).toBe("platform");
  });

  it("the same identifier can exist in different tenants (no cross-tenant unique clash)", async () => {
    await createAsset(tenant(orgA.id), { kind: "host", name: "dup", identifier: "same-id" });
    // B reusing the same identifier must succeed — uniqueness is per-org.
    await expect(
      createAsset(tenant(orgB.id), { kind: "host", name: "dup", identifier: "same-id" }),
    ).resolves.toBeTruthy();
  });

  it("updating a non-existent asset throws not found", async () => {
    await expect(
      updateAsset(tenant(orgA.id), "ast_00000000000000000000000000" as never, { name: "x" }),
    ).rejects.toThrow(/not found/);
  });
});
