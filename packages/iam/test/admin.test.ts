/**
 * Organisation & user administration (M8.5). Proves the admin operations are
 * tenant-isolated by RLS, that the last-owner guard holds, and that invitation
 * is find-or-create. Runs against a real Postgres database.
 */
import { describe, it, expect, beforeEach, afterAll } from "vitest";
import { tenant, isPlatformError } from "@offensor/platform-core";
import { withAdmin, closeAllPools, createOrganization } from "@offensor/data";
import {
  registerUser,
  addMembership,
  listMembers,
  updateMemberRole,
  removeMember,
  inviteMember,
  roleForUserInOrg,
  findUserByEmail,
} from "../src/users.js";

async function rejection(p: Promise<unknown>): Promise<unknown> {
  try { await p; } catch (e) { return e; }
  throw new Error("expected promise to reject, but it resolved");
}

async function resetDb(): Promise<void> {
  await withAdmin((db) => db.query("TRUNCATE users, organizations RESTART IDENTITY CASCADE"));
}

let orgA: Awaited<ReturnType<typeof createOrganization>>;
let orgB: Awaited<ReturnType<typeof createOrganization>>;

beforeEach(async () => {
  await resetDb();
  orgA = await createOrganization({ name: "Acme", slug: "acme" });
  orgB = await createOrganization({ name: "Globex", slug: "globex" });
});
afterAll(async () => { await closeAllPools(); });

describe("member listing + role changes", () => {
  it("lists only the current org's members (RLS isolation)", async () => {
    const a = await registerUser({ email: "a@acme.com", displayName: "A", password: "pw-aaaaaaaa" });
    const b = await registerUser({ email: "b@globex.com", displayName: "B", password: "pw-bbbbbbbb" });
    await addMembership(tenant(orgA.id), a.id, "admin");
    await addMembership(tenant(orgB.id), b.id, "admin");

    const membersA = await listMembers(tenant(orgA.id));
    expect(membersA.map((m) => m.email)).toEqual(["a@acme.com"]);
    const membersB = await listMembers(tenant(orgB.id));
    expect(membersB.map((m) => m.email)).toEqual(["b@globex.com"]);
  });

  it("updates a member's role within the org", async () => {
    const owner = await registerUser({ email: "o@acme.com", displayName: "O", password: "pw-oooooooo" });
    const u = await registerUser({ email: "u@acme.com", displayName: "U", password: "pw-uuuuuuuu" });
    await addMembership(tenant(orgA.id), owner.id, "owner");
    await addMembership(tenant(orgA.id), u.id, "viewer");

    const updated = await updateMemberRole(tenant(orgA.id), u.id, "operator");
    expect(updated.role).toBe("operator");
    expect(await roleForUserInOrg(u.id, orgA.id)).toBe("operator");
  });

  it("cannot change the role of a user who is not a member of this org", async () => {
    const stranger = await registerUser({ email: "s@globex.com", displayName: "S", password: "pw-ssssssss" });
    await addMembership(tenant(orgB.id), stranger.id, "admin");
    const err = await rejection(updateMemberRole(tenant(orgA.id), stranger.id, "viewer"));
    expect(isPlatformError(err)).toBe(true);
    expect((err as { status: number }).status).toBe(404);
  });
});

describe("last-owner guard", () => {
  it("refuses to demote the only owner", async () => {
    const owner = await registerUser({ email: "o@acme.com", displayName: "O", password: "pw-oooooooo" });
    await addMembership(tenant(orgA.id), owner.id, "owner");
    const err = await rejection(updateMemberRole(tenant(orgA.id), owner.id, "admin"));
    expect((err as { message: string }).message).toMatch(/last remaining owner/);
    expect(await roleForUserInOrg(owner.id, orgA.id)).toBe("owner"); // unchanged
  });

  it("refuses to remove the only owner but allows it once a second owner exists", async () => {
    const o1 = await registerUser({ email: "o1@acme.com", displayName: "O1", password: "pw-o1o1o1o1" });
    const o2 = await registerUser({ email: "o2@acme.com", displayName: "O2", password: "pw-o2o2o2o2" });
    await addMembership(tenant(orgA.id), o1.id, "owner");
    const err = await rejection(removeMember(tenant(orgA.id), o1.id));
    expect((err as { message: string }).message).toMatch(/last remaining owner/);

    await addMembership(tenant(orgA.id), o2.id, "owner");
    await removeMember(tenant(orgA.id), o1.id); // now permitted
    expect(await roleForUserInOrg(o1.id, orgA.id)).toBeNull();
    expect(await roleForUserInOrg(o2.id, orgA.id)).toBe("owner");
  });
});

describe("invitation (find-or-create)", () => {
  it("creates a brand-new user and attaches a membership", async () => {
    const m = await inviteMember(tenant(orgA.id), {
      email: "New.Person@acme.com",
      displayName: "New Person",
      role: "analyst",
      initialPassword: "temp-pass-123456",
    });
    expect(m.email).toBe("new.person@acme.com"); // normalised
    expect(m.role).toBe("analyst");
    expect((await listMembers(tenant(orgA.id))).map((x) => x.email)).toContain("new.person@acme.com");
  });

  it("reuses an existing global user identity across orgs", async () => {
    const existing = await registerUser({ email: "shared@x.com", displayName: "Shared", password: "pw-shared-1" });
    await addMembership(tenant(orgB.id), existing.id, "viewer");
    const m = await inviteMember(tenant(orgA.id), {
      email: "shared@x.com",
      displayName: "Shared",
      role: "operator",
      initialPassword: "unused-because-exists",
    });
    expect(m.id).toBe(existing.id); // same identity, not a duplicate
    expect(await findUserByEmail("shared@x.com")).not.toBeNull();
  });

  it("refuses to invite someone who is already a member of this org", async () => {
    await inviteMember(tenant(orgA.id), { email: "dupe@acme.com", displayName: "Dupe", role: "viewer", initialPassword: "temp-pass-123456" });
    const err = await rejection(inviteMember(tenant(orgA.id), { email: "dupe@acme.com", displayName: "Dupe", role: "viewer", initialPassword: "temp-pass-123456" }));
    expect((err as { status: number }).status).toBe(409);
  });

  it("rejects an invalid email and an unknown role", async () => {
    const e1 = await rejection(inviteMember(tenant(orgA.id), { email: "not-an-email", displayName: "X", role: "viewer", initialPassword: "temp-pass-123456" }));
    expect((e1 as { status: number }).status).toBe(400); // ValidationError
    const e2 = await rejection(inviteMember(tenant(orgA.id), { email: "ok@acme.com", displayName: "X", role: "superuser" as never, initialPassword: "temp-pass-123456" }));
    expect((e2 as { status: number }).status).toBe(400); // ValidationError
  });
});
