/**
 * API tests for transactional email delivery (OPS-4).
 *
 * Uses an injected CapturingEmailSender (no network) to prove the SEND PATH end
 * to end: the invitation route emails a real activation link, the recovery
 * request route emails a real recovery link, unknown accounts cause no email and
 * leak nothing, and the links delivered actually work (single-use) against the
 * live endpoints. Live-provider deliverability (Resend) is a deployment concern
 * verified separately once the sending domain is configured.
 */
import { describe, it, expect, beforeEach, afterAll, beforeAll } from "vitest";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import { tenant, type OrgId } from "@offensor/platform-core";
import { withAdmin, closeAllPools, createOrganization, loadDotenv } from "@offensor/data";
import { registerUser, addMembership } from "@offensor/iam";
import { CapturingEmailSender } from "@offensor/notify";
import { buildApp, resetLoginLimiter } from "../src/app.js";

loadDotenv();
if (!process.env.OFFENSOR_KMS_MASTER_KEY) {
  process.env.OFFENSOR_KMS_MASTER_KEY = Buffer.alloc(32, 7).toString("base64");
  process.env.OFFENSOR_KMS_MASTER_KEY_ID = "mk-test";
}
// Deterministic public console base so the emailed links are predictable.
process.env.OFFENSOR_PUBLIC_CONSOLE_URL = "https://app.offensor.test";

let server: Server;
let base: string;
const email = new CapturingEmailSender();

beforeAll(async () => {
  const app = buildApp({ email });
  server = app.server;
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(async () => {
  await new Promise<void>((resolve, reject) => server.close((e) => (e ? reject(e) : resolve())));
  await closeAllPools();
});

async function resetDb(): Promise<void> {
  resetLoginLimiter();
  email.clear();
  await withAdmin((db) =>
    db.query(
      `TRUNCATE users, user_credentials, org_memberships, sessions, organizations,
               user_mfa, user_invitations, user_recovery, audit_log,
               platform_admins, platform_sessions, platform_admin_events,
               platform_bootstrap, platform_recovery RESTART IDENTITY CASCADE`,
    ),
  );
}
beforeEach(resetDb);

async function api(method: string, path: string, opts: { token?: string; body?: unknown } = {}) {
  const headers: Record<string, string> = {};
  if (opts.token) headers.authorization = `Bearer ${opts.token}`;
  if (opts.body !== undefined) headers["content-type"] = "application/json";
  const res = await fetch(`${base}${path}`, {
    method,
    headers,
    body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
  });
  const json = res.status === 204 ? null : await res.json().catch(() => null);
  return { status: res.status, json: json as any };
}

async function orgWithOwner(slug: string, ownerEmail = `owner@${slug}.test`) {
  const org = await createOrganization({ name: `Org ${slug}`, slug });
  const owner = await registerUser({ email: ownerEmail, displayName: "Owner", password: "owner-strong-pass" });
  await addMembership(tenant(org.id as OrgId), owner.id, "owner");
  const login = await api("POST", "/auth/login", { body: { email: ownerEmail, password: "owner-strong-pass" } });
  expect(login.status).toBe(200);
  return { orgId: org.id as OrgId, ownerEmail, ownerToken: login.json.token as string };
}

describe("invitation email delivery", () => {
  it("emails the invitee a real activation link and reports emailed:true", async () => {
    const { ownerToken } = await orgWithOwner("acme");
    const res = await api("POST", "/admin/invitations", {
      token: ownerToken,
      body: { email: "newbie@acme.test", displayName: "New Bie", role: "admin" },
    });
    expect(res.status).toBe(201);
    expect(res.json.emailed).toBe(true);
    expect(email.sent).toHaveLength(1);
    const msg = email.last()!;
    expect(msg.to).toBe("newbie@acme.test");
    expect(msg.subject).toContain("Org acme");
    // The emailed link must carry the real token the API returned.
    expect(msg.text).toContain(`https://app.offensor.test/#/accept?token=${res.json.token}`);
    expect(msg.html).toContain("/#/accept?token=");
  });

  it("the emailed activation link actually activates the account (single-use)", async () => {
    const { ownerToken } = await orgWithOwner("beta");
    const inv = await api("POST", "/admin/invitations", {
      token: ownerToken,
      body: { email: "joiner@beta.test", displayName: "Joiner", role: "analyst" },
    });
    const token = inv.json.token as string;
    // Extract the token from the EMAIL (not the API response) to prove the link works.
    const link = email.last()!.text.match(/token=([A-Za-z0-9_-]+)/)![1];
    expect(link).toBe(token);
    const accept = await api("POST", "/auth/invitations/accept", {
      body: { token: link, password: "joiner-strong-pass", displayName: "Joiner" },
    });
    expect(accept.status).toBe(201);
    // Single-use: a second accept with the same emailed token fails.
    const reuse = await api("POST", "/auth/invitations/accept", {
      body: { token: link, password: "another-strong-pass" },
    });
    expect(reuse.status).toBeGreaterThanOrEqual(400);
  });
});

describe("recovery email delivery", () => {
  it("emails a real recovery link for a known account and returns a uniform 200", async () => {
    const { ownerEmail } = await orgWithOwner("gamma");
    email.clear();
    const res = await api("POST", "/auth/recover/request", { body: { email: ownerEmail } });
    expect(res.status).toBe(200);
    expect(res.json.status).toBe("ok");
    expect(email.sent).toHaveLength(1);
    const msg = email.last()!;
    expect(msg.to).toBe(ownerEmail);
    expect(msg.text).toContain("https://app.offensor.test/#/recover?token=");
  });

  it("the emailed recovery link actually resets the password (single-use)", async () => {
    const { ownerEmail } = await orgWithOwner("delta");
    email.clear();
    await api("POST", "/auth/recover/request", { body: { email: ownerEmail } });
    const token = email.last()!.text.match(/recover\?token=([A-Za-z0-9_-]+)/)![1];
    const reset = await api("POST", "/auth/recover/consume", { body: { token, newPassword: "brand-new-strong-pass" } });
    expect(reset.status).toBe(200);
    // New password works.
    const login = await api("POST", "/auth/login", { body: { email: ownerEmail, password: "brand-new-strong-pass" } });
    expect(login.status).toBe(200);
    // Token is single-use.
    const reuse = await api("POST", "/auth/recover/consume", { body: { token, newPassword: "yet-another-strong" } });
    expect(reuse.status).toBeGreaterThanOrEqual(400);
  });

  it("does not email or enumerate for an unknown account (uniform 200, no send)", async () => {
    email.clear();
    const res = await api("POST", "/auth/recover/request", { body: { email: "nobody@nowhere.test" } });
    expect(res.status).toBe(200);
    expect(res.json.status).toBe("ok");
    expect(email.sent).toHaveLength(0);
  });
});
