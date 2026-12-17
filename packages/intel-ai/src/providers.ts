/**
 * Optional model-provider backends, per tenant.
 *
 * The shipped analysis is deterministic and needs no model. A large-language
 * model is an OPTIONAL enhancement used only to re-narrate deterministic
 * findings — never to introduce new facts. A real provider is `not_configured`
 * until an operator connects it (→ `awaiting_credentials`) and provisions an
 * opaque credential handle (→ `configured`). No secret is ever stored here.
 */
import { type Principal, type TenantContext, ValidationError } from "@offensor/platform-core";
import { withTenant } from "@offensor/data";
import { appendAuditIn } from "@offensor/audit";
import { ModelProviderId } from "./ids.js";
import type { ModelProviderDescriptor, ModelProviderView, ProviderStatus } from "./types.js";

type Ctx = TenantContext & { principal?: Principal };

const DESCRIPTORS: Record<string, ModelProviderDescriptor> = {
  anthropic: {
    key: "anthropic", name: "Anthropic Claude", requiresCredentials: true,
    summary: "Re-narrate deterministic briefs with Claude.",
    note: "Requires an Anthropic API key. Used only to rephrase cited findings — never to add facts.",
  },
  openai: {
    key: "openai", name: "OpenAI", requiresCredentials: true,
    summary: "Re-narrate deterministic briefs with an OpenAI model.",
    note: "Requires an OpenAI API key. Used only to rephrase cited findings.",
  },
  azure_openai: {
    key: "azure_openai", name: "Azure OpenAI", requiresCredentials: true,
    summary: "Re-narrate deterministic briefs with Azure OpenAI.",
    note: "Requires an Azure OpenAI endpoint + key. Used only to rephrase cited findings.",
  },
  bedrock: {
    key: "bedrock", name: "Amazon Bedrock", requiresCredentials: true,
    summary: "Re-narrate deterministic briefs with a Bedrock-hosted model.",
    note: "Requires AWS credentials with Bedrock access. Used only to rephrase cited findings.",
  },
  google_vertex: {
    key: "google_vertex", name: "Google Vertex AI", requiresCredentials: true,
    summary: "Re-narrate deterministic briefs with a Vertex AI model.",
    note: "Requires a Google Cloud service account with Vertex AI access. Used only to rephrase cited findings.",
  },
};

interface StateRow { provider_key: string; status: ProviderStatus; credential_ref: string | null; note: string | null }
const COLS = "provider_key, status, credential_ref, note";

function viewFor(key: string, row: StateRow | undefined): ModelProviderView {
  const d = DESCRIPTORS[key]!;
  const status: ProviderStatus = row?.status ?? "not_configured";
  const credentialsProvisioned = Boolean(row?.credential_ref);
  return {
    providerKey: d.key, name: d.name, summary: d.summary,
    requiresCredentials: d.requiresCredentials, note: row?.note ?? d.note,
    status, credentialsProvisioned,
    available: status === "configured" && credentialsProvisioned,
  };
}

export function listModelCatalogue(): ModelProviderDescriptor[] {
  return Object.values(DESCRIPTORS);
}

export async function listModelProviders(ctx: TenantContext): Promise<ModelProviderView[]> {
  return withTenant(ctx, async (db) => {
    const rows = await db.query<StateRow>(`SELECT ${COLS} FROM intel_model_providers`);
    const state = new Map(rows.map((r) => [r.provider_key, r]));
    return Object.keys(DESCRIPTORS).map((k) => viewFor(k, state.get(k)));
  });
}

/** Connect a model provider: recorded as awaiting_credentials until provisioned. */
export async function configureModelProvider(ctx: Ctx, providerKey: string): Promise<ModelProviderView> {
  if (!DESCRIPTORS[providerKey]) throw new ValidationError("unknown model provider", { safeMessage: "unknown model provider" });
  const note = "Connection requested. Used for re-narration only once credentials are provisioned.";
  return withTenant(ctx, async (db) => {
    await db.one<{ id: string }>(
      `INSERT INTO intel_model_providers (id, org_id, provider_key, status, note, created_by)
       VALUES ($1,$2,$3,'awaiting_credentials',$4,$5)
       ON CONFLICT (org_id, provider_key)
       DO UPDATE SET status = 'awaiting_credentials', note = EXCLUDED.note, updated_at = now()
       RETURNING id`,
      [ModelProviderId.generate(), ctx.orgId, providerKey, note, ctx.principal ? String(ctx.principal.id) : null],
    );
    await appendAuditIn(db, {
      actor: ctx.principal ?? { label: "intel-ai" },
      action: "intel.model.configure", resourceType: "intel_model_provider", resourceId: providerKey,
      outcome: "success", metadata: { status: "awaiting_credentials" },
    });
    const row = await db.maybeOne<StateRow>(`SELECT ${COLS} FROM intel_model_providers WHERE provider_key = $1`, [providerKey]);
    return viewFor(providerKey, row ?? undefined);
  });
}

/** Record provisioned credentials (opaque handle only) → configured. */
export async function provisionModelCredentials(ctx: Ctx, providerKey: string, credentialRef: string): Promise<ModelProviderView> {
  if (!DESCRIPTORS[providerKey]) throw new ValidationError("unknown model provider", { safeMessage: "unknown model provider" });
  if (!credentialRef.trim()) throw new ValidationError("credentialRef is required", { safeMessage: "credentialRef is required" });
  if (credentialRef.length > 256) throw new ValidationError("credentialRef too long", { safeMessage: "credentialRef too long" });
  return withTenant(ctx, async (db) => {
    await db.one<{ id: string }>(
      `INSERT INTO intel_model_providers (id, org_id, provider_key, status, credential_ref, note, created_by)
       VALUES ($1,$2,$3,'configured',$4,$5,$6)
       ON CONFLICT (org_id, provider_key)
       DO UPDATE SET status = 'configured', credential_ref = EXCLUDED.credential_ref,
                     note = EXCLUDED.note, updated_at = now()
       RETURNING id`,
      [ModelProviderId.generate(), ctx.orgId, providerKey, credentialRef.trim(),
        "Credentials provisioned; model re-narration available.", ctx.principal ? String(ctx.principal.id) : null],
    );
    await appendAuditIn(db, {
      actor: ctx.principal ?? { label: "intel-ai" },
      action: "intel.model.provision", resourceType: "intel_model_provider", resourceId: providerKey,
      outcome: "success", metadata: { credentialsProvisioned: true },
    });
    const row = await db.maybeOne<StateRow>(`SELECT ${COLS} FROM intel_model_providers WHERE provider_key = $1`, [providerKey]);
    return viewFor(providerKey, row ?? undefined);
  });
}

export async function disableModelProvider(ctx: Ctx, providerKey: string): Promise<void> {
  if (!DESCRIPTORS[providerKey]) throw new ValidationError("unknown model provider", { safeMessage: "unknown model provider" });
  return withTenant(ctx, async (db) => {
    await db.query(`UPDATE intel_model_providers SET status = 'disabled', updated_at = now() WHERE provider_key = $1`, [providerKey]);
    await appendAuditIn(db, {
      actor: ctx.principal ?? { label: "intel-ai" },
      action: "intel.model.disable", resourceType: "intel_model_provider", resourceId: providerKey, outcome: "success", metadata: {},
    });
  });
}

/** The active (configured) model provider for this tenant, or null. */
export async function activeModelProvider(ctx: TenantContext): Promise<ModelProviderView | null> {
  const providers = await listModelProviders(ctx);
  return providers.find((p) => p.available) ?? null;
}
