/**
 * Offline verification of an exported Proof package.
 *
 * Pure and dependency-light: given only the bundle (records + public keys), it
 * recomputes the bundle hash, rebuilds a KeyRing from the embedded public keys,
 * and verifies every record's Merkle root and Ed25519 signature. No database, no
 * network, no private keys. This is the logic behind the `offensor-verify` CLI
 * and is what lets a third party check Offensor evidence independently.
 */

import {
  KeyRing,
  canonicalBytes,
  sha256Hex,
  verifyRecord,
} from "@offensor/evidence-schema";
import type { ProofPackage } from "./export.js";

export interface PackageRecordResult {
  id: string;
  valid: boolean;
  trusted: boolean;
  keyId: string;
  keyStatus: "active" | "retired" | "revoked" | "unknown";
  reasons: string[];
}

export interface PackageVerifyResult {
  format: string;
  recordCount: number;
  /** Does the recomputed bundle hash match the manifest? (integrity of the file) */
  bundleHashOk: boolean;
  records: PackageRecordResult[];
  allValid: boolean;
  allTrusted: boolean;
}

/** Verify an exported package in full. Never throws on bad content; it reports. */
export function verifyPackage(pkg: ProofPackage): PackageVerifyResult {
  const recomputed = sha256Hex(canonicalBytes({ records: pkg.records, publicKeys: pkg.publicKeys }));
  const bundleHashOk = recomputed === pkg.manifest.bundleSha256;

  const ring = new KeyRing();
  const statusById = new Map<string, PackageRecordResult["keyStatus"]>();
  for (const k of pkg.publicKeys) {
    try {
      ring.addPem(k.keyId, k.publicKeyPem);
    } catch {
      /* a malformed public key simply stays unknown to the ring */
    }
    statusById.set(k.keyId, k.status);
  }

  const records: PackageRecordResult[] = pkg.records.map((record) => {
    const crypto = verifyRecord(record, ring);
    const keyId = record.signature?.key_id ?? "";
    const keyStatus = statusById.get(keyId) ?? "unknown";
    const reasons: string[] = [];
    if (!crypto.checks.signatureValid) reasons.push("signature does not verify");
    if (!crypto.checks.merkleConsistent) reasons.push("evidence Merkle root mismatch");
    if (!crypto.checks.keyKnown) reasons.push("signing key not in bundle");
    if (keyStatus === "revoked") reasons.push("signing key revoked");
    return {
      id: record.id,
      valid: crypto.valid,
      trusted: crypto.valid && keyStatus !== "revoked",
      keyId,
      keyStatus,
      reasons,
    };
  });

  return {
    format: pkg.manifest.format,
    recordCount: pkg.records.length,
    bundleHashOk,
    records,
    allValid: bundleHashOk && records.every((r) => r.valid),
    allTrusted: bundleHashOk && records.every((r) => r.trusted),
  };
}
