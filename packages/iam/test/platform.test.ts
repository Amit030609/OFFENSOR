/**
 * Integration tests for the Platform Super Admin control plane (OPS-1), against
 * a real Postgres database. Covers the single-use founder bootstrap and its
 * guards, platform authentication, session resolution + revocation, the
 * separation between platform and tenant tokens, and the overview aggregates.
 */

import { describe, it, expect, beforeEach, afterAll } from "vitest";
import { tenant } from "@offensor/platform-core";
import { withAdmin, closeAllPools, createOrganization } from "@offensor/data";
import { registerUser, addMembership } from "../src/users.js";
import { SessionService } from "../src/sessions.js";
import { TokenService, generateTokenKeys } from "../src/tokens.js";
import {
  initBootstrap,
  consumeBootstrap,
  PlatformAuthService,
  platformOverview,
  listPlatformEvents,
  InvalidPlatformCredentialsError,
  BootstrapError,
} from "../src/platform.js";
import { WeakPasswordError } from "../src/password.js";

async function resetDb(): Promise<void> {
  await withAdmin((db) =>
    db.query(
      `TRUNCATE users, organizations, platform_admins, platform_sessions,
               platform_admin_events, platform_bootstrap RESTART IDENTITY CASCADE`,
    ),
  );
}

async function rejection(p: Promise<unknown>): Promise<unknown> {
  try {
    await p;
  } catch (e) {
    return e;
  }
  throw new Error("expected promise to reject, but it resolved");
}

// Platform auth and tenant sessions share the same signing key here, so the
// token-separation test is meaningful: a structurally valid tenant token must
// still be rejected by the platform resolver.
const keys = generateTokenKeys();
const tokens = new TokenService(keys);
const platformAuth = new PlatformAuthService(tokens);
const sessions = new SessionService(tokens);

const FOUNDER = {
  email: "founder@offensor.com",
  password: "a-very-strong-founder-pass",
  displayName: "Founder",
};

beforeEach(async () => {
  await resetDb();
});

afterAll(async () => {
  await closeAllPools();
});

describe("founder bootstrap", () => {
  it("creates the founder admin with the correct single-use token", async () => {
    const { token } = await initBootstrap();
    expect(token).toMatch(/^[A-Za-z0-9_-]{20,}$/); // base64url, no padding

    const admin = await consumeBootstrap({ token, ...FOUNDER });
    expect(admin.email).toBe(FOUNDER.email);
    expect(admin.isFounder).toBe(true);
    expect(admin.status).toBe("active");

    // The bootstrap row is now consumed.
    const boot = await withAdmin((db) =>
      db.one<{ consumed_at: Date | null }>(
        `SELECT consumed_at FROM platform_bootstrap WHERE id = 'singleton'`,
      ),
    );
    expect(boot.consumed_at).not.toBeNull();
  });

  it("rejects a wrong token, creates no admin, and records a deny event", async () => {
    await initBootstrap();
    const err = (await rejection(
      consumeBootstrap({ token: "not-the-real-token", ...FOUNDER }),
    )) as BootstrapError;
    expect(err).toBeInstanceOf(BootstrapError);
    expect(err.status).toBe(401);

    const count = await withAdmin((db) =>
      db.one<{ n: number }>(`SELECT count(*)::int AS n FROM platform_admins`),
    );
    expect(count.n).toBe(0);

    const events = await listPlatformEvents();
    expect(events.some((e) => e.action === "platform:bootstrap" && e.outcome === "deny")).toBe(true);
  });

  it("enforces a strong founder password", async () => {
    const { token } = await initBootstrap();
    const err = await rejection(consumeBootstrap({ token, ...FOUNDER, password: "short" }));
    expect(err).toBeInstanceOf(WeakPasswordError);
  });

  it("cannot be reused once a founder exists — the bootstrap is closed", async () => {
    const { token } = await initBootstrap();
    await consumeBootstrap({ token, ...FOUNDER });

    // Re-initialisation is refused.
    const initErr = (await rejection(initBootstrap())) as BootstrapError;
    expect(initErr).toBeInstanceOf(BootstrapError);
    expect(initErr.status).toBe(409);

    // A second consume with the same token is refused.
    const consumeErr = (await rejection(
      consumeBootstrap({ token, email: "other@offensor.com", password: "another-strong-pass", displayName: "Other" }),
    )) as BootstrapError;
    expect(consumeErr).toBeInstanceOf(BootstrapError);
    expect(consumeErr.status).toBe(409);
  });

  it("refuses consume when bootstrap was never initialised", async () => {
    const err = (await rejection(consumeBootstrap({ token: "x", ...FOUNDER }))) as BootstrapError;
    expect(err).toBeInstanceOf(BootstrapError);
    expect(err.status).toBe(409);
  });
});

describe("platform authentication", () => {
  async function seedFounder(): Promise<void> {
    const { token } = await initBootstrap();
    await consumeBootstrap({ token, ...FOUNDER });
  }

  it("logs in with correct credentials and issues a resolvable session", async () => {
    await seedFounder();
    const { token, admin } = await platformAuth.login(FOUNDER.email, FOUNDER.password);
    expect(admin.email).toBe(FOUNDER.email);

    const resolved = await platformAuth.resolve(token);
    expect(resolved).not.toBeNull();
    expect(resolved!.adminId).toBe(admin.id);
  });

  it("rejects a wrong password", async () => {
    await seedFounder();
    const err = await rejection(platformAuth.login(FOUNDER.email, "wrong-password"));
    expect(err).toBeInstanceOf(InvalidPlatformCredentialsError);
  });

  it("rejects an unknown email", async () => {
    await seedFounder();
    const err = await rejection(platformAuth.login("nobody@offensor.com", "whatever-strong"));
    expect(err).toBeInstanceOf(InvalidPlatformCredentialsError);
  });

  it("refuses a suspended platform admin", async () => {
    await seedFounder();
    await withAdmin((db) =>
      db.query(`UPDATE platform_admins SET status = 'suspended'`),
    );
    const err = await rejection(platformAuth.login(FOUNDER.email, FOUNDER.password));
    expect(err).toBeInstanceOf(InvalidPlatformCredentialsError);
  });

  it("revokes a session on logout", async () => {
    await seedFounder();
    const { token } = await platformAuth.login(FOUNDER.email, FOUNDER.password);
    const resolved = await platformAuth.resolve(token);
    await platformAuth.logout(resolved!.sessionId);
    expect(await platformAuth.resolve(token)).toBeNull();
  });

  it("rejects a tampered or garbage token", async () => {
    await seedFounder();
    const { token } = await platformAuth.login(FOUNDER.email, FOUNDER.password);
    expect(await platformAuth.resolve(token + "x")).toBeNull();
    expect(await platformAuth.resolve("garbage")).toBeNull();
  });
});

describe("platform / tenant separation", () => {
  it("does NOT accept a tenant session token as a platform session", async () => {
    // A real, signature-valid tenant token (oid = a real org, not 'platform').
    const org = await createOrganization({ name: "Acme", slug: "acme" });
    const user = await registerUser({
      email: "user@acme.com",
      displayName: "User",
      password: "a-strong-password",
    });
    await addMembership(tenant(org.id), user.id, "viewer");
    const { token: tenantToken } = await sessions.create(user.id, org.id);

    // The platform resolver must reject it (oid !== 'platform').
    expect(await platformAuth.resolve(tenantToken)).toBeNull();
  });
});

describe("platform overview", () => {
  it("reports real cross-tenant counts (metadata only, no customer data)", async () => {
    const { token } = await initBootstrap();
    await consumeBootstrap({ token, ...FOUNDER });

    const orgA = await createOrganization({ name: "Acme", slug: "acme" });
    const orgB = await createOrganization({ name: "Globex", slug: "globex" });
    await withAdmin((db) => db.query(`UPDATE organizations SET status='suspended' WHERE id=$1`, [orgB.id]));
    const u1 = await registerUser({ email: "a@acme.com", displayName: "A", password: "a-strong-password" });
    await addMembership(tenant(orgA.id), u1.id, "owner");

    const ov = await platformOverview();
    expect(ov.organizations.total).toBe(2);
    expect(ov.organizations.active).toBe(1);
    expect(ov.organizations.suspended).toBe(1);
    // Founder user + the tenant user = 2 users.
    expect(ov.users.total).toBe(2);
    expect(ov.platformAdmins.active).toBe(1);
    expect(ov.memberships).toBe(1);
    expect(ov.database.reachable).toBe(true);
  });
});
