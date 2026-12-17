/**
 * End-to-end API tests for the Offensor Command Centre (M9.3).
 *
 * Covers the unified read surface (overview with role-aware executive/technical
 * view, consolidated findings, risk prioritisation, cross-product search),
 * persisted notifications (raised only from real events) and remediation
 * tracking, RBAC (viewers read but cannot mutate), unauthenticated rejection,
 * and strict tenant isolation. Real data is produced through the DarkWatch API
 * so nothing here is fabricated.
 */

import { describe, it, expect, beforeEach, afterAll, beforeAll } from "vitest";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import { tenant, type OrgId } from "@offensor/platform-core";
import { withAdmin, closeAllPools, createOrganization, loadDotenv } from "@offensor/data";
import { registerUser, addMembership } from "@offensor/iam";
import { buildApp } from "../src/app.js";

loadDotenv();
if (!process.env.OFFENSOR_KMS_MASTER_KEY) {
  process.env.OFFENSOR_KMS_MASTER_KEY = Buffer.alloc(32, 7).toString("base64");
  process.env.OFFENSOR_KMS_MASTER_KEY_ID = "mk-test";
}

let server: Server;
let base: string;

beforeAll(async () => {
  const app = buildApp();
  server = app.server;
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(async () => {
  await new Promise<void>((resolve, reject) => server.close((e) => (e ? reject(e) : resolve())));
  await closeAllPools();
});

async function resetDb(): Promise<void> {
  await withAdmin((db) => db.query("TRUNCATE users, organizations RESTART IDENTITY CASCADE"));
}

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

async function seedUser(orgId: OrgId, email: string, role: Parameters<typeof addMembership>[2]) {
  const u = await registerUser({ email, displayName: email, password: "a-strong-password" });
  await addMembership(tenant(orgId), u.id, role);
  const res = await api("POST", "/auth/login", { body: { email, password: "a-strong-password" } });
  return { user: u, token: res.json.token as string };
}

/** Produce real DarkWatch intel + an open case for an org (via the real API). */
async function seedDarkwatch(token: string) {
  await api("POST", "/darkwatch/monitors", {
    token, body: { kind: "domain", value: "acme.example", categories: ["credential_exposure", "dark_web_exposure"] },
  });
  await api("POST", "/darkwatch/providers/simulated_demo/connect", { token });
  await api("POST", "/darkwatch/collect", { token });
  const intel = await api("GET", "/darkwatch/intel", { token });
  const anId = intel.json.intel.items[0].id as string;
  await api("POST", "/darkwatch/cases", { token, body: { title: "Exposed credentials", severity: "high", intelIds: [anId] } });
  return { intelId: anId };
}

let orgA: Awaited<ReturnType<typeof createOrganization>>;
beforeEach(async () => {
  await resetDb();
  orgA = await createOrganization({ name: "Acme", slug: "acme" });
});

describe("Command Centre API", () => {
  it("rejects unauthenticated access", async () => {
    const res = await api("GET", "/command/overview");
    expect(res.status).toBe(401);
  });

  it("reports an honest empty posture for a fresh organisation", async () => {
    const { token } = await seedUser(orgA.id, "owner@acme.example", "owner");
    const res = await api("GET", "/command/overview", { token });
    expect(res.status).toBe(200);
    const byKey: Record<string, string> = Object.fromEntries(res.json.posture.products.map((p: any) => [p.key, p.status]));
    expect(byKey["proof"]).toBe("no_data");
    expect(byKey["darkwatch"]).toBe("no_data");
    expect(res.json.posture.overall.basis).toBe("insufficient_data");
  });

  it("runs the unified overview → findings → risk → search → notifications → remediation journey", async () => {
    const admin = await seedUser(orgA.id, "admin@acme.example", "admin");
    const { intelId } = await seedDarkwatch(admin.token);

    // Overview reflects real DarkWatch data; admin defaults to the executive view.
    const overview = await api("GET", "/command/overview", { token: admin.token });
    expect(overview.status).toBe(200);
    expect(overview.json.view).toBe("executive");
    const dark = overview.json.posture.products.find((p: any) => p.key === "darkwatch");
    expect(dark.status).not.toBe("no_data");

    // Consolidated findings include the DarkWatch intel.
    const findings = await api("GET", "/command/findings", { token: admin.token });
    expect(findings.status).toBe(200);
    expect(findings.json.findings.total).toBeGreaterThan(0);
    expect(findings.json.findings.byProduct["darkwatch"]).toBeGreaterThan(0);

    // Risk prioritisation returns explainable items.
    const risk = await api("GET", "/command/risk", { token: admin.token });
    expect(risk.status).toBe(200);
    expect(risk.json.risk.items.length).toBeGreaterThan(0);
    expect(risk.json.risk.items[0].factors).toBeTruthy();

    // Cross-product search finds a real record by a word from its own title.
    const word = (findings.json.findings.items[0].title as string).split(/\s+/).find((w: string) => w.length > 3) ?? "acme";
    const search = await api("GET", `/command/search?q=${encodeURIComponent(word)}`, { token: admin.token });
    expect(search.status).toBe(200);
    expect(search.json.result.total).toBeGreaterThanOrEqual(1);

    // Notifications: sync derives from the open case; listing shows it unread.
    const synced = await api("POST", "/command/notifications/sync", { token: admin.token });
    expect(synced.status).toBe(200);
    expect(synced.json.synced.created).toBeGreaterThan(0);
    const notifs = await api("GET", "/command/notifications", { token: admin.token });
    expect(notifs.json.notifications.total).toBeGreaterThan(0);
    expect(notifs.json.notifications.unread).toBe(notifs.json.notifications.total);
    const firstNotif = notifs.json.notifications.items[0].id as string;
    const read = await api("POST", `/command/notifications/${firstNotif}/read`, { token: admin.token });
    expect(read.status).toBe(200);
    expect((await api("GET", "/command/notifications", { token: admin.token })).json.notifications.unread)
      .toBe(notifs.json.notifications.unread - 1);

    // Remediation: open against the DarkWatch finding, advance, read append-only history.
    const created = await api("POST", "/command/remediation", {
      token: admin.token,
      body: { sourceProduct: "darkwatch", sourceRef: intelId, title: "Reset exposed credentials", severity: "high" },
    });
    expect(created.status).toBe(201);
    const itemId = created.json.item.id as string;
    const advanced = await api("POST", `/command/remediation/${itemId}/status`, { token: admin.token, body: { status: "in_progress", note: "assigned" } });
    expect(advanced.status).toBe(200);
    expect(advanced.json.item.status).toBe("in_progress");
    const detail = await api("GET", `/command/remediation/${itemId}`, { token: admin.token });
    expect(detail.json.item.id).toBe(itemId);
    expect(detail.json.events.map((e: any) => e.kind)).toEqual(["created", "status_change"]);
    const board = await api("GET", "/command/remediation", { token: admin.token });
    expect(board.json.board.total).toBe(1);
  });

  it("is role-aware: executive vs technical default view, overridable by query", async () => {
    const admin = await seedUser(orgA.id, "admin@acme.example", "admin");
    const operator = await seedUser(orgA.id, "operator@acme.example", "operator");
    expect((await api("GET", "/command/overview", { token: admin.token })).json.view).toBe("executive");
    expect((await api("GET", "/command/overview", { token: operator.token })).json.view).toBe("technical");
    // Explicit override wins for either role.
    expect((await api("GET", "/command/overview?view=technical", { token: admin.token })).json.view).toBe("technical");
    expect((await api("GET", "/command/overview?view=executive", { token: operator.token })).json.view).toBe("executive");
  });

  it("enforces RBAC: viewers read but cannot mutate; operators can track remediation", async () => {
    const viewer = await seedUser(orgA.id, "viewer@acme.example", "viewer");
    const operator = await seedUser(orgA.id, "operator@acme.example", "operator");

    // Viewer may read the overview...
    expect((await api("GET", "/command/overview", { token: viewer.token })).status).toBe(200);
    // ...but cannot create remediation or sync notifications (no command:create/update).
    const vCreate = await api("POST", "/command/remediation", {
      token: viewer.token, body: { sourceProduct: "proof", sourceRef: "evr_x", title: "nope" },
    });
    expect(vCreate.status).toBe(403);
    expect((await api("POST", "/command/notifications/sync", { token: viewer.token })).status).toBe(403);

    // Operator can.
    const opCreate = await api("POST", "/command/remediation", {
      token: operator.token, body: { sourceProduct: "proof", sourceRef: "evr_y", title: "Patch it", severity: "critical" },
    });
    expect(opCreate.status).toBe(201);
  });

  it("rejects an invalid remediation source product", async () => {
    const admin = await seedUser(orgA.id, "admin@acme.example", "admin");
    const res = await api("POST", "/command/remediation", {
      token: admin.token, body: { sourceProduct: "engine", sourceRef: "x", title: "no" },
    });
    expect(res.status).toBe(400);
  });

  it("does not leak Command Centre data across tenants", async () => {
    const orgB = await createOrganization({ name: "Globex", slug: "globex" });
    const a = await seedUser(orgA.id, "admin@acme.example", "admin");
    const b = await seedUser(orgB.id, "admin@globex.example", "admin");

    await seedDarkwatch(a.token);
    await api("POST", "/command/notifications/sync", { token: a.token });
    await api("POST", "/command/remediation", { token: a.token, body: { sourceProduct: "darkwatch", sourceRef: "dwi_a", title: "A only" } });

    // Org B sees nothing from Org A.
    const ovB = await api("GET", "/command/overview", { token: b.token });
    expect(ovB.json.posture.products.find((p: any) => p.key === "darkwatch").status).toBe("no_data");
    expect((await api("GET", "/command/findings", { token: b.token })).json.findings.total).toBe(0);
    expect((await api("GET", "/command/notifications", { token: b.token })).json.notifications.total).toBe(0);
    expect((await api("GET", "/command/remediation", { token: b.token })).json.board.total).toBe(0);
  });
});
