/**
 * SHA-256 helpers and the Offensor Evidence Merkle construction (v1 reference).
 * Dependency-free: Node's built-in crypto only (ADR-0003, ADR-0005).
 */

import { createHash } from "node:crypto";
import type { EvidenceItem } from "./types.js";

const HEX32 = /^[0-9a-f]{64}$/;

export function sha256(data: Buffer | string): Buffer {
  return createHash("sha256").update(data).digest();
}

export function sha256Hex(data: Buffer | string): string {
  return createHash("sha256").update(data).digest("hex");
}

/**
 * Leaf digest for one evidence artefact. Binds the artefact's declared kind to
 * its content hash so that a record cannot be altered by swapping an artefact's
 * kind without changing the Merkle root.
 *
 *   leaf = SHA-256( utf8( kind + "\x00" + sha256 ) )
 */
export function evidenceLeaf(item: EvidenceItem): Buffer {
  return sha256(Buffer.from(`${item.kind}\x00${item.sha256}`, "utf8"));
}

/**
 * Merkle root over an ordered list of 32-byte leaf digests.
 * - internal node = SHA-256( left ‖ right ) over raw digests
 * - odd level: the last node is duplicated (paired with itself)
 * - empty list: SHA-256 of the empty string
 * Returns a lowercase hex string.
 */
export function merkleRootFromLeaves(leaves: Buffer[]): string {
  if (leaves.length === 0) return sha256(Buffer.alloc(0)).toString("hex");

  let level = leaves;
  while (level.length > 1) {
    const next: Buffer[] = [];
    for (let i = 0; i < level.length; i += 2) {
      const left = level[i]!;
      const right = i + 1 < level.length ? level[i + 1]! : left;
      next.push(sha256(Buffer.concat([left, right])));
    }
    level = next;
  }
  return level[0]!.toString("hex");
}

/** Convenience: Merkle root directly from an evidence array. */
export function merkleRoot(evidence: EvidenceItem[]): string {
  return merkleRootFromLeaves(evidence.map(evidenceLeaf));
}

/** Validate that a string is a lowercase hex SHA-256 digest. */
export function isSha256Hex(s: string): boolean {
  return HEX32.test(s);
}
