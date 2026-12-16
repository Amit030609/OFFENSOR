/**
 * End-to-end API tests for the Compliance Hub and Trust Centre routes:
 * adoptions, control ownership, evidence-backed status/gap analysis, immutable
 * assessments; trust profile, authorizations (read from Engine), immutable risk
 * acceptances and assurance documents. Covers RBAC and tenant isolation.
 */

import { describe, it, expect, beforeEach, afterAll, beforeAll } from "vitest";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import { tenant, type OrgId } from "@offensor/platform-core";
import { withAdmin, closeAllPools, createOrganization, loadDotenv } from "@offensor/data";
import { registerUser, addMembership } from "@offensor/iam";
import { ingestEvidence } from "@offensor/proof";
import { createScope, approveScope } from "@offensor/engine";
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

async function seedFinding(
  orgId: OrgId,
  id: string,
  severity: "critical" | "high" | "medium" | "low" | "info",
  status: "open" | "fixed",
  proven: boolean,
  controls: { framework: string; ref: string }[],
) {
  await ingestEvidence(tenant(orgId), {
    source: "manual",
    record: {
      schema: "offensor.evidence/v1",
      id,
      asset: "https://acme.example",
      finding: `Finding ${id}`,
      severity,
      status,
      proven,
      controls,
      evidence: [{ kind: "note", sha256: "a".repeat(64) }],
    },
  });
}

let orgA: Awaited<ReturnType<typeof createOrganization>>;
beforeEach(async () => {
  await resetDb();
  orgA = await createOrganization({ name: "Acme", slug: "acme" });
});

describe("Compliance Hub API", () => {
  it("adopts a framework, assigns an owner, and reports evidence-backed status", async () => {
    const { token } = await seedUser(orgA.id, "operator@acme.example", "operator");
    await seedFinding(orgA.id, "F-1", "high", "fixed", false, [{ framework: "iso27001", ref: "A.8.3" }]);
    await seedFinding(orgA.id, "F-2", "critical", "open", true, [{ framework: "iso27001", ref: "A.8.9" }]);

    const adopt = await api("POST", "/compliance/adoptions", { token, body: { frameworkId: "iso27001" } });
    expect(adopt.status).toBe(201);
    expect(adopt.json.adoption.status).toBe("active");

    const assign = await api("POST", "/compliance/assignments", {
      token,
      body: { frameworkId: "iso27001", controlRef: "A.8.3", ownerUserId: "usr_OWNER0000000000000000001" },
    });
    expect(assign.status).toBe(201);

    const status = await api("GET", "/compliance/status", { token });
    expect(status.status).toBe(200);
    const iso = status.json.status.frameworks.find((f: any) => f.frameworkId === "iso27001");
    expect(iso.satisfied).toBe(1);
    expect(iso.attention).toBe(1);
    expect(iso.gaps).toBe(2);
    const a83 = iso.controls.find((c: any) => c.ref === "A.8.3");
    expect(a83.ownerUserId).toBe("usr_OWNER0000000000000000001");
  });

  it("captures an immutable assessment", async () => {
    const { token } = await seedUser(orgA.id, "operator@acme.example", "operator");
    await seedFinding(orgA.id, "F-1", "high", "fixed", false, [{ framework: "iso27001", ref: "A.8.3" }]);
    await api("POST", "/compliance/adoptions", { token, body: { frameworkId: "iso27001" } });

    const cap = await api("POST", "/compliance/assessments", { token, body: { frameworkId: "iso27001" } });
    expect(cap.status).toBe(201);
    const id = cap.json.assessment.id;
    expect(cap.json.assessment.coveredControls).toBe(1);

    const got = await api("GET", `/compliance/assessments/${id}`, { token });
    expect(got.status).toBe(200);
    expect(got.json.assessment.id).toBe(id);

    const list = await api("GET", "/compliance/assessments", { token });
    expect(list.json.assessments.length).toBe(1);
  });

  it("lets a viewer read but not adopt", async () => {
    const { token } = await seedUser(orgA.id, "viewer@acme.example", "viewer");
    const read = await api("GET", "/compliance/status", { token });
    expect(read.status).toBe(200);
    const adopt = await api("POST", "/compliance/adoptions", { token, body: { frameworkId: "iso27001" } });
    expect(adopt.status).toBe(403);
  });
});

describe("Trust Centre API", () => {
  it("upserts a trust profile (operator) and reads it back", async () => {
    const { token } = await seedUser(orgA.id, "operator@acme.example", "operator");
    const put = await api("PUT", "/trust/profile", {
      token,
      body: { legalName: "Acme Corporation Ltd", statement: "Security first.", published: true },
    });
    expect(put.status).toBe(200);
    expect(put.json.profile.published).toBe(true);

    const get = await api("GET", "/trust/profile", { token });
    expect(get.json.profile.legalName).toBe("Acme Corporation Ltd");
  });

  it("reads testing authorizations from Engine scopes", async () => {
    const { token } = await seedUser(orgA.id, "operator@acme.example", "operator");
    const scope = await createScope(tenant(orgA.id), {
      name: "Acme external web",
      domains: ["web_api"],
      targets: [{ identifier: "acme.example" }],
    });
    await approveScope(tenant(orgA.id), scope.id, "usr_APPROVER000000000000001");

    const res = await api("GET", "/trust/authorizations", { token });
    expect(res.status).toBe(200);
    expect(res.json.authorizations.length).toBe(1);
    expect(res.json.totals.active).toBe(1);
  });

  it("accepts and withdraws a risk (immutable record)", async () => {
    const { token } = await seedUser(orgA.id, "operator@acme.example", "operator");
    const accept = await api("POST", "/trust/risk-acceptances", {
      token,
      body: { findingId: "F-1", title: "Residual risk", reason: "Compensating controls in place." },
    });
    expect(accept.status).toBe(201);
    const id = accept.json.acceptance.id;

    const withdraw = await api("DELETE", `/trust/risk-acceptances/${id}`, { token });
    expect(withdraw.status).toBe(200);
    expect(withdraw.json.acceptance.status).toBe("withdrawn");

    const list = await api("GET", "/trust/risk-acceptances", { token });
    expect(list.json.acceptances.length).toBe(1); // never deleted
  });

  it("generates an honest assurance document", async () => {
    const { token } = await seedUser(orgA.id, "operator@acme.example", "operator");
    await seedFinding(orgA.id, "F-1", "critical", "open", true, [{ framework: "iso27001", ref: "A.8.3" }]);

    const gen = await api("POST", "/trust/assurance", { token, body: { title: "Q4 summary" } });
    expect(gen.status).toBe(201);
    expect(gen.json.document.content.disclaimer).toMatch(/not a certification/i);
    expect(gen.json.document.content.evidence.openProven).toBe(1);

    const id = gen.json.document.id;
    const got = await api("GET", `/trust/assurance/${id}`, { token });
    expect(got.status).toBe(200);
    expect(got.json.document.id).toBe(id);
  });

  it("does not leak compliance or trust data across tenants", async () => {
    const orgB = await createOrganization({ name: "Globex", slug: "globex" });
    const a = await seedUser(orgA.id, "operator@acme.example", "operator");
    const b = await seedUser(orgB.id, "operator@globex.example", "operator");

    await api("POST", "/compliance/adoptions", { token: a.token, body: { frameworkId: "iso27001" } });
    await api("PUT", "/trust/profile", { token: a.token, body: { legalName: "Acme", published: true } });
    await api("POST", "/trust/risk-acceptances", {
      token: a.token,
      body: { findingId: "F-1", title: "t", reason: "r" },
    });

    const adoptionsB = await api("GET", "/compliance/adoptions", { token: b.token });
    expect(adoptionsB.json.adoptions.length).toBe(0);
    const profileB = await api("GET", "/trust/profile", { token: b.token });
    expect(profileB.json.profile).toBeNull();
    const risksB = await api("GET", "/trust/risk-acceptances", { token: b.token });
    expect(risksB.json.acceptances.length).toBe(0);
  });
});
