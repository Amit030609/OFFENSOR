/**
 * Discovery orchestration — the "Discover" step of the CTEM lifecycle, and the
 * single point where the authorisation gate is enforced.
 *
 * A discovery run is REFUSED unless the org holds a VERIFIED scope authorisation
 * for the target. This is how the platform guarantees it never scans third-party
 * infrastructure: no verified scope, no discovery. The only source that actually
 * runs here is `simulated_demo`; a real source is accepted into the catalogue
 * but a run against it is refused until it is genuinely connected with
 * credentials (it never reaches `connected` in this codebase).
 */
import { type Principal, type TenantContext, ValidationError, PermissionDeniedError } from "@offensor/platform-core";
import { withTenant } from "@offensor/data";
import { appendAuditIn } from "@offensor/audit";
import { getScope } from "./scopes.js";
import { ensureSource, markSourceRun, SIMULATED_SOURCE_KEY, getDescriptor } from "./sources.js";
import { upsertSurfaceAsset } from "./surface.js";
import { upsertExposure } from "./exposures.js";
import { simulateDomainSurface } from "./providers/simulated.js";

type Ctx = TenantContext & { principal?: Principal };
const actor = (ctx: Ctx): Principal => ctx.principal ?? { kind: "service", id: "exposure", label: "exposure-engine" };

export interface DiscoveryRunInput {
  scopeId: string;
  sourceKey?: string;
}

export interface DiscoveryRunSummary {
  scopeId: string;
  sourceKey: string;
  assetsDiscovered: number;
  assetsSeen: number;
  exposuresFound: number;
  exposuresReturned: number;
  simulated: boolean;
}

export async function runDiscovery(ctx: Ctx, input: DiscoveryRunInput): Promise<DiscoveryRunSummary> {
  const sourceKey = input.sourceKey ?? SIMULATED_SOURCE_KEY;
  const descriptor = getDescriptor(sourceKey);
  if (!descriptor) throw new ValidationError("unknown source", { safeMessage: "unknown discovery source" });

  const scope = await getScope(ctx, input.scopeId);

  // THE AUTHORISATION GATE: no discovery without a verified scope.
  if (scope.verificationStatus !== "verified") {
    // Audit the refusal so attempts to scan unverified targets are accountable.
    await withTenant(ctx, async (db) => {
      await appendAuditIn(db, {
        actor: actor(ctx), action: "exposure.discovery.refused", resourceType: "exposure_scope", resourceId: scope.id,
        outcome: "deny", metadata: { reason: "scope_not_verified", value: scope.value, status: scope.verificationStatus },
      });
    });
    throw new PermissionDeniedError(
      "discovery requires a verified scope authorisation",
    );
  }

  // Only the simulated source runs here. A real source is honest about not being wired.
  if (!descriptor.simulated) {
    await markSourceRun(ctx, sourceKey, "source not connected: real discovery requires licensed credentials and an authorised connector");
    throw new ValidationError(
      `the ${descriptor.name} source is not connected`,
      { safeMessage: `${descriptor.name} requires a licensed, authorised connector before it can run. Use the simulated source to explore the workflow.` },
    );
  }
  if (scope.scopeType !== "domain") {
    throw new ValidationError("simulated discovery supports domain scopes", { safeMessage: "The simulated source discovers domain scopes." });
  }

  await ensureSource(ctx, sourceKey);
  const sim = simulateDomainSurface(scope.value);

  // Persist assets (building the parent→child graph), then exposures.
  const idByValue = new Map<string, string>();
  let assetsDiscovered = 0;
  let assetsSeen = 0;
  for (const a of sim.assets) {
    const parentId = a.parentValue ? idByValue.get(a.parentValue) : undefined;
    const { asset, isNew } = await upsertSurfaceAsset(ctx, {
      kind: a.kind, value: a.value, sourceKey, scopeId: scope.id,
      ...(a.label ? { label: a.label } : {}),
      ...(parentId ? { parentId } : {}),
      attributes: a.attributes, simulated: true,
    });
    idByValue.set(a.value, asset.id);
    if (isNew) assetsDiscovered++; else assetsSeen++;
  }

  let exposuresFound = 0;
  let exposuresReturned = 0;
  for (const e of sim.exposures) {
    const assetId = idByValue.get(e.assetValue);
    if (!assetId) continue;
    const { isNew, returned } = await upsertExposure(ctx, {
      surfaceAssetId: assetId, title: e.title, category: e.category, severity: e.severity,
      confidence: e.confidence, internetExposed: e.internetExposed, kev: e.kev,
      ...(e.cve ? { cve: e.cve } : {}),
      evidence: e.evidence, simulated: true,
    });
    if (isNew) exposuresFound++;
    if (returned) exposuresReturned++;
  }

  await markSourceRun(ctx, sourceKey);
  await withTenant(ctx, async (db) => {
    await appendAuditIn(db, {
      actor: actor(ctx), action: "exposure.discovery.run", resourceType: "exposure_scope", resourceId: scope.id,
      outcome: "success", metadata: { sourceKey, assetsDiscovered, exposuresFound, exposuresReturned, simulated: true },
    });
  });

  return {
    scopeId: scope.id, sourceKey, assetsDiscovered, assetsSeen,
    exposuresFound, exposuresReturned, simulated: true,
  };
}
