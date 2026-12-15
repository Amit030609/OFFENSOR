/**
 * Integration tests against a real Postgres database: registration, login,
 * sessions, and — critically — that membership management is tenant-isolated by
 * the same RLS that guards all tenant data.
 */

import { describe, it, expect, beforeEach, afterAll } from "vitest";
import { tenant, type OrgId, type UserId } from "@offensor/platform-core";
import {
  withAdmin,
  closeAllPools,
  createOrganization,
} from "@offensor/data";
import { InvalidCredentialsError } from "@offensor/platform-core";
import { registerUser, addMembership, listMembers, membershipsForUser } from "../src/users.js";

/** Capture a rejection so we can assert on the error's typed fields. */
async function rejection(p: Promise<unknown>): Promise<unknown> {
  try {
    await p;
  } catch (e) {
    return e;
  }
  throw new Error("expected promise to reject, but it resolved");
}
import { AuthService } from "../src/auth.js";
import { SessionService } from "../src/sessions.js";
import { TokenService, generateTokenKeys } from "../src/tokens.js";

async function resetDb(): Promise<void> {
  await withAdmin((db) =>
    db.query("TRUNCATE users, organizations RESTART IDENTITY CASCADE"),
  );
}

const tokens = new TokenService(generateTokenKeys());
const sessions = new SessionService(tokens);
const auth = new AuthService(sessions);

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

describe("user registration + login", () => {
  it("registers a user and logs them in to their single org", async () => {
    const u = await registerUser({
      email: "Alice@Acme.com",
      displayName: "Alice",
      password: "a-strong-password",
    });
    expect(u.email).toBe("alice@acme.com"); // normalised
    await addMembership(tenant(orgA.id), u.id, "admin");

    const result = await auth.login({ email: "alice@acme.com", password: "a-strong-password" });
    expect(result.kind).toBe("authenticated");
    if (result.kind === "authenticated") {
      expect(result.orgId).toBe(orgA.id);
      expect(result.role).toBe("admin");
      const resolved = await sessions.resolve(result.token);
      expect(resolved?.userId).toBe(u.id);
      expect(resolved?.orgId).toBe(orgA.id);
    }
  });

  it("rejects a wrong password and an unknown user with the SAME uniform error", async () => {
    const u = await registerUser({ email: "bob@acme.com", displayName: "Bob", password: "bobs-strong-pass" });
    await addMembership(tenant(orgA.id), u.id, "viewer");

    const wrongPw = await rejection(auth.login({ email: "bob@acme.com", password: "nope-nope-nope" }));
    const unknown = await rejection(auth.login({ email: "ghost@nowhere.com", password: "whatever-pass" }));

    // Both are the same typed error and expose the same client-safe message —
    // the endpoint cannot be used to tell "wrong password" from "no such user".
    expect(wrongPw).toBeInstanceOf(InvalidCredentialsError);
    expect(unknown).toBeInstanceOf(InvalidCredentialsError);
    expect((wrongPw as InvalidCredentialsError).safeMessage).toBe("invalid email or password");
    expect((unknown as InvalidCredentialsError).safeMessage).toBe(
      (wrongPw as InvalidCredentialsError).safeMessage,
    );
  });

  it("requires org selection when the user belongs to multiple orgs", async () => {
    const u = await registerUser({ email: "carol@x.com", displayName: "Carol", password: "carols-strong-pass" });
    await addMembership(tenant(orgA.id), u.id, "analyst");
    await addMembership(tenant(orgB.id), u.id, "viewer");

    const result = await auth.login({ email: "carol@x.com", password: "carols-strong-pass" });
    expect(result.kind).toBe("org_selection_required");
    if (result.kind === "org_selection_required") {
      expect(result.options).toHaveLength(2);
      const picked = await auth.login({
        email: "carol@x.com",
        password: "carols-strong-pass",
        orgId: orgB.id,
      });
      expect(picked.kind).toBe("authenticated");
      if (picked.kind === "authenticated") expect(picked.role).toBe("viewer");
    }
  });

  it("refuses to duplicate an email", async () => {
    await registerUser({ email: "dup@x.com", displayName: "D", password: "dups-strong-pass" });
    await expect(
      registerUser({ email: "dup@x.com", displayName: "D2", password: "dups-strong-pass2" }),
    ).rejects.toThrow(/already exists/);
  });
});

describe("sessions", () => {
  it("resolves a valid token and rejects a revoked one", async () => {
    const u = await registerUser({ email: "eve@x.com", displayName: "Eve", password: "eves-strong-pass" });
    await addMembership(tenant(orgA.id), u.id, "operator");
    const { session, token } = await sessions.create(u.id, orgA.id);
    expect(await sessions.resolve(token)).not.toBeNull();
    await sessions.revoke(session.id);
    expect(await sessions.resolve(token)).toBeNull();
  });

  it("rejects a forged/garbage token", async () => {
    expect(await sessions.resolve("garbage.token")).toBeNull();
  });
});

describe("membership tenant isolation (RLS)", () => {
  it("listMembers returns only the current org's members", async () => {
    const a1 = await registerUser({ email: "a1@x.com", displayName: "A1", password: "a1-strong-pass" });
    const b1 = await registerUser({ email: "b1@x.com", displayName: "B1", password: "b1-strong-pass" });
    await addMembership(tenant(orgA.id), a1.id, "admin");
    await addMembership(tenant(orgB.id), b1.id, "admin");

    const membersA = await listMembers(tenant(orgA.id));
    const membersB = await listMembers(tenant(orgB.id));
    expect(membersA.map((m) => m.email)).toEqual(["a1@x.com"]);
    expect(membersB.map((m) => m.email)).toEqual(["b1@x.com"]);
  });

  it("cannot forge a membership into another org (RLS WITH CHECK)", async () => {
    const u = await registerUser({ email: "mallory@x.com", displayName: "M", password: "mallory-strong-pass" });
    // Scoped to A, attempt to grant membership in B by passing B's org in a raw insert.
    await expect(
      withAdminRawForgeInOrgA(u.id as UserId, orgB.id),
    ).rejects.toThrow(/row-level security/i);
    expect(await listMembers(tenant(orgB.id))).toHaveLength(0);
  });

  it("a user's cross-org memberships are visible only via the control plane", async () => {
    const u = await registerUser({ email: "multi@x.com", displayName: "Multi", password: "multi-strong-pass" });
    await addMembership(tenant(orgA.id), u.id, "analyst");
    await addMembership(tenant(orgB.id), u.id, "viewer");
    const all = await membershipsForUser(u.id);
    expect(all.map((m) => m.orgId).sort()).toEqual([orgA.id, orgB.id].sort());
    // but a tenant-scoped member list never leaks the other org
    expect(await listMembers(tenant(orgA.id))).toHaveLength(1);
  });
});

// Helper: deliberately bypass addMembership to attempt a forged org_id under A's tenant context.
import { withTenant } from "@offensor/data";
import { MembershipId } from "@offensor/platform-core";
async function withAdminRawForgeInOrgA(userId: UserId, otherOrg: OrgId): Promise<void> {
  await withTenant(tenant(orgA.id), (db) =>
    db.query(
      `INSERT INTO org_memberships (id, org_id, user_id, role) VALUES ($1, $2, $3, $4)`,
      [MembershipId.generate(), otherOrg, userId, "owner"],
    ),
  );
}
