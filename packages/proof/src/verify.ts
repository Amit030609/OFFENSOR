/**
 * Verification of stored evidence.
 *
 * Two independent things are checked and reported separately, because they mean
 * different things:
 *   - cryptographic integrity: does the Ed25519 signature cover these exact
 *     bytes, and does the Merkle root match the evidence array? (tamper
 *     detection — any change to the stored record fails this)
 *   - key trust: is the signing key still trusted, or has it been revoked?
 *
 * A record can be cryptographically perfect yet signed by a revoked key; the UI
 * must be able to say so honestly. `trusted` is true only when the crypto is
 * valid AND the key is not revoked.
 */

import { NotFoundError, type TenantContext } from "@offensor/platform-core";
import { verifyRecord, type VerifyResult } from "@offensor/evidence-schema";
import { getKeyRing, listKeys, type SigningKeyStatus } from "./keys.js";
import { getEvidence } from "./repository.js";

export interface VerifyEvidenceResult {
  id: string;
  findingId: string;
  keyId: string;
  /** Cryptographic verification detail (signature + Merkle). */
  crypto: VerifyResult;
  /** Status of the signing key at verification time. */
  keyStatus: SigningKeyStatus | "unknown";
  /**
   * Overall trust: crypto valid AND key not revoked. A retired key still yields
   * trusted=true (it was valid when it signed and has not been compromised).
   */
  trusted: boolean;
  /** Plain-language reasons the record is not trusted (empty when trusted). */
  reasons: string[];
  verifiedAt: string;
}

/** Verify one stored record by id. Throws NotFoundError if it does not exist. */
export async function verifyEvidence(
  ctx: TenantContext,
  id: string,
): Promise<VerifyEvidenceResult> {
  const stored = await getEvidence(ctx, id);
  if (!stored) throw new NotFoundError("evidence record not found");

  const [ring, keys] = await Promise.all([getKeyRing(ctx), listKeys(ctx)]);
  const crypto = verifyRecord(stored.record, ring);

  const keyStatus: SigningKeyStatus | "unknown" =
    keys.find((k) => k.id === stored.keyId)?.status ?? "unknown";

  const reasons: string[] = [];
  if (!crypto.checks.signatureValid) reasons.push("signature does not verify");
  if (!crypto.checks.merkleConsistent) reasons.push("evidence Merkle root mismatch (content altered)");
  if (!crypto.checks.keyKnown) reasons.push("signing key is not in the tenant key set");
  if (keyStatus === "revoked") reasons.push("signing key has been revoked");

  const trusted = crypto.valid && keyStatus !== "revoked";

  return {
    id: stored.id,
    findingId: stored.findingId,
    keyId: stored.keyId,
    crypto,
    keyStatus,
    trusted,
    reasons,
    verifiedAt: new Date().toISOString(),
  };
}
