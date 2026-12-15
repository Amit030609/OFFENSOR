import { describe, it, expect } from "vitest";
import { createHash } from "node:crypto";
import {
  sha256Hex,
  evidenceLeaf,
  merkleRootFromLeaves,
  merkleRoot,
  isSha256Hex,
} from "../src/hash.js";
import type { EvidenceItem } from "../src/types.js";

const h = (s: string) => createHash("sha256").update(s).digest();

describe("sha256 helpers", () => {
  it("matches a known vector for the empty string", () => {
    expect(sha256Hex("")).toBe(
      "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
    );
  });

  it("isSha256Hex accepts 64 lowercase hex and rejects others", () => {
    expect(isSha256Hex(sha256Hex("x"))).toBe(true);
    expect(isSha256Hex("ABCDEF")).toBe(false);
    expect(isSha256Hex("z".repeat(64))).toBe(false);
    expect(isSha256Hex(sha256Hex("x").toUpperCase())).toBe(false);
  });
});

describe("merkle construction (v1 reference)", () => {
  it("empty evidence hashes to SHA-256 of empty", () => {
    expect(merkleRoot([])).toBe(sha256Hex(""));
  });

  it("single leaf root equals that leaf", () => {
    const item: EvidenceItem = { kind: "request", sha256: sha256Hex("a") };
    const leaf = evidenceLeaf(item);
    expect(merkleRoot([item])).toBe(leaf.toString("hex"));
  });

  it("leaf binds kind to content hash", () => {
    const item: EvidenceItem = { kind: "request", sha256: sha256Hex("a") };
    const expected = h(`request\x00${sha256Hex("a")}`).toString("hex");
    expect(evidenceLeaf(item).toString("hex")).toBe(expected);
  });

  it("two leaves combine as SHA-256(left||right) over raw digests", () => {
    const l1 = h("l1");
    const l2 = h("l2");
    const expected = createHash("sha256").update(Buffer.concat([l1, l2])).digest("hex");
    expect(merkleRootFromLeaves([l1, l2])).toBe(expected);
  });

  it("odd level duplicates the last node", () => {
    const l1 = h("l1");
    const l2 = h("l2");
    const l3 = h("l3");
    const parentA = createHash("sha256").update(Buffer.concat([l1, l2])).digest();
    const parentB = createHash("sha256").update(Buffer.concat([l3, l3])).digest();
    const expected = createHash("sha256")
      .update(Buffer.concat([parentA, parentB]))
      .digest("hex");
    expect(merkleRootFromLeaves([l1, l2, l3])).toBe(expected);
  });

  it("root changes if an artefact's kind is swapped", () => {
    const a: EvidenceItem[] = [{ kind: "request", sha256: sha256Hex("x") }];
    const b: EvidenceItem[] = [{ kind: "response", sha256: sha256Hex("x") }];
    expect(merkleRoot(a)).not.toBe(merkleRoot(b));
  });

  it("root changes if any content hash changes", () => {
    const a: EvidenceItem[] = [{ kind: "request", sha256: sha256Hex("x") }];
    const b: EvidenceItem[] = [{ kind: "request", sha256: sha256Hex("y") }];
    expect(merkleRoot(a)).not.toBe(merkleRoot(b));
  });

  it("root is order-sensitive", () => {
    const i1: EvidenceItem = { kind: "request", sha256: sha256Hex("1") };
    const i2: EvidenceItem = { kind: "response", sha256: sha256Hex("2") };
    expect(merkleRoot([i1, i2])).not.toBe(merkleRoot([i2, i1]));
  });
});
