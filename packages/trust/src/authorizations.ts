/**
 * Testing-authorisations surface. The Trust Centre does not duplicate scope
 * management — it reads the Engine authorization_scopes (the single source of
 * truth for what testing is authorised) and presents them for governance, with
 * a derived lifecycle state.
 */
import { type TenantContext } from "@offensor/platform-core";
import { listScopes, type Scope } from "@offensor/engine";

export interface AuthorizationView {
  id: string;
  name: string;
  status: Scope["status"];
  domains: string[];
  targets: number;
  allowAiTesting: boolean;
  windowStart?: string;
  windowEnd?: string;
  authorizedBy?: string;
  approvedAt?: string;
  createdAt: string;
}

export interface AuthorizationsSummary {
  authorizations: AuthorizationView[];
  totals: { active: number; draft: number; revoked: number; expired: number };
}

export async function listAuthorizations(ctx: TenantContext): Promise<AuthorizationsSummary> {
  const scopes = await listScopes(ctx);
  const authorizations = scopes.map((s) => ({
    id: s.id,
    name: s.name,
    status: s.status,
    domains: s.domains,
    targets: s.targets.length,
    allowAiTesting: s.allowAiTesting,
    ...(s.windowStart ? { windowStart: s.windowStart } : {}),
    ...(s.windowEnd ? { windowEnd: s.windowEnd } : {}),
    ...(s.authorizedBy ? { authorizedBy: s.authorizedBy } : {}),
    ...(s.approvedAt ? { approvedAt: s.approvedAt } : {}),
    createdAt: s.createdAt,
  }));
  const totals = { active: 0, draft: 0, revoked: 0, expired: 0 };
  for (const a of authorizations) {
    if (a.status in totals) totals[a.status as keyof typeof totals] += 1;
  }
  return { authorizations, totals };
}
