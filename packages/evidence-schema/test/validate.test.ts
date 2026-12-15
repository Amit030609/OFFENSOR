import { describe, it, expect } from "vitest";
import { validateRecord, isEvidenceRecord } from "../src/validate.js";
import { signRecord } from "../src/sign.js";
import { generateSigningKey } from "../src/keys.js";
import { sampleUnsigned } from "./fixtures.js";

function signedSample() {
  const key = generateSigningKey();
  return signRecord(sampleUnsigned(), { privateKey: key.privateKey, keyId: key.keyId });
}

describe("schema validation", () => {
  it("accepts a well-formed signed record", () => {
    const result = validateRecord(signedSample());
    expect(result.valid).toBe(true);
    expect(result.errors).toEqual([]);
    expect(isEvidenceRecord(signedSample())).toBe(true);
  });

  it("rejects a record missing required fields", () => {
    const rec: Record<string, unknown> = { ...signedSample() };
    delete rec.signature;
    const result = validateRecord(rec);
    expect(result.valid).toBe(false);
    expect(result.errors.join(" ")).toMatch(/signature/);
  });

  it("rejects an invalid severity enum", () => {
    const rec = { ...signedSample(), severity: "catastrophic" };
    expect(validateRecord(rec).valid).toBe(false);
  });

  it("rejects a schema string that does not match the version pattern", () => {
    const rec = { ...signedSample(), schema: "offensor.evidence/vX" };
    expect(validateRecord(rec).valid).toBe(false);
  });

  it("rejects a non-object", () => {
    expect(validateRecord(null).valid).toBe(false);
    expect(validateRecord("string").valid).toBe(false);
    expect(validateRecord(42).valid).toBe(false);
  });

  it("rejects a step with n below 1", () => {
    const rec = signedSample();
    const bad = { ...rec, steps: [{ n: 0, action: "x" }] };
    expect(validateRecord(bad).valid).toBe(false);
  });

  it("accepts a minimal record with only required fields", () => {
    const key = generateSigningKey();
    const minimal = signRecord(
      {
        schema: "offensor.evidence/v1",
        id: "m1",
        asset: "a",
        finding: "f",
        severity: "low",
        status: "open",
        proven: false,
        evidence: [],
      },
      { privateKey: key.privateKey, keyId: key.keyId },
    );
    expect(validateRecord(minimal).valid).toBe(true);
  });
});
