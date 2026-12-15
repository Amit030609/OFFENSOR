/**
 * Signing and verification of Offensor Evidence records.
 *
 * Signing bytes = canonical UTF-8 of the record with the `signature` field
 * removed (ADR-0004). The Merkle root is (re)computed from the evidence array so
 * that the signature transitively commits to every artefact hash.
 */

import { sign as edSign, verify as edVerify } from "node:crypto";
import type { KeyObject } from "node:crypto";
import { canonicalBytes } from "./canonical.js";
import { merkleRoot } from "./hash.js";
import type { KeyRing } from "./keys.js";
import type {
  EvidenceRecord,
  UnsignedEvidenceRecord,
  Signature,
} from "./types.js";

/** The exact bytes that a signature covers, for any record shape. */
export function signingBytes(record: UnsignedEvidenceRecord | EvidenceRecord): Buffer {
  const { signature: _omit, ...rest } = record as EvidenceRecord;
  void _omit;
  return canonicalBytes(rest);
}

export interface SignOptions {
  privateKey: KeyObject;
  keyId: string;
  /**
   * If true (default), compute and set `merkle_root` from `evidence` before
   * signing. Set false only if the caller has already set an authoritative root.
   */
  computeMerkleRoot?: boolean;
}

/** Produce a signed record from an unsigned one. Does not mutate the input. */
export function signRecord(
  record: UnsignedEvidenceRecord,
  { privateKey, keyId, computeMerkleRoot = true }: SignOptions,
): EvidenceRecord {
  const base: UnsignedEvidenceRecord = { ...record };
  if (computeMerkleRoot) {
    base.merkle_root = merkleRoot(base.evidence);
  }
  const sig = edSign(null, signingBytes(base), privateKey);
  const signature: Signature = {
    alg: "ed25519",
    key_id: keyId,
    sig: sig.toString("base64"),
  };
  return { ...base, signature };
}

export type VerifyFailureCode =
  | "no-signature"
  | "unsupported-alg"
  | "unknown-key"
  | "merkle-mismatch"
  | "bad-signature"
  | "malformed";

export interface VerifyResult {
  valid: boolean;
  checks: {
    signaturePresent: boolean;
    algSupported: boolean;
    keyKnown: boolean;
    merkleConsistent: boolean;
    signatureValid: boolean;
  };
  failures: VerifyFailureCode[];
  /** The key id named in the record's signature, if any. */
  keyId?: string;
}

/**
 * Verify a record against a trusted KeyRing. All independent checks run so the
 * result reports every problem, not just the first. `valid` is true only when
 * every check passes.
 */
export function verifyRecord(record: EvidenceRecord, keyring: KeyRing): VerifyResult {
  const failures: VerifyFailureCode[] = [];
  const checks = {
    signaturePresent: false,
    algSupported: false,
    keyKnown: false,
    merkleConsistent: false,
    signatureValid: false,
  };

  const sig = record.signature;
  if (!sig || typeof sig.sig !== "string" || typeof sig.key_id !== "string") {
    failures.push("no-signature");
    return { valid: false, checks, failures };
  }
  checks.signaturePresent = true;

  checks.algSupported = sig.alg === "ed25519";
  if (!checks.algSupported) failures.push("unsupported-alg");

  // Merkle consistency is independent of the key and always checkable.
  const expectedRoot = merkleRoot(record.evidence ?? []);
  checks.merkleConsistent =
    record.merkle_root === undefined || record.merkle_root === expectedRoot;
  if (!checks.merkleConsistent) failures.push("merkle-mismatch");

  const publicKey = keyring.get(sig.key_id);
  checks.keyKnown = publicKey !== undefined;
  if (!publicKey) failures.push("unknown-key");

  if (publicKey && checks.algSupported) {
    let ok = false;
    try {
      ok = edVerify(null, signingBytes(record), publicKey, Buffer.from(sig.sig, "base64"));
    } catch {
      ok = false;
    }
    checks.signatureValid = ok;
    if (!ok) failures.push("bad-signature");
  }

  const valid =
    checks.signaturePresent &&
    checks.algSupported &&
    checks.keyKnown &&
    checks.merkleConsistent &&
    checks.signatureValid;

  return { valid, checks, failures, keyId: sig.key_id };
}
