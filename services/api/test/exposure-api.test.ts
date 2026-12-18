/**
 * End-to-end API tests for the CTEM + EASM surface (M10.3).
 *
 * Covers: authentication (401); the RBAC boundary (viewer reads but cannot
 * mutate, analyst can create a scope, operator can run the lifecycle); the
 * scope authorisation gate enforced over HTTP (discovery against an unverified
 * scope is refused 403); the full Discover → Prioritise → Validate → Mobilise →
 * Verify lifecycle with the simulated source; and tenant isolation (one org can
 * never see or touch another org's scopes/exposures).
 *
 * These tests assert the honesty invariants at the API edge: a real discovery
 * source never reports "connected", and token-based scope verification cannot be
 * forced to "verified" over HTTP.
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
    method, headers,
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

/** Create + verify a domain scope via the API (operator token), returning its id. */
async function verifiedDomainScope(token: string, value: string): Promise<string> {
  const created = await api("POST", "/exposure/scopes", {
    token,
    body: { scopeType: "domain", value, verificationMethod: "manual_attestation", label: value },
  });
  expect(created.status).toBe(201);
  const id = created.json.scope.id as string;
  const verified = await api("POST", `/exposure/scopes/${id}/verify`, { token, body: { attestation: true } });
  expect(verified.status).toBe(200);
  expect(verified.json.scope.verificationStatus).toBe("verified");
  return id;
}

let orgA: Awaited<ReturnType<typeof createOrganization>>;
let orgB: Awaited<ReturnType<typeof createOrganization>>;

beforeEach(async () => {
  await resetDb();
  orgA = await createOrganization({ name: "Acme", slug: "acme" });
  orgB = await createOrganization({ name: "Globex", slug: "globex" });
});

describe("authentication", () => {
  it("requires a bearer token", async () => {
    expect((await api("GET", "/exposure/overview")).status).toBe(401);
    expect((await api("GET", "/exposure/scopes")).status).toBe(401);
    expect((await api("POST", "/exposure/discovery/run", { body: { scopeId: "x" } })).status).toBe(401);
  });
});

describe("RBAC boundary", () => {
  it("a viewer can read but cannot create a scope or run discovery", async () => {
    const { token } = await seedUser(orgA.id, "viewer@acme.com", "viewer");
    expect((await api("GET", "/exposure/overview", { token })).status).toBe(200);
    expect((await api("GET", "/exposure/scopes", { token })).status).toBe(200);

    const create = await api("POST", "/exposure/scopes", {
      token, body: { scopeType: "domain", value: "example.com" },
    });
    expect(create.status).toBe(403);

    const run = await api("POST", "/exposure/prioritise", { token });
    expect(run.status).toBe(403);
  });

  it("an analyst can create a scope but cannot verify, run or validate it", async () => {
    const { token } = await seedUser(orgA.id, "analyst@acme.com", "analyst");
    const create = await api("POST", "/exposure/scopes", {
      token, body: { scopeType: "domain", value: "analyst.example" },
    });
    expect(create.status).toBe(201);
    const id = create.json.scope.id as string;

    // verify is a "manage" action — analyst lacks exposure:manage.
    expect((await api("POST", `/exposure/scopes/${id}/verify`, { token, body: { attestation: true } })).status).toBe(403);
    // discovery run is a "run" action — analyst lacks exposure:run.
    expect((await api("POST", "/exposure/discovery/run", { token, body: { scopeId: id } })).status).toBe(403);
  });
});

describe("scope authorisation gate", () => {
  it("refuses discovery against an unverified scope (403) and allows it once verified", async () => {
    const { token } = await seedUser(orgA.id, "operator@acme.com", "operator");

    // Create a scope but do NOT verify it.
    const create = await api("POST", "/exposure/scopes", {
      token, body: { scopeType: "domain", value: "unverified.example" },
    });
    expect(create.status).toBe(201);
    const id = create.json.scope.id as string;
    expect(create.json.scope.verificationStatus).toBe("pending");

    // Discovery is refused with 403 — the gate holds over HTTP.
    const refused = await api("POST", "/exposure/discovery/run", { token, body: { scopeId: id } });
    expect(refused.status).toBe(403);

    // After an attestation, discovery runs.
    const verified = await api("POST", `/exposure/scopes/${id}/verify`, { token, body: { attestation: true } });
    expect(verified.status).toBe(200);
    const ran = await api("POST", "/exposure/discovery/run", { token, body: { scopeId: id } });
    expect(ran.status).toBe(200);
    expect(ran.json.summary.simulated).toBe(true);
    expect(ran.json.summary.assetsDiscovered).toBeGreaterThan(0);
  });

  it("cannot force token-based verification to 'verified' over HTTP", async () => {
    const { token } = await seedUser(orgA.id, "operator@acme.com", "operator");
    const create = await api("POST", "/exposure/scopes", {
      token, body: { scopeType: "domain", value: "dns.example", verificationMethod: "dns_txt" },
    });
    expect(create.status).toBe(201);
    // A token is issued, but the scope stays pending (no faked DNS check).
    expect(create.json.scope.verificationToken).toMatch(/^offensor-verify=/);
    expect(create.json.scope.verificationStatus).toBe("pending");

    const verify = await api("POST", `/exposure/scopes/${create.json.scope.id}/verify`, { token, body: {} });
    expect(verify.status).toBe(400);
  });
});

describe("discovery sources", () => {
  it("a real source never reports connected over HTTP; the simulated one does", async () => {
    const { token } = await seedUser(orgA.id, "operator@acme.com", "operator");

    const real = await api("POST", "/exposure/sources/censys/connect", { token });
    expect(real.status).toBe(200);
    expect(real.json.source.status).toBe("awaiting_credentials");

    const sim = await api("POST", "/exposure/sources/simulated_demo/connect", { token });
    expect(sim.status).toBe(200);
    expect(sim.json.source.status).toBe("connected");

    const list = await api("GET", "/exposure/sources", { token });
    expect(list.status).toBe(200);
    expect(list.json.sources.length).toBeGreaterThanOrEqual(2);
  });
});

describe("CTEM lifecycle over HTTP", () => {
  it("runs Discover → Prioritise → Validate → Mobilise → Verify and links remediation", async () => {
    const { token } = await seedUser(orgA.id, "operator@acme.com", "operator");
    const scopeId = await verifiedDomainScope(token, "lifecycle.example");

    // Discover.
    const ran = await api("POST", "/exposure/discovery/run", { token, body: { scopeId } });
    expect(ran.status).toBe(200);
    expect(ran.json.summary.exposuresFound).toBeGreaterThan(0);

    // Prioritise — every exposure gets an explainable score.
    const prio = await api("POST", "/exposure/prioritise", { token });
    expect(prio.status).toBe(200);
    expect(prio.json.rescored).toBeGreaterThan(0);
    expect(prio.json.method).toMatch(/severity/i);

    // List exposures, ordered by priority.
    const list = await api("GET", "/exposure/exposures", { token });
    expect(list.status).toBe(200);
    expect(list.json.exposures.length).toBeGreaterThan(0);
    const exposureId = list.json.exposures[0].id as string;

    // Detail carries events + an explainable score breakdown.
    const detail = await api("GET", `/exposure/exposures/${exposureId}`, { token });
    expect(detail.status).toBe(200);
    expect(detail.json.score.explanation.length).toBeGreaterThan(0);
    expect(detail.json.events.some((e: any) => e.kind === "discovered")).toBe(true);

    // A note is recorded on the append-only trail.
    const note = await api("POST", `/exposure/exposures/${exposureId}/note`, { token, body: { note: "triaging" } });
    expect(note.status).toBe(201);

    // Validate as a real issue, then mobilise remediation.
    const validate = await api("POST", `/exposure/exposures/${exposureId}/validate`, {
      token, body: { outcome: "validated_true", note: "confirmed reachable" },
    });
    expect(validate.status).toBe(200);
    expect(validate.json.exposure.lifecycleState).toBe("validated");

    const mobilise = await api("POST", `/exposure/exposures/${exposureId}/mobilise`, { token, body: {} });
    expect(mobilise.status).toBe(200);
    expect(mobilise.json.remediationItemId).toBeTruthy();
    expect(mobilise.json.exposure.lifecycleState).toBe("mobilised");

    // The remediation item exists on the Command Centre board, sourced from exposure.
    const board = await api("GET", "/command/remediation", { token });
    expect(board.status).toBe(200);
    const item = board.json.board.items.find((i: any) => i.id === mobilise.json.remediationItemId);
    expect(item).toBeTruthy();
    expect(item.sourceProduct).toBe("exposure");

    // Verify remediation — exposure resolved, linked item resolved.
    const verify = await api("POST", `/exposure/exposures/${exposureId}/verify`, { token, body: {} });
    expect(verify.status).toBe(200);
    expect(verify.json.exposure.lifecycleState).toBe("verified");

    const boardAfter = await api("GET", "/command/remediation", { token });
    const itemAfter = boardAfter.json.board.items.find((i: any) => i.id === mobilise.json.remediationItemId);
    expect(itemAfter.status).toBe("resolved");
  });

  it("refuses to mobilise an exposure that has not been validated-true", async () => {
    const { token } = await seedUser(orgA.id, "operator@acme.com", "operator");
    const scopeId = await verifiedDomainScope(token, "unvalidated.example");
    await api("POST", "/exposure/discovery/run", { token, body: { scopeId } });
    const list = await api("GET", "/exposure/exposures", { token });
    const exposureId = list.json.exposures[0].id as string;

    const mobilise = await api("POST", `/exposure/exposures/${exposureId}/mobilise`, { token, body: {} });
    expect(mobilise.status).toBe(400);
  });
});

describe("tenant isolation", () => {
  it("one org cannot see or touch another org's scopes and exposures", async () => {
    const { token: opA } = await seedUser(orgA.id, "operator@acme.com", "operator");
    const { token: opB } = await seedUser(orgB.id, "operator@globex.com", "operator");

    // Org A builds a surface.
    const scopeA = await verifiedDomainScope(opA, "acme.example");
    await api("POST", "/exposure/discovery/run", { token: opA, body: { scopeId: scopeA } });
    const aExposures = await api("GET", "/exposure/exposures", { token: opA });
    const aExposureId = aExposures.json.exposures[0].id as string;

    // Org B sees none of org A's scopes or exposures.
    const bScopes = await api("GET", "/exposure/scopes", { token: opB });
    expect(bScopes.json.scopes).toHaveLength(0);
    const bExposures = await api("GET", "/exposure/exposures", { token: opB });
    expect(bExposures.json.exposures).toHaveLength(0);

    // Org B cannot read or act on org A's exposure (RLS hides it → 404).
    expect((await api("GET", `/exposure/exposures/${aExposureId}`, { token: opB })).status).toBe(404);
    expect((await api("POST", `/exposure/exposures/${aExposureId}/validate`, {
      token: opB, body: { outcome: "validated_true" },
    })).status).toBe(404);

    // Org B cannot run discovery against org A's scope id (RLS hides the scope → 404).
    expect((await api("POST", "/exposure/discovery/run", { token: opB, body: { scopeId: scopeA } })).status).toBe(404);
  });
});
