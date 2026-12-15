/**
 * Downloadable, independently-verifiable evidence packages.
 *
 * A package is a self-contained JSON bundle: the signed evidence records, the
 * PUBLIC keys needed to verify them (never private keys), and a manifest with a
 * SHA-256 over the canonical bundle contents. Anyone can verify it offline with
 * the `offensor-verify` CLI using only the bundle — no access to Offensor, no
 * database, no secrets. That is what makes Proof evidence portable and checkable
 * by a third party (an auditor, a customer's customer) rather than something
 * they must take on trust.
 */

import type { Principal, TenantContext } from "@offensor/platform-core";
import { withTenant } from "@offensor/data";
import { appendAuditIn, recordEventIn } from "@offensor/audit";
import {
  SCHEMA_ID,
  SCORE_MODEL_VERSION,
  canonicalBytes,
  sha256Hex,
  type EvidenceRecord,
} from "@offensor/evidence-schema";
import { ExportId } from "./ids.js";
import { listKeys, type SigningKeyStatus } from "./keys.js";
import type { Classification, EvidenceSource } from "./repository.js";

export const PACKAGE_FORMAT = "offensor.proof.package/v1" as const;

export interface ExportFilter {
  source?: EvidenceSource;
  severity?: EvidenceRecord["severity"];
  status?: EvidenceRecord["status"];
  assetId?: string;
  classification?: Classification;
  findingId?: string;
  /** Include superseded versions too (default false — current only). */
  includeHistory?: boolean;
}

export interface PackagePublicKey {
  keyId: string;
  alg: "ed25519";
  publicKeyPem: string;
  status: SigningKeyStatus;
}

export interface ProofPackage {
  manifest: {
    format: typeof PACKAGE_FORMAT;
    schemaId: typeof SCHEMA_ID;
    scoreModelVersion: typeof SCORE_MODEL_VERSION;
    generatedAt: string;
    organisationId: string;
    recordCount: number;
    filter: ExportFilter;
    /** SHA-256 (hex) over the canonical [records, publicKeys] contents. */
    bundleSha256: string;
  };
  records: EvidenceRecord[];
  publicKeys: PackagePublicKey[];
  verification: {
    how: string;
    note: string;
  };
}

const VERIFY_HOW =
  "Verify offline with `offensor-verify <this-file>.json`, or independently: for each record, " +
  "recompute the Merkle root over `evidence` (SHA-256 leaves of kind\\x00sha256, pairwise SHA-256), " +
  "confirm it equals `merkle_root`, then verify the Ed25519 `signature.sig` over the canonical " +
  "JSON of the record without its `signature` field, using the matching public key by `key_id`.";

const VERIFY_NOTE =
  "This bundle contains only public keys. The Offensor Score is a documented reference model, " +
  "not a certification. A revoked signing key is marked in `publicKeys[].status`.";

export interface BuiltPackage {
  id: string;
  package: ProofPackage;
}

/** Build (and record) an evidence package for the tenant. */
export async function buildPackage(
  ctx: TenantContext & { principal?: Principal },
  filter: ExportFilter = {},
): Promise<BuiltPackage> {
  const records = await withTenant(ctx, async (db) => {
    const clauses: string[] = ["org_id = $1"];
    const params: unknown[] = [ctx.orgId];
    const add = (col: string, val: unknown) => {
      params.push(val);
      clauses.push(`${col} = $${params.length}`);
    };
    if (!filter.includeHistory) clauses.push("is_current = true");
    if (filter.source) add("source", filter.source);
    if (filter.severity) add("severity", filter.severity);
    if (filter.status) add("status", filter.status);
    if (filter.assetId) add("asset_id", filter.assetId);
    if (filter.classification) add("classification", filter.classification);
    if (filter.findingId) add("finding_id", filter.findingId);

    const rows = await db.query<{ record: EvidenceRecord }>(
      `SELECT record FROM evidence_records WHERE ${clauses.join(" AND ")}
       ORDER BY finding_id ASC, version ASC`,
      params,
    );
    return rows.map((r) => r.record);
  });

  // Only the public keys actually used by the exported records.
  const usedKeyIds = new Set(records.map((r) => r.signature.key_id));
  const keys = await listKeys(ctx);
  const publicKeys: PackagePublicKey[] = keys
    .filter((k) => usedKeyIds.has(k.id))
    .map((k) => ({ keyId: k.id, alg: "ed25519", publicKeyPem: k.publicKeyPem, status: k.status }));

  const bundleSha256 = sha256Hex(canonicalBytes({ records, publicKeys }));
  const id = ExportId.generate();

  const pkg: ProofPackage = {
    manifest: {
      format: PACKAGE_FORMAT,
      schemaId: SCHEMA_ID,
      scoreModelVersion: SCORE_MODEL_VERSION,
      generatedAt: new Date().toISOString(),
      organisationId: ctx.orgId,
      recordCount: records.length,
      filter,
      bundleSha256,
    },
    records,
    publicKeys,
    verification: { how: VERIFY_HOW, note: VERIFY_NOTE },
  };

  await withTenant(ctx, async (db) => {
    await db.query(
      `INSERT INTO export_packages (id, org_id, created_by, filter, record_count, bundle_sha256)
       VALUES ($1, $2, $3, $4::jsonb, $5, $6)`,
      [
        id,
        ctx.orgId,
        ctx.principal ? String(ctx.principal.id) : null,
        JSON.stringify(filter),
        records.length,
        bundleSha256,
      ],
    );
    await appendAuditIn(db, {
      actor: ctx.principal ?? { label: "system" },
      action: "proof.export.build",
      resourceType: "export_package",
      resourceId: id,
      outcome: "success",
      metadata: { recordCount: records.length, bundleSha256 },
    });
    await recordEventIn(db, {
      type: "proof.export.built",
      payload: { id, recordCount: records.length },
    });
  });

  return { id, package: pkg };
}

export interface ExportRecord {
  id: string;
  createdBy: string | null;
  filter: ExportFilter;
  recordCount: number;
  bundleSha256: string;
  createdAt: string;
}

/** List previously built export packages for the tenant (manifests only). */
export async function listExports(ctx: TenantContext): Promise<ExportRecord[]> {
  return withTenant(ctx, async (db) => {
    const rows = await db.query<{
      id: string;
      created_by: string | null;
      filter: ExportFilter;
      record_count: number;
      bundle_sha256: string;
      created_at: Date;
    }>(
      `SELECT id, created_by, filter, record_count, bundle_sha256, created_at
       FROM export_packages WHERE org_id = $1 ORDER BY created_at DESC`,
      [ctx.orgId],
    );
    return rows.map((r) => ({
      id: r.id,
      createdBy: r.created_by,
      filter: r.filter,
      recordCount: r.record_count,
      bundleSha256: r.bundle_sha256,
      createdAt: r.created_at.toISOString(),
    }));
  });
}

/** Serialise a package to a stable, pretty JSON string for download. */
export function serializePackage(pkg: ProofPackage): string {
  return JSON.stringify(pkg, null, 2);
}
