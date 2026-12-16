/**
 * Trust profile — one per organisation. Holds the published trust/assurance
 * information a customer chooses to present (legal name, statement, contact,
 * published flag). Upsert-only; RLS-isolated per tenant.
 */
import { type Principal, type TenantContext } from "@offensor/platform-core";
import { withTenant } from "@offensor/data";
import { appendAuditIn } from "@offensor/audit";

export interface TrustProfile {
  orgId: string;
  legalName?: string;
  statement?: string;
  contactEmail?: string;
  published: boolean;
  updatedBy?: string;
  updatedAt: string;
}

interface Row {
  org_id: string; legal_name: string | null; statement: string | null;
  contact_email: string | null; published: boolean; updated_by: string | null; updated_at: string;
}
const COLS = `org_id, legal_name, statement, contact_email, published, updated_by, updated_at`;
function toProfile(r: Row): TrustProfile {
  return {
    orgId: r.org_id,
    ...(r.legal_name ? { legalName: r.legal_name } : {}),
    ...(r.statement ? { statement: r.statement } : {}),
    ...(r.contact_email ? { contactEmail: r.contact_email } : {}),
    published: r.published,
    ...(r.updated_by ? { updatedBy: r.updated_by } : {}),
    updatedAt: r.updated_at,
  };
}

type Ctx = TenantContext & { principal?: Principal };

export async function getTrustProfile(ctx: TenantContext): Promise<TrustProfile | null> {
  return withTenant(ctx, async (db) => {
    const row = await db.maybeOne<Row>(`SELECT ${COLS} FROM trust_profiles WHERE org_id = $1`, [ctx.orgId]);
    return row ? toProfile(row) : null;
  });
}

export interface ProfileInput {
  legalName?: string;
  statement?: string;
  contactEmail?: string;
  published?: boolean;
}

export async function upsertTrustProfile(ctx: Ctx, input: ProfileInput): Promise<TrustProfile> {
  return withTenant(ctx, async (db) => {
    const row = await db.one<Row>(
      `INSERT INTO trust_profiles (org_id, legal_name, statement, contact_email, published, updated_by, updated_at)
       VALUES ($1,$2,$3,$4,$5,$6, now())
       ON CONFLICT (org_id) DO UPDATE SET
         legal_name = EXCLUDED.legal_name,
         statement = EXCLUDED.statement,
         contact_email = EXCLUDED.contact_email,
         published = EXCLUDED.published,
         updated_by = EXCLUDED.updated_by,
         updated_at = now()
       RETURNING ${COLS}`,
      [
        ctx.orgId, input.legalName ?? null, input.statement ?? null,
        input.contactEmail ?? null, input.published ?? false,
        ctx.principal ? String(ctx.principal.id) : null,
      ],
    );
    await appendAuditIn(db, {
      actor: ctx.principal ?? { label: "trust" },
      action: "trust.profile.update",
      resourceType: "trust_profile",
      resourceId: ctx.orgId,
      outcome: "success",
      metadata: { published: input.published ?? false },
    });
    return toProfile(row);
  });
}
