/**
 * Signing-key lifecycle for a tenant: generation, rotation, revocation, and the
 * verification KeyRing.
 *
 * Public key metadata lives in `signing_keys` (tenant-scoped, RLS). The matching
 * private key is wrapped (see kms.ts) and stored in `signing_key_secrets`, which
 * the application role cannot read. Private key material is produced only inside
 * `getActiveSigner`, used only to sign on the server, and never serialised to any
 * caller or response.
 *
 * Rotation is non-destructive: the previous key is marked `retired` and remains
 * in the KeyRing so historical records stay verifiable. Revocation marks a key
 * `revoked`; its signatures still verify cryptographically, but `verifyEvidence`
 * surfaces the revoked status so trust decisions can account for it.
 */

import type { Principal, TenantContext } from "@offensor/platform-core";
import { withTenant } from "@offensor/data";
import { appendAuditIn, recordEventIn } from "@offensor/audit";
import {
  KeyRing,
  exportPrivateKeyPem,
  exportPublicKeyPem,
  generateSigningKey,
  importPrivateKeyPem,
} from "@offensor/evidence-schema";
import type { KeyObject } from "node:crypto";
import { withControlPlane } from "./control-plane.js";
import { masterKeyId, unwrapPrivateKey, wrapPrivateKey } from "./kms.js";

export type SigningKeyStatus = "active" | "retired" | "revoked";

export interface SigningKeyMeta {
  id: string;
  orgId: string;
  alg: "ed25519";
  publicKeyPem: string;
  status: SigningKeyStatus;
  createdAt: string;
  retiredAt: string | null;
  revokedAt: string | null;
}

interface KeyRow {
  id: string;
  org_id: string;
  alg: "ed25519";
  public_key_pem: string;
  status: SigningKeyStatus;
  created_at: Date;
  retired_at: Date | null;
  revoked_at: Date | null;
}

const KEY_COLS =
  "id, org_id, alg, public_key_pem, status, created_at, retired_at, revoked_at";

function toMeta(r: KeyRow): SigningKeyMeta {
  return {
    id: r.id,
    orgId: r.org_id,
    alg: r.alg,
    publicKeyPem: r.public_key_pem,
    status: r.status,
    createdAt: r.created_at.toISOString(),
    retiredAt: r.retired_at ? r.retired_at.toISOString() : null,
    revokedAt: r.revoked_at ? r.revoked_at.toISOString() : null,
  };
}

function auditActor(principal?: Principal): Principal | { label: string } {
  return principal ?? { label: "system" };
}

/** All keys for the tenant, newest first (public metadata only). */
export async function listKeys(ctx: TenantContext): Promise<SigningKeyMeta[]> {
  return withTenant(ctx, async (db) => {
    const rows = await db.query<KeyRow>(
      `SELECT ${KEY_COLS} FROM signing_keys WHERE org_id = $1 ORDER BY created_at DESC`,
      [ctx.orgId],
    );
    return rows.map(toMeta);
  });
}

/** The tenant's current active key, or null if none has been created yet. */
export async function getActiveKey(ctx: TenantContext): Promise<SigningKeyMeta | null> {
  return withTenant(ctx, async (db) => {
    const row = await db.maybeOne<KeyRow>(
      `SELECT ${KEY_COLS} FROM signing_keys WHERE org_id = $1 AND status = 'active'`,
      [ctx.orgId],
    );
    return row ? toMeta(row) : null;
  });
}

/**
 * Create a fresh active signing key for the tenant. The private key is generated,
 * wrapped under the KMS master key, and stored in the secrets table in the SAME
 * transaction as the public metadata, so a key is never half-created.
 */
async function createKey(
  ctx: TenantContext & { principal?: Principal },
): Promise<SigningKeyMeta> {
  const pair = generateSigningKey();
  const publicPem = exportPublicKeyPem(pair.publicKey);
  const wrapped = wrapPrivateKey(exportPrivateKeyPem(pair.privateKey));

  return withControlPlane(ctx, async (db) => {
    const row = await db.one<KeyRow>(
      `INSERT INTO signing_keys (id, org_id, alg, public_key_pem, status)
       VALUES ($1, $2, 'ed25519', $3, 'active')
       RETURNING ${KEY_COLS}`,
      [pair.keyId, ctx.orgId, publicPem],
    );
    await db.query(
      `INSERT INTO signing_key_secrets (key_id, private_key_enc, master_key_id)
       VALUES ($1, $2, $3)`,
      [pair.keyId, wrapped.ciphertext, wrapped.masterKeyId],
    );
    await appendAuditIn(db, {
      actor: auditActor(ctx.principal),
      action: "proof.key.create",
      resourceType: "signing_key",
      resourceId: pair.keyId,
      outcome: "success",
      metadata: { masterKeyId: masterKeyId() },
    });
    await recordEventIn(db, { type: "proof.key.created", payload: { keyId: pair.keyId } });
    return toMeta(row);
  });
}

/** Return the tenant's active key, creating one on first use. */
export async function ensureActiveKey(
  ctx: TenantContext & { principal?: Principal },
): Promise<SigningKeyMeta> {
  const existing = await getActiveKey(ctx);
  if (existing) return existing;
  return createKey(ctx);
}

/**
 * Rotate: retire the current active key (kept for verification) and create a new
 * active key. Both halves happen in one transaction.
 */
export async function rotateKey(
  ctx: TenantContext & { principal?: Principal },
): Promise<{ retired: SigningKeyMeta | null; active: SigningKeyMeta }> {
  // Ensure there is something to rotate from; first rotation just creates a key.
  await ensureActiveKey(ctx);

  const pair = generateSigningKey();
  const publicPem = exportPublicKeyPem(pair.publicKey);
  const wrapped = wrapPrivateKey(exportPrivateKeyPem(pair.privateKey));

  return withControlPlane(ctx, async (db) => {
    const retiredRow = await db.maybeOne<KeyRow>(
      `UPDATE signing_keys SET status = 'retired', retired_at = now()
       WHERE org_id = $1 AND status = 'active'
       RETURNING ${KEY_COLS}`,
      [ctx.orgId],
    );
    const activeRow = await db.one<KeyRow>(
      `INSERT INTO signing_keys (id, org_id, alg, public_key_pem, status)
       VALUES ($1, $2, 'ed25519', $3, 'active')
       RETURNING ${KEY_COLS}`,
      [pair.keyId, ctx.orgId, publicPem],
    );
    await db.query(
      `INSERT INTO signing_key_secrets (key_id, private_key_enc, master_key_id)
       VALUES ($1, $2, $3)`,
      [pair.keyId, wrapped.ciphertext, wrapped.masterKeyId],
    );
    await appendAuditIn(db, {
      actor: auditActor(ctx.principal),
      action: "proof.key.rotate",
      resourceType: "signing_key",
      resourceId: pair.keyId,
      outcome: "success",
      metadata: { retiredKeyId: retiredRow?.id ?? null },
    });
    await recordEventIn(db, {
      type: "proof.key.rotated",
      payload: { newKeyId: pair.keyId, retiredKeyId: retiredRow?.id ?? null },
    });
    return { retired: retiredRow ? toMeta(retiredRow) : null, active: toMeta(activeRow) };
  });
}

/** Revoke a key. Its records will be flagged untrusted on verification. */
export async function revokeKey(
  ctx: TenantContext & { principal?: Principal },
  keyId: string,
): Promise<SigningKeyMeta | null> {
  return withControlPlane(ctx, async (db) => {
    const row = await db.maybeOne<KeyRow>(
      `UPDATE signing_keys SET status = 'revoked', revoked_at = now()
       WHERE org_id = $1 AND id = $2
       RETURNING ${KEY_COLS}`,
      [ctx.orgId, keyId],
    );
    if (!row) return null;
    await appendAuditIn(db, {
      actor: auditActor(ctx.principal),
      action: "proof.key.revoke",
      resourceType: "signing_key",
      resourceId: keyId,
      outcome: "success",
    });
    await recordEventIn(db, { type: "proof.key.revoked", payload: { keyId } });
    return toMeta(row);
  });
}

/**
 * Build a verification KeyRing from ALL of the tenant's keys (active, retired and
 * revoked), so any record ever signed by the tenant can be checked. Trust status
 * (e.g. a revoked key) is reported separately by `verifyEvidence`.
 */
export async function getKeyRing(ctx: TenantContext): Promise<KeyRing> {
  const keys = await listKeys(ctx);
  const ring = new KeyRing();
  for (const k of keys) ring.addPem(k.id, k.publicKeyPem);
  return ring;
}

export interface ActiveSigner {
  keyId: string;
  privateKey: KeyObject;
}

/**
 * Load the tenant's active signing key as a usable private KeyObject. Reads the
 * wrapped secret via the control plane and unwraps it in-process. The returned
 * KeyObject stays on the server and is never serialised to a caller.
 */
export async function getActiveSigner(
  ctx: TenantContext & { principal?: Principal },
): Promise<ActiveSigner> {
  const active = await ensureActiveKey(ctx);
  const enc = await withControlPlane(ctx, async (db) => {
    const row = await db.one<{ private_key_enc: string }>(
      `SELECT s.private_key_enc
       FROM signing_key_secrets s
       JOIN signing_keys k ON k.id = s.key_id
       WHERE k.org_id = $1 AND k.id = $2`,
      [ctx.orgId, active.id],
    );
    return row.private_key_enc;
  });
  const pem = unwrapPrivateKey(enc);
  return { keyId: active.id, privateKey: importPrivateKeyPem(pem) };
}
