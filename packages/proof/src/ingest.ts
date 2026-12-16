/**
 * Evidence ingestion: the entry point by which findings produced elsewhere
 * (Engine, Arena, Elite, or entered manually) become signed, stored,
 * verifiable Proof records.
 *
 * Pipeline, in order:
 *   1. normalise  — stamp the schema id, carry over asset/classification
 *   2. sign       — compute the Merkle root and Ed25519-sign with the tenant's
 *                   active key (private key never leaves the server)
 *   3. validate   — the SIGNED record must conform to the published JSON Schema
 *   4. persist    — insert as a new finding or a new version of an existing one,
 *                   superseding the previous current version, atomically
 *   5. record     — append an immutable audit entry and a domain event
 *
 * Versioning: records are grouped by their logical evidence id (`record.id`).
 * Re-ingesting the same id (e.g. after a retest) creates version N+1 and flips
 * the previous version's `is_current` to false, preserving full history.
 */

import { ConflictError, ValidationError, type Principal, type TenantContext } from "@offensor/platform-core";
import { withTenant } from "@offensor/data";
import { appendAuditIn, recordEventIn } from "@offensor/audit";
import {
  SCHEMA_ID,
  signRecord,
  validateRecord,
  type EvidenceRecord,
  type UnsignedEvidenceRecord,
} from "@offensor/evidence-schema";
import { getActiveSigner } from "./keys.js";
import { EvidenceId } from "./ids.js";
import {
  EVIDENCE_COLS,
  toStored,
  type Classification,
  type EvidenceRow,
  type EvidenceSource,
  type StoredEvidence,
} from "./repository.js";

export interface IngestInput {
  source: EvidenceSource;
  /** The finding in offensor.evidence/v1 shape, WITHOUT a signature. */
  record: UnsignedEvidenceRecord;
  /** Optional platform asset this evidence concerns (must belong to the tenant). */
  assetId?: string;
  classification?: Classification;
}

function assertString(value: unknown, field: string): string {
  if (typeof value !== "string" || value.trim() === "") {
    throw new ValidationError(`evidence record is missing required field: ${field}`, {
      safeMessage: `evidence record is missing required field: ${field}`,
    });
  }
  return value;
}

/**
 * Ingest one finding: sign it with the tenant's active key, validate, and store
 * it (as a new finding or a new version). Returns the stored, signed record.
 */
export async function ingestEvidence(
  ctx: TenantContext & { principal?: Principal },
  input: IngestInput,
): Promise<StoredEvidence> {
  const findingId = assertString(input.record.id, "id");
  const findingText = assertString(input.record.finding, "finding");
  assertString(input.record.asset, "asset");

  // 1. normalise
  const unsigned: UnsignedEvidenceRecord = { ...input.record, schema: SCHEMA_ID };

  // 2. sign (computes Merkle root; private key stays server-side)
  const signer = await getActiveSigner(ctx);
  const signed: EvidenceRecord = signRecord(unsigned, {
    privateKey: signer.privateKey,
    keyId: signer.keyId,
  });

  // 3. validate the signed record against the published schema
  const validation = validateRecord(signed);
  if (!validation.valid) {
    throw new ValidationError(`evidence failed schema validation: ${validation.errors.join("; ")}`, {
      safeMessage: "evidence record does not conform to offensor.evidence/v1",
      details: { errors: validation.errors },
    });
  }

  const classification: Classification = input.classification ?? "confidential";
  const id = EvidenceId.generate();

  // 4 + 5. persist and record, atomically within the tenant transaction
  try {
    return await withTenant(ctx, async (db) => {
      // Guard cross-tenant asset linkage: the asset must be visible in THIS
      // tenant (RLS-scoped select). Prevents attaching evidence to another
      // tenant's asset via a guessed id.
      if (input.assetId) {
        const asset = await db.maybeOne<{ id: string }>(
          `SELECT id FROM assets WHERE id = $1`,
          [input.assetId],
        );
        if (!asset) {
          throw new ValidationError("asset not found in this organisation", {
            safeMessage: "asset not found in this organisation",
          });
        }
      }

      const current = await db.maybeOne<{ id: string; version: number }>(
        `SELECT id, version FROM evidence_records
         WHERE org_id = $1 AND finding_id = $2 AND is_current = true
         FOR UPDATE`,
        [ctx.orgId, findingId],
      );
      const version = current ? current.version + 1 : 1;
      if (current) {
        await db.query(
          `UPDATE evidence_records SET is_current = false WHERE id = $1`,
          [current.id],
        );
      }

      const row = await db.one<EvidenceRow>(
        `INSERT INTO evidence_records
           (id, org_id, finding_id, version, is_current, supersedes_id, source, asset_id,
            severity, status, proven, classification, finding_text, record, merkle_root,
            key_id, signature, issued, created_by)
         VALUES ($1,$2,$3,$4,true,$5,$6,$7,$8,$9,$10,$11,$12,$13::jsonb,$14,$15,$16,$17,$18)
         RETURNING ${EVIDENCE_COLS}`,
        [
          id,
          ctx.orgId,
          findingId,
          version,
          current?.id ?? null,
          input.source,
          input.assetId ?? null,
          signed.severity,
          signed.status,
          signed.proven,
          classification,
          findingText,
          JSON.stringify(signed),
          signed.merkle_root ?? null,
          signed.signature.key_id,
          signed.signature.sig,
          signed.issued ?? null,
          ctx.principal ? String(ctx.principal.id) : null,
        ],
      );

      await appendAuditIn(db, {
        actor: ctx.principal ?? { label: `source:${input.source}` },
        action: "proof.evidence.ingest",
        resourceType: "evidence",
        resourceId: id,
        outcome: "success",
        metadata: {
          findingId,
          version,
          severity: signed.severity,
          proven: signed.proven,
          keyId: signed.signature.key_id,
        },
      });
      await recordEventIn(db, {
        type: "proof.evidence.ingested",
        payload: { id, findingId, version, severity: signed.severity },
      });

      return toStored(row);
    });
  } catch (e) {
    // Unique (org_id, finding_id, version) collision => concurrent ingest.
    if (e && typeof e === "object" && "code" in e && (e as { code: string }).code === "23505") {
      throw new ConflictError("concurrent ingestion of the same finding; retry", {
        safeMessage: "concurrent ingestion conflict; please retry",
      });
    }
    throw e;
  }
}
