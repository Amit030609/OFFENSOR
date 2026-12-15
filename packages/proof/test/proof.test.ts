import { describe, it, expect, beforeEach, afterAll } from "vitest";
import { resetDb, makeOrg, tenant, analyst } from "./helpers.js";
import { closeAllPools } from "@offensor/data";
import type { UnsignedEvidenceRecord } from "@offensor/evidence-schema";
import {
  ingestEvidence,
  getEvidence,
  getByFindingId,
  listEvidence,
  listVersions,
  verifyEvidence,
  addRetest,
  listRetests,
  proofScore,
  controlMapping,
  buildPackage,
  verifyPackage,
  serializePackage,
  listKeys,
  getActiveKey,
  rotateKey,
  revokeKey,
  ensureActiveKey,
  wrapPrivateKey,
  unwrapPrivateKey,
  freshnessFor,
  freshnessSummary,
  withControlPlane,
} from "../src/index.js";

function unsigned(overrides: Partial<UnsignedEvidenceRecord> = {}): UnsignedEvidenceRecord {
  return {
    schema: "offensor.evidence/v1",
    id: "F-001",
    asset: "https://acme.example/login",
    finding: "Reflected XSS in the search parameter",
    severity: "high",
    status: "open",
    proven: true,
    evidence: [
      { kind: "request", sha256: "a".repeat(64) },
      { kind: "response", sha256: "b".repeat(64) },
    ],
    controls: [
      { framework: "iso27001", ref: "A.8.9" },
      { framework: "owasp", ref: "A03:2021" },
    ],
    ...overrides,
  };
}

let orgA: Awaited<ReturnType<typeof makeOrg>>;
let orgB: Awaited<ReturnType<typeof makeOrg>>;

beforeEach(async () => {
  await resetDb();
  orgA = await makeOrg("Acme", "acme");
  orgB = await makeOrg("Globex", "globex");
});

afterAll(async () => {
  await closeAllPools();
});

describe("KMS envelope encryption", () => {
  it("round-trips a private key and is authenticated", () => {
    const pem = "-----BEGIN PRIVATE KEY-----\nMOCK\n-----END PRIVATE KEY-----\n";
    const wrapped = wrapPrivateKey(pem);
    expect(wrapped.ciphertext).not.toContain("PRIVATE KEY");
    expect(unwrapPrivateKey(wrapped.ciphertext)).toBe(pem);

    // Tampering the ciphertext fails the GCM auth tag.
    const bytes = Buffer.from(wrapped.ciphertext, "base64");
    bytes[bytes.length - 1] ^= 0xff;
    expect(() => unwrapPrivateKey(bytes.toString("base64"))).toThrow();
  });
});

describe("ingestion, signing and persistence", () => {
  it("ingests, signs, persists and verifies a record", async () => {
    const ctx = tenant(orgA.id);
    const stored = await ingestEvidence({ ...ctx, principal: analyst() }, {
      source: "arena",
      record: unsigned(),
    });

    expect(stored.orgId).toBe(orgA.id);
    expect(stored.version).toBe(1);
    expect(stored.isCurrent).toBe(true);
    expect(stored.keyId).toMatch(/^off1:/);
    expect(stored.record.signature.alg).toBe("ed25519");
    expect(stored.merkleRoot).toBeTruthy();

    // Reloads from the database.
    const again = await getEvidence(ctx, stored.id);
    expect(again?.id).toBe(stored.id);

    const result = await verifyEvidence(ctx, stored.id);
    expect(result.trusted).toBe(true);
    expect(result.crypto.valid).toBe(true);
    expect(result.keyStatus).toBe("active");
    expect(result.reasons).toEqual([]);
  });

  it("creates exactly one active signing key, reused across ingests", async () => {
    const ctx = tenant(orgA.id);
    await ingestEvidence(ctx, { source: "engine", record: unsigned({ id: "F-1" }) });
    await ingestEvidence(ctx, { source: "engine", record: unsigned({ id: "F-2" }) });
    const keys = await listKeys(ctx);
    expect(keys.filter((k) => k.status === "active")).toHaveLength(1);
    expect(keys).toHaveLength(1);
  });

  it("rejects a non-existent asset link (no cross-tenant attach)", async () => {
    const ctx = tenant(orgA.id);
    await expect(
      ingestEvidence(ctx, { source: "manual", record: unsigned(), assetId: "ast_DOESNOTEXIST0000000000001" }),
    ).rejects.toMatchObject({ code: "validation_failed" });
  });
});

describe("tamper detection", () => {
  it("fails verification when the stored finding text is altered", async () => {
    const ctx = tenant(orgA.id);
    const stored = await ingestEvidence(ctx, { source: "arena", record: unsigned() });

    // Simulate at-rest tampering of the signed JSON (DB-level).
    await withControlPlane(ctx, (db) =>
      db.query(
        `UPDATE evidence_records SET record = jsonb_set(record, '{finding}', '"TAMPERED"') WHERE id = $1`,
        [stored.id],
      ),
    );

    const result = await verifyEvidence(ctx, stored.id);
    expect(result.crypto.valid).toBe(false);
    expect(result.crypto.checks.signatureValid).toBe(false);
    expect(result.trusted).toBe(false);
  });

  it("fails Merkle consistency when an evidence hash is swapped", async () => {
    const ctx = tenant(orgA.id);
    const stored = await ingestEvidence(ctx, { source: "arena", record: unsigned() });
    await withControlPlane(ctx, (db) =>
      db.query(
        `UPDATE evidence_records
         SET record = jsonb_set(record, '{evidence,0,sha256}', to_jsonb($2::text)) WHERE id = $1`,
        [stored.id, "c".repeat(64)],
      ),
    );
    const result = await verifyEvidence(ctx, stored.id);
    expect(result.crypto.checks.merkleConsistent).toBe(false);
    expect(result.trusted).toBe(false);
  });
});

describe("versioning and history", () => {
  it("supersedes the previous current version on re-ingest", async () => {
    const ctx = tenant(orgA.id);
    const v1 = await ingestEvidence(ctx, { source: "arena", record: unsigned({ status: "open" }) });
    const v2 = await ingestEvidence(ctx, {
      source: "arena",
      record: unsigned({ status: "fixed", retest: { passed: true, rounds: 1 } }),
    });

    expect(v2.version).toBe(2);
    expect(v2.supersedesId).toBe(v1.id);

    const current = await getByFindingId(ctx, "F-001");
    expect(current?.id).toBe(v2.id);
    expect(current?.status).toBe("fixed");

    const versions = await listVersions(ctx, "F-001");
    expect(versions.map((v) => v.version)).toEqual([1, 2]);
    expect(versions[0]!.isCurrent).toBe(false);
    expect(versions[1]!.isCurrent).toBe(true);

    // Default listing shows only the current version.
    const page = await listEvidence(ctx);
    expect(page.items.filter((i) => i.findingId === "F-001")).toHaveLength(1);
  });
});

describe("tenant isolation", () => {
  it("never reveals another tenant's evidence", async () => {
    const a = await ingestEvidence(tenant(orgA.id), { source: "arena", record: unsigned({ id: "A-1" }) });
    await ingestEvidence(tenant(orgB.id), { source: "arena", record: unsigned({ id: "B-1" }) });

    expect(await getEvidence(tenant(orgB.id), a.id)).toBeNull();

    const bPage = await listEvidence(tenant(orgB.id));
    expect(bPage.items.every((i) => i.orgId === orgB.id)).toBe(true);
    expect(bPage.items.map((i) => i.findingId)).toEqual(["B-1"]);

    // Each tenant has its own signing key; B cannot verify under A's key set.
    const aKeys = await listKeys(tenant(orgA.id));
    const bKeys = await listKeys(tenant(orgB.id));
    expect(aKeys[0]!.id).not.toBe(bKeys[0]!.id);
  });
});

describe("search and filter", () => {
  it("full-text searches finding text and filters by severity", async () => {
    const ctx = tenant(orgA.id);
    await ingestEvidence(ctx, {
      source: "arena",
      record: unsigned({ id: "S-1", finding: "SQL injection in invoice export", severity: "critical" }),
    });
    await ingestEvidence(ctx, {
      source: "arena",
      record: unsigned({ id: "S-2", finding: "Missing security headers", severity: "low" }),
    });

    const hits = await listEvidence(ctx, { search: "injection" });
    expect(hits.items.map((i) => i.findingId)).toEqual(["S-1"]);

    const crit = await listEvidence(ctx, { severity: "critical" });
    expect(crit.items).toHaveLength(1);
    expect(crit.total).toBe(1);
  });
});

describe("retest history", () => {
  it("records immutable retest rounds and auto-increments", async () => {
    const ctx = tenant(orgA.id);
    await ingestEvidence(ctx, { source: "arena", record: unsigned() });

    const r1 = await addRetest({ ...ctx, principal: analyst() }, "F-001", { passed: false, notes: "still open" });
    const r2 = await addRetest(ctx, "F-001", { passed: true, notes: "remediated" });
    expect(r1.round).toBe(1);
    expect(r2.round).toBe(2);

    const history = await listRetests(ctx, "F-001");
    expect(history.map((h) => h.passed)).toEqual([false, true]);

    await expect(addRetest(ctx, "UNKNOWN", { passed: true })).rejects.toMatchObject({ code: "not_found" });
  });
});

describe("Offensor Score", () => {
  it("is 1000 for no findings and drops with proven findings", async () => {
    const ctx = tenant(orgA.id);
    const empty = await proofScore(ctx);
    expect(empty.score).toBe(1000);
    expect(empty.findings).toBe(0);

    await ingestEvidence(ctx, { source: "arena", record: unsigned({ id: "C-1", severity: "critical" }) });
    const scored = await proofScore(ctx);
    expect(scored.findings).toBe(1);
    expect(scored.score).toBeLessThan(1000);
    expect(scored.bySeverity.critical).toBe(1);
    expect(scored.contributing).toHaveLength(1);
    expect(scored.evidenceCoverage).toBe(1);
  });
});

describe("framework / control mapping", () => {
  it("maps evidence to catalogued controls and surfaces unmapped ones", async () => {
    const ctx = tenant(orgA.id);
    await ingestEvidence(ctx, { source: "arena", record: unsigned() });

    const mapping = await controlMapping(ctx);
    const iso = mapping.frameworks.find((f) => f.framework.id === "iso27001");
    expect(iso).toBeTruthy();
    const a89 = iso!.controls.find((c) => c.ref === "A.8.9");
    expect(a89!.findingCount).toBe(1);
    expect(a89!.hasOpenProven).toBe(true);
    expect(iso!.coveredControls).toBeGreaterThanOrEqual(1);

    // "owasp" is not in the seeded catalogue -> reported as unmapped, not dropped.
    expect(mapping.unmapped.some((u) => u.framework === "owasp")).toBe(true);
  });
});

describe("export packages and offline verification", () => {
  it("builds a package that verifies offline with only public keys", async () => {
    const ctx = tenant(orgA.id);
    await ingestEvidence(ctx, { source: "arena", record: unsigned({ id: "E-1" }) });
    await ingestEvidence(ctx, { source: "engine", record: unsigned({ id: "E-2", severity: "medium" }) });

    const { package: pkg } = await buildPackage({ ...ctx, principal: analyst() });
    expect(pkg.records).toHaveLength(2);
    expect(pkg.publicKeys).toHaveLength(1);
    expect(pkg.publicKeys[0]!.publicKeyPem).toContain("PUBLIC KEY");
    // No private key material anywhere in the serialised bundle.
    expect(serializePackage(pkg)).not.toContain("PRIVATE KEY");

    const result = verifyPackage(pkg);
    expect(result.bundleHashOk).toBe(true);
    expect(result.allTrusted).toBe(true);
    expect(result.records).toHaveLength(2);

    // Tampering a record in the bundle is detected offline.
    const tampered = JSON.parse(serializePackage(pkg)) as typeof pkg;
    tampered.records[0]!.finding = "ALTERED";
    const bad = verifyPackage(tampered);
    expect(bad.allTrusted).toBe(false);
  });
});

describe("signing-key lifecycle", () => {
  it("rotates keys non-destructively; old records still verify", async () => {
    const ctx = tenant(orgA.id);
    const stored = await ingestEvidence(ctx, { source: "arena", record: unsigned() });
    const firstKey = (await getActiveKey(ctx))!;

    const { retired, active } = await rotateKey({ ...ctx, principal: analyst() });
    expect(retired!.id).toBe(firstKey.id);
    expect(active.id).not.toBe(firstKey.id);
    expect(active.status).toBe("active");

    // The pre-rotation record still verifies against the retired key.
    const result = await verifyEvidence(ctx, stored.id);
    expect(result.trusted).toBe(true);
    expect(result.keyStatus).toBe("retired");

    const keys = await listKeys(ctx);
    expect(keys.filter((k) => k.status === "active")).toHaveLength(1);
    expect(keys.filter((k) => k.status === "retired")).toHaveLength(1);
  });

  it("marks records untrusted when their key is revoked (crypto still valid)", async () => {
    const ctx = tenant(orgA.id);
    const stored = await ingestEvidence(ctx, { source: "arena", record: unsigned() });
    const key = (await getActiveKey(ctx))!;

    await revokeKey({ ...ctx, principal: analyst() }, key.id);

    const result = await verifyEvidence(ctx, stored.id);
    expect(result.crypto.valid).toBe(true); // signature math still holds
    expect(result.keyStatus).toBe("revoked");
    expect(result.trusted).toBe(false);
    expect(result.reasons).toContain("signing key has been revoked");
  });

  it("ensureActiveKey is idempotent", async () => {
    const ctx = tenant(orgA.id);
    const k1 = await ensureActiveKey(ctx);
    const k2 = await ensureActiveKey(ctx);
    expect(k1.id).toBe(k2.id);
  });
});

describe("freshness indicators", () => {
  it("classifies by documented thresholds", () => {
    const now = new Date("2026-06-01T00:00:00Z");
    expect(freshnessFor("2026-05-20T00:00:00Z", now).freshness).toBe("fresh");
    expect(freshnessFor("2026-04-15T00:00:00Z", now).freshness).toBe("aging");
    expect(freshnessFor("2026-01-01T00:00:00Z", now).freshness).toBe("stale");

    const summary = freshnessSummary(
      ["2026-05-20T00:00:00Z", "2026-01-01T00:00:00Z"],
      now,
    );
    expect(summary.total).toBe(2);
    expect(summary.fresh).toBe(1);
    expect(summary.stale).toBe(1);
    expect(summary.freshFraction).toBe(0.5);
  });
});
