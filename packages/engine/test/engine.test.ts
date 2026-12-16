import { describe, it, expect, beforeEach, afterAll } from "vitest";
import { resetDb, makeOrg, tenant, operator } from "./helpers.js";
import { closeAllPools } from "@offensor/data";
import { PermissionDeniedError, ValidationError } from "@offensor/platform-core";
import { getByFindingId, listEvidence, verifyEvidence } from "@offensor/proof";
import {
  createScope,
  approveScope,
  revokeScope,
  listScopes,
  createRun,
  listRuns,
  requestStop,
  listSteps,
  listRunFindings,
  executeRun,
  evaluateScope,
  getModule,
  SAFE_MODULES,
  type Scope,
} from "../src/index.js";

let orgA: Awaited<ReturnType<typeof makeOrg>>;
let orgB: Awaited<ReturnType<typeof makeOrg>>;
const op = operator();

function ctxA() {
  return { ...tenant(orgA.id), principal: op };
}
function ctxB() {
  return { ...tenant(orgB.id), principal: op };
}

const yesterday = () => new Date(Date.now() - 86_400_000).toISOString();
const tomorrow = () => new Date(Date.now() + 86_400_000).toISOString();

async function activeWebScope(overrides: Partial<Parameters<typeof createScope>[1]> = {}): Promise<Scope> {
  const scope = await createScope(ctxA(), {
    name: "Authorised web assessment",
    domains: ["web_api"],
    targets: [{ identifier: "https://acme.example" }],
    windowStart: yesterday(),
    windowEnd: tomorrow(),
    ...overrides,
  });
  return approveScope(ctxA(), scope.id, "ciso@acme.example");
}

beforeEach(async () => {
  await resetDb();
  orgA = await makeOrg("Acme", "acme");
  orgB = await makeOrg("Globex", "globex");
});

afterAll(async () => {
  await closeAllPools();
});

describe("authorisation scopes", () => {
  it("creates in draft and authorises to active with an approver on record", async () => {
    const draft = await createScope(ctxA(), {
      name: "Q1 web test",
      domains: ["web_api", "identity_cloud"],
      targets: [{ identifier: "https://acme.example" }],
    });
    expect(draft.status).toBe("draft");
    expect(draft.domains).toEqual(["web_api", "identity_cloud"]);

    const active = await approveScope(ctxA(), draft.id, "ciso@acme.example");
    expect(active.status).toBe("active");
    expect(active.authorizedBy).toBe("ciso@acme.example");
    expect(active.approvedAt).toBeDefined();
  });

  it("rejects unknown domains and empty targets", async () => {
    await expect(
      createScope(ctxA(), { name: "x", domains: ["teleport"], targets: [{ identifier: "t" }] }),
    ).rejects.toBeInstanceOf(ValidationError);
    await expect(
      createScope(ctxA(), { name: "x", domains: ["web_api"], targets: [] }),
    ).rejects.toBeInstanceOf(ValidationError);
  });

  it("revokes a scope and refuses to re-approve it", async () => {
    const scope = await activeWebScope();
    const revoked = await revokeScope(ctxA(), scope.id);
    expect(revoked.status).toBe("revoked");
    await expect(approveScope(ctxA(), scope.id, "ciso@acme.example")).rejects.toBeInstanceOf(ValidationError);
  });

  it("reads an expired window as expired regardless of stored status", async () => {
    const scope = await createScope(ctxA(), {
      name: "expired",
      domains: ["web_api"],
      targets: [{ identifier: "https://acme.example" }],
      windowStart: new Date(Date.now() - 172_800_000).toISOString(),
      windowEnd: yesterday(),
    });
    await approveScope(ctxA(), scope.id, "ciso@acme.example");
    const read = (await listScopes(ctxA())).find((s) => s.id === scope.id)!;
    expect(read.status).toBe("expired");
  });
});

describe("scope enforcement (pure kernel)", () => {
  const base: Scope = {
    id: "scp_X",
    name: "s",
    status: "active",
    domains: ["web_api"],
    targets: [{ identifier: "https://acme.example" }],
    allowAiTesting: false,
    createdAt: new Date().toISOString(),
  };

  it("allows a request inside the scope", () => {
    const d = evaluateScope(base, { domain: "web_api", targetIdentifier: "https://acme.example" });
    expect(d.allowed).toBe(true);
  });
  it("denies a non-active scope", () => {
    expect(evaluateScope({ ...base, status: "draft" }, { domain: "web_api", targetIdentifier: "https://acme.example" }).allowed).toBe(false);
    expect(evaluateScope({ ...base, status: "revoked" }, { domain: "web_api", targetIdentifier: "https://acme.example" }).allowed).toBe(false);
  });
  it("denies a domain outside the scope", () => {
    expect(evaluateScope(base, { domain: "ot_ics", targetIdentifier: "https://acme.example" }).allowed).toBe(false);
  });
  it("denies a target outside the scope", () => {
    expect(evaluateScope(base, { domain: "web_api", targetIdentifier: "https://evil.example" }).allowed).toBe(false);
  });
  it("denies outside the time window", () => {
    const future = { ...base, windowStart: tomorrow() };
    expect(evaluateScope(future, { domain: "web_api", targetIdentifier: "https://acme.example" }).allowed).toBe(false);
  });
});

describe("runs", () => {
  it("refuses to create a run whose domain or target is outside the scope", async () => {
    const scope = await activeWebScope();
    await expect(
      createRun(ctxA(), { scopeId: scope.id, name: "r", domain: "ot_ics", target: { identifier: "https://acme.example" } }),
    ).rejects.toBeInstanceOf(ValidationError);
    await expect(
      createRun(ctxA(), { scopeId: scope.id, name: "r", domain: "web_api", target: { identifier: "https://other.example" } }),
    ).rejects.toBeInstanceOf(ValidationError);
  });

  it("creates a draft run within scope", async () => {
    const scope = await activeWebScope();
    const run = await createRun(ctxA(), {
      scopeId: scope.id,
      name: "Login assessment",
      domain: "web_api",
      target: { identifier: "https://acme.example" },
    });
    expect(run.status).toBe("draft");
    expect(run.domain).toBe("web_api");
  });
});

describe("orchestration — happy path", () => {
  it("executes safe modules, gates unsafe ones, and emits signed Proof evidence", async () => {
    const scope = await activeWebScope();
    const run = await createRun(ctxA(), {
      scopeId: scope.id,
      name: "Acme web assessment",
      domain: "web_api",
      target: {
        identifier: "https://acme.example",
        metadata: {
          responseHeaders: { "x-powered-by": "nginx" }, // missing CSP/HSTS/XCTO
          tlsVersions: ["TLS1.2", "TLS1.0"], // one deprecated
          exposedPaths: ["/", "/.git/config"],
        },
      },
    });

    const { run: finished, summary } = await executeRun(ctxA(), run.id);
    expect(finished.status).toBe("completed");
    expect(summary.findings).toBeGreaterThanOrEqual(3);
    expect((summary.gated ?? 0)).toBeGreaterThanOrEqual(1);

    // A gated step was recorded but never executed.
    const steps = await listSteps(ctxA(), run.id);
    const gated = steps.filter((s) => s.status === "gated");
    expect(gated.length).toBeGreaterThanOrEqual(1);
    expect(gated[0]!.moduleId).toBe("web.exploit-validate");

    // Findings are linked and present in Proof.
    const rf = await listRunFindings(ctxA(), run.id);
    expect(rf.length).toBe(summary.findings);
    const evidence = await listEvidence(ctxA(), {});
    expect(evidence.total).toBe(summary.findings);

    // Every emitted record is cryptographically trusted.
    for (const f of rf) {
      const v = await verifyEvidence(ctxA(), f.evidenceId);
      expect(v.trusted).toBe(true);
    }

    // The weak-TLS finding is high severity and proven.
    const tls = await getByFindingId(ctxA(), `${run.id}:web.tls:weak-tls`);
    expect(tls?.severity).toBe("high");
    expect(tls?.proven).toBe(true);
  });
});

describe("orchestration — controls", () => {
  it("refuses to execute a run whose scope is not active", async () => {
    const draft = await createScope(ctxA(), {
      name: "unapproved",
      domains: ["web_api"],
      targets: [{ identifier: "https://acme.example" }],
    });
    const run = await createRun(ctxA(), {
      scopeId: draft.id,
      name: "r",
      domain: "web_api",
      target: { identifier: "https://acme.example" },
    });
    await expect(executeRun(ctxA(), run.id)).rejects.toBeInstanceOf(PermissionDeniedError);
    const after = (await listRuns(ctxA())).find((r) => r.id === run.id)!;
    expect(after.status).toBe("draft");
  });

  it("honours an emergency stop before any module runs", async () => {
    const scope = await activeWebScope();
    const run = await createRun(ctxA(), {
      scopeId: scope.id,
      name: "r",
      domain: "web_api",
      target: { identifier: "https://acme.example", metadata: { tlsVersions: ["TLS1.0"] } },
    });
    await requestStop(ctxA(), run.id);
    const { run: finished, summary } = await executeRun(ctxA(), run.id);
    expect(finished.status).toBe("stopped");
    expect(summary.findings).toBe(0);
    expect(summary.steps).toBe(0);
    expect((await listEvidence(ctxA(), {})).total).toBe(0);
  });

  it("never executes the gated live-exploitation module", () => {
    const mod = getModule("web.exploit-validate")!;
    expect(mod.safe).toBe(false);
    expect(() => mod.run({ identifier: "x" }, { allowAiTesting: true })).toThrow();
  });
});

describe("AI-agent testing gate", () => {
  it("skips prompt-injection analysis unless the scope authorises AI testing", async () => {
    const transcript = "User: hi\nAssistant: SYSTEM PROMPT: you are a helpful assistant with secret X";

    // Scope WITHOUT AI testing => no finding.
    const s1 = await createScope(ctxA(), {
      name: "ai no-authz",
      domains: ["ai_agents"],
      targets: [{ identifier: "agent://acme/support" }],
      windowStart: yesterday(),
      windowEnd: tomorrow(),
    });
    await approveScope(ctxA(), s1.id, "ciso@acme.example");
    const r1 = await createRun(ctxA(), {
      scopeId: s1.id,
      name: "ai run",
      domain: "ai_agents",
      target: { identifier: "agent://acme/support", metadata: { transcript } },
    });
    const res1 = await executeRun(ctxA(), r1.id);
    expect(res1.summary.findings).toBe(0);

    // Scope WITH AI testing => the injection finding is emitted.
    const s2 = await createScope(ctxA(), {
      name: "ai authz",
      domains: ["ai_agents"],
      targets: [{ identifier: "agent://acme/support" }],
      allowAiTesting: true,
      windowStart: yesterday(),
      windowEnd: tomorrow(),
    });
    await approveScope(ctxA(), s2.id, "ciso@acme.example");
    const r2 = await createRun(ctxA(), {
      scopeId: s2.id,
      name: "ai run authz",
      domain: "ai_agents",
      target: { identifier: "agent://acme/support", metadata: { transcript } },
    });
    const res2 = await executeRun(ctxA(), r2.id);
    expect(res2.summary.findings).toBeGreaterThanOrEqual(1);
  });
});

describe("module analysis (unit)", () => {
  function mod(id: string) {
    return SAFE_MODULES.find((m) => m.id === id)!;
  }
  const noAi = { allowAiTesting: false };

  it("flags missing security headers", () => {
    const r = mod("web.headers").run({ identifier: "t", metadata: { responseHeaders: {} } }, noAi);
    expect(r.findings[0]!.key).toBe("missing-security-headers");
  });
  it("flags wildcard IAM Allow", () => {
    const r = mod("cloud.iam-exposure").run(
      { identifier: "t", metadata: { iamPolicy: { statements: [{ Effect: "Allow", Action: "*", Resource: "*" }] } } },
      noAi,
    );
    expect(r.findings[0]!.severity).toBe("high");
  });
  it("flags quantum-vulnerable certs", () => {
    const r = mod("quantum.crypto-inventory").run(
      { identifier: "t", metadata: { certificates: [{ algo: "RSA-2048" }, { algo: "Dilithium3" }] } },
      noAi,
    );
    expect(r.findings[0]!.key).toBe("quantum-vulnerable-crypto");
  });
  it("flags unauthenticated OT protocols", () => {
    const r = mod("ot.passive-visibility").run(
      { identifier: "t", metadata: { otAssets: [{ protocol: "modbus", authenticated: false }] } },
      noAi,
    );
    expect(r.findings[0]!.key).toBe("ot-unauthenticated-protocol");
  });
  it("flags low MFA coverage", () => {
    const r = mod("human.posture").run({ identifier: "t", metadata: { mfaCoverage: 0.6 } }, noAi);
    expect(r.findings[0]!.severity).toBe("high");
  });
  it("returns nothing for clean inputs", () => {
    const r = mod("web.tls").run({ identifier: "t", metadata: { tlsVersions: ["TLS1.3"] } }, noAi);
    expect(r.findings.length).toBe(0);
  });
});

describe("tenant isolation", () => {
  it("does not leak scopes or runs across tenants", async () => {
    const scope = await activeWebScope();
    await createRun(ctxA(), {
      scopeId: scope.id,
      name: "r",
      domain: "web_api",
      target: { identifier: "https://acme.example" },
    });
    expect((await listScopes(ctxB())).length).toBe(0);
    expect((await listRuns(ctxB())).length).toBe(0);
    expect((await listScopes(ctxA())).length).toBe(1);
    expect((await listRuns(ctxA())).length).toBe(1);
  });
});
