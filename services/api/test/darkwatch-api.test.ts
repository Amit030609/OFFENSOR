/**
 * End-to-end API tests for Offensor DarkWatch: monitoring configuration,
 * provider integration (honest connection states), lawful collection, exposure
 * intelligence with role-based redaction, and investigation cases with
 * append-only guided response. Also covers RBAC (provider connect is admin/
 * owner-only; viewers see redacted sensitive intel) and tenant isolation.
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

const FORBIDDEN = new Set([
  "password", "credential", "credential_plaintext", "secret",
  "cleartext_password", "api_key", "private_key",
]);

let orgA: Awaited<ReturnType<typeof createOrganization>>;
beforeEach(async () => {
  await resetDb();
  orgA = await createOrganization({ name: "Acme", slug: "acme" });
});

describe("DarkWatch API", () => {
  it("runs the full monitor → connect → collect → investigate → respond journey", async () => {
    const { token } = await seedUser(orgA.id, "operator@acme.example", "operator");
    const admin = await seedUser(orgA.id, "admin@acme.example", "admin");

    // Empty overview up front — nothing fabricated.
    const start = await api("GET", "/darkwatch/overview", { token });
    expect(start.status).toBe(200);
    expect(start.json.overview.monitors.total).toBe(0);
    expect(start.json.overview.intel.total).toBe(0);

    // Configure a domain monitor.
    const mon = await api("POST", "/darkwatch/monitors", {
      token,
      body: { kind: "domain", value: "acme.example", label: "Primary domain", categories: ["credential_exposure", "dark_web_exposure"] },
    });
    expect(mon.status).toBe(201);
    expect(mon.json.monitor.status).toBe("active");

    // Providers: real ones default not_connected; connecting one yields awaiting_credentials, never connected.
    const providers = await api("GET", "/darkwatch/providers", { token });
    expect(providers.status).toBe(200);
    const recordedFuture = providers.json.providers.find((p: any) => p.providerKey === "recorded_future");
    expect(recordedFuture.status).toBe("not_connected");

    const connectReal = await api("POST", "/darkwatch/providers/recorded_future/connect", { token: admin.token });
    expect(connectReal.status).toBe(200);
    expect(connectReal.json.provider.status).toBe("awaiting_credentials");
    expect(connectReal.json.provider.status).not.toBe("connected");

    // Only the simulated demo provider actually produces (clearly flagged) data.
    const connectSim = await api("POST", "/darkwatch/providers/simulated_demo/connect", { token: admin.token });
    expect(connectSim.status).toBe(200);
    expect(connectSim.json.provider.status).toBe("connected");

    // Run collection — produces simulated intel only, skipping unconnected providers honestly.
    const collect = await api("POST", "/darkwatch/collect", { token });
    expect(collect.status).toBe(200);
    expect(collect.json.summary.collected).toBeGreaterThan(0);

    // Intelligence is listed; every record is flagged simulated and carries provenance; no cleartext secrets.
    const intel = await api("GET", "/darkwatch/intel", { token });
    expect(intel.status).toBe(200);
    expect(intel.json.intel.total).toBeGreaterThan(0);
    for (const rec of intel.json.intel.items) {
      expect(rec.simulated).toBe(true);
      expect(rec.providerKey).toBe("simulated_demo");
      expect(rec.verification).not.toBe("confirmed");
      for (const ind of rec.indicators ?? []) {
        expect(FORBIDDEN.has(ind.type)).toBe(false);
      }
    }

    // Open an investigation case over a finding and track guided response (append-only).
    const anId = intel.json.intel.items[0].id as string;
    const opened = await api("POST", "/darkwatch/cases", {
      token,
      body: { title: "Exposed credentials investigation", severity: "high", intelIds: [anId] },
    });
    expect(opened.status).toBe(201);
    const caseId = opened.json.case.id as string;

    const resp = await api("POST", `/darkwatch/cases/${caseId}/response`, {
      token,
      body: { action: "credential_reset_requested", note: "Reset requested for affected accounts" },
    });
    expect(resp.status).toBe(201);

    const status = await api("POST", `/darkwatch/cases/${caseId}/status`, { token, body: { status: "resolved" } });
    expect(status.status).toBe(200);
    expect(status.json.case.status).toBe("resolved");

    const detail = await api("GET", `/darkwatch/cases/${caseId}`, { token });
    expect(detail.status).toBe(200);
    // open + response + status transitions each recorded as events.
    expect(detail.json.case.events.length).toBeGreaterThanOrEqual(3);

    // Overview now reflects real, data-backed counts and the simulated-only flag.
    const end = await api("GET", "/darkwatch/overview", { token });
    expect(end.json.overview.monitors.total).toBe(1);
    expect(end.json.overview.intel.total).toBeGreaterThan(0);
    expect(end.json.overview.simulatedOnly).toBe(true);
    expect(end.json.overview.cases.total).toBe(1);
  });

  it("requires consent acknowledgement before monitoring a named person", async () => {
    const { token } = await seedUser(orgA.id, "operator@acme.example", "operator");
    const noConsent = await api("POST", "/darkwatch/monitors", {
      token, body: { kind: "executive", value: "Jane Doe", categories: ["dark_web_exposure"] },
    });
    expect(noConsent.status).toBe(400);
    const withConsent = await api("POST", "/darkwatch/monitors", {
      token, body: { kind: "executive", value: "Jane Doe", categories: ["dark_web_exposure"], consentAck: true },
    });
    expect(withConsent.status).toBe(201);
  });

  it("enforces RBAC: provider connect is admin/owner-only; viewers read but cannot change", async () => {
    const operator = await seedUser(orgA.id, "operator@acme.example", "operator");
    const viewer = await seedUser(orgA.id, "viewer@acme.example", "viewer");

    // Operator may read and create, but not connect a provider (no manage).
    const opConnect = await api("POST", "/darkwatch/providers/simulated_demo/connect", { token: operator.token });
    expect(opConnect.status).toBe(403);

    // Viewer may read the overview but cannot create a monitor.
    const vRead = await api("GET", "/darkwatch/overview", { token: viewer.token });
    expect(vRead.status).toBe(200);
    const vCreate = await api("POST", "/darkwatch/monitors", {
      token: viewer.token, body: { kind: "domain", value: "x.example", categories: ["dark_web_exposure"] },
    });
    expect(vCreate.status).toBe(403);
  });

  it("redacts sensitive intel for roles without darkwatch:read_sensitive", async () => {
    const admin = await seedUser(orgA.id, "admin@acme.example", "admin");
    const viewer = await seedUser(orgA.id, "viewer@acme.example", "viewer");

    await api("POST", "/darkwatch/monitors", {
      token: admin.token, body: { kind: "domain", value: "acme.example", categories: ["credential_exposure"] },
    });
    await api("POST", "/darkwatch/providers/simulated_demo/connect", { token: admin.token });
    await api("POST", "/darkwatch/collect", { token: admin.token });

    // Analyst/admin-tier read: sensitive details visible.
    const full = await api("GET", "/darkwatch/intel", { token: admin.token });
    expect(full.json.sensitiveVisible).toBe(true);

    // Viewer read: sensitive records are redacted (indicators stripped, summary replaced).
    const redacted = await api("GET", "/darkwatch/intel", { token: viewer.token });
    expect(redacted.json.sensitiveVisible).toBe(false);
    const sensitive = redacted.json.intel.items.filter((r: any) => r.dataClassification === "sensitive");
    for (const r of sensitive) {
      expect(r.indicators.length).toBe(0);
      expect(r.summary).toMatch(/authorised users only/i);
    }
  });

  it("does not leak DarkWatch data across tenants", async () => {
    const orgB = await createOrganization({ name: "Globex", slug: "globex" });
    const a = await seedUser(orgA.id, "admin@acme.example", "admin");
    const b = await seedUser(orgB.id, "admin@globex.example", "admin");

    await api("POST", "/darkwatch/monitors", {
      token: a.token, body: { kind: "domain", value: "acme.example", categories: ["dark_web_exposure"] },
    });
    await api("POST", "/darkwatch/providers/simulated_demo/connect", { token: a.token });
    await api("POST", "/darkwatch/collect", { token: a.token });

    const monB = await api("GET", "/darkwatch/monitors", { token: b.token });
    expect(monB.json.monitors.length).toBe(0);
    const intelB = await api("GET", "/darkwatch/intel", { token: b.token });
    expect(intelB.json.intel.total).toBe(0);
    const casesB = await api("GET", "/darkwatch/cases", { token: b.token });
    expect(casesB.json.cases.length).toBe(0);
  });
});
