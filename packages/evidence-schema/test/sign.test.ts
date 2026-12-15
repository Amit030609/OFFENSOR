import { describe, it, expect } from "vitest";
import { signRecord, verifyRecord, signingBytes } from "../src/sign.js";
import { generateSigningKey, KeyRing } from "../src/keys.js";
import { merkleRoot, sha256Hex } from "../src/hash.js";
import { sampleUnsigned } from "./fixtures.js";
import type { EvidenceRecord } from "../src/types.js";

function signed(): { record: EvidenceRecord; ring: KeyRing } {
  const key = generateSigningKey();
  const record = signRecord(sampleUnsigned(), { privateKey: key.privateKey, keyId: key.keyId });
  const ring = new KeyRing().add(key.keyId, key.publicKey);
  return { record, ring };
}

describe("sign/verify round-trip", () => {
  it("a freshly signed record verifies", () => {
    const { record, ring } = signed();
    const result = verifyRecord(record, ring);
    expect(result.valid).toBe(true);
    expect(result.failures).toEqual([]);
    expect(record.signature.alg).toBe("ed25519");
    expect(record.signature.sig).toMatch(/^[A-Za-z0-9+/]+=*$/);
  });

  it("computes the merkle root from evidence during signing", () => {
    const key = generateSigningKey();
    const unsigned = sampleUnsigned();
    delete unsigned.merkle_root;
    const record = signRecord(unsigned, { privateKey: key.privateKey, keyId: key.keyId });
    expect(record.merkle_root).toBe(merkleRoot(record.evidence));
  });

  it("does not mutate the input record", () => {
    const key = generateSigningKey();
    const unsigned = sampleUnsigned();
    const snapshot = JSON.stringify(unsigned);
    signRecord(unsigned, { privateKey: key.privateKey, keyId: key.keyId });
    expect(JSON.stringify(unsigned)).toBe(snapshot);
  });

  it("signing bytes exclude the signature field", () => {
    const { record } = signed();
    const withSig = signingBytes(record).toString("utf8");
    expect(withSig).not.toContain('"signature"');
  });
});

describe("tamper detection", () => {
  it("rejects a record whose finding text was altered", () => {
    const { record, ring } = signed();
    const tampered = { ...record, finding: "totally different finding" };
    const result = verifyRecord(tampered, ring);
    expect(result.valid).toBe(false);
    expect(result.failures).toContain("bad-signature");
    expect(result.checks.signatureValid).toBe(false);
  });

  it("rejects a record whose severity was escalated", () => {
    const { record, ring } = signed();
    const tampered: EvidenceRecord = { ...record, severity: "critical" };
    expect(verifyRecord(tampered, ring).valid).toBe(false);
  });

  it("detects merkle_root inconsistent with evidence", () => {
    const { record, ring } = signed();
    const tampered: EvidenceRecord = { ...record, merkle_root: sha256Hex("wrong") };
    const result = verifyRecord(tampered, ring);
    expect(result.valid).toBe(false);
    expect(result.failures).toContain("merkle-mismatch");
  });

  it("detects added/removed evidence via merkle mismatch", () => {
    const { record, ring } = signed();
    const tampered: EvidenceRecord = {
      ...record,
      evidence: [...record.evidence, { kind: "note", sha256: sha256Hex("injected") }],
    };
    // merkle_root no longer matches the enlarged evidence array
    expect(verifyRecord(tampered, ring).checks.merkleConsistent).toBe(false);
  });

  it("rejects an unknown signing key", () => {
    const { record } = signed();
    const otherRing = new KeyRing().add(
      generateSigningKey().keyId,
      generateSigningKey().publicKey,
    );
    const result = verifyRecord(record, otherRing);
    expect(result.valid).toBe(false);
    expect(result.failures).toContain("unknown-key");
  });

  it("reports no-signature when the signature is absent", () => {
    const { record, ring } = signed();
    const { signature: _omit, ...unsigned } = record;
    void _omit;
    const result = verifyRecord(unsigned as EvidenceRecord, ring);
    expect(result.valid).toBe(false);
    expect(result.failures).toContain("no-signature");
  });

  it("a signature from one key does not verify under another key's id", () => {
    const a = generateSigningKey();
    const b = generateSigningKey();
    // sign with a's private key but claim b's key id
    const record = signRecord(sampleUnsigned(), { privateKey: a.privateKey, keyId: b.keyId });
    const ring = new KeyRing().add(b.keyId, b.publicKey);
    expect(verifyRecord(record, ring).valid).toBe(false);
  });
});
