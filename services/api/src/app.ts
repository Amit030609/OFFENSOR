/**
 * Application assembly: construct the IAM services, build the auth resolver
 * (bearer token -> session -> role -> ABAC subject) and register every route
 * with its authorization and audit behaviour. buildApp() returns the http
 * Server plus the shared services/bus for tests and background workers.
 */

import type { Server } from "node:http";
import {
  ValidationError,
  NotFoundError,
  type OrgId,
  type UserId,
  type Principal,
  tenant,
} from "@offensor/platform-core";
import {
  SessionService,
  AuthService,
  TokenService,
  generateTokenKeys,
  keysFromPrivatePem,
  roleForUserInOrg,
  authorize,
  type Role,
  type Subject,
} from "@offensor/iam";
import {
  createAsset,
  listAssets,
  getAsset,
  updateAsset,
  archiveAsset,
  ASSET_KINDS,
  type AssetKind,
  type AssetClassification,
  type Asset,
} from "@offensor/assets";
import { appendAudit, queryAudit, recordEvent, EventBus } from "@offensor/audit";
import { json, type AuthContext, type RequestContext } from "./context.js";
import { Router } from "./http/router.js";
import { createApiServer } from "./http/server.js";

/** Default clearance ladder by role until per-user clearance is modelled. */
function clearanceForRole(role: Role): AssetClassification {
  switch (role) {
    case "owner":
    case "admin":
      return "restricted";
    case "operator":
      return "confidential";
    case "analyst":
      return "internal";
    case "viewer":
      return "public";
  }
}

export interface AppServices {
  tokens: TokenService;
  sessions: SessionService;
  auth: AuthService;
  bus: EventBus;
}

export interface BuildAppOptions {
  /** PKCS#8 PEM for the session signing key; falls back to env then ephemeral. */
  sessionSigningKeyPem?: string;
}

export function buildServices(options: BuildAppOptions = {}): AppServices {
  const pem = options.sessionSigningKeyPem ?? process.env.OFFENSOR_SESSION_SIGNING_KEY;
  const keys = pem ? keysFromPrivatePem(pem) : generateTokenKeys();
  if (!pem) {
    console.warn("[api] no OFFENSOR_SESSION_SIGNING_KEY set — using an ephemeral key (dev only)");
  }
  const tokens = new TokenService(keys);
  const sessions = new SessionService(tokens);
  const auth = new AuthService(sessions);
  const bus = new EventBus();
  return { tokens, sessions, auth, bus };
}

function subjectFor(userId: UserId, orgId: OrgId, role: Role): Subject {
  return { userId, orgId, roles: [role], attributes: { clearance: clearanceForRole(role) } };
}

async function resolveAuth(services: AppServices, token: string): Promise<AuthContext | null> {
  const resolved = await services.sessions.resolve(token);
  if (!resolved) return null;
  const role = await roleForUserInOrg(resolved.userId, resolved.orgId);
  if (!role) return null; // membership revoked since the session was issued
  const principal: Principal = { kind: "user", id: resolved.userId, label: resolved.userId };
  return {
    principal,
    userId: resolved.userId,
    orgId: resolved.orgId,
    role,
    tenant: tenant(resolved.orgId),
    subject: subjectFor(resolved.userId, resolved.orgId, role),
    sessionId: resolved.sessionId,
  };
}

function asRecord(body: unknown): Record<string, unknown> {
  if (typeof body !== "object" || body === null) throw new ValidationError("expected a JSON object");
  return body as Record<string, unknown>;
}
function reqStr(obj: Record<string, unknown>, key: string): string {
  const v = obj[key];
  if (typeof v !== "string" || v.length === 0) throw new ValidationError(`'${key}' is required`);
  return v;
}

function assetResource(orgId: OrgId, classification?: AssetClassification) {
  return {
    type: "asset" as const,
    attributes: classification ? { orgId, classification } : { orgId },
  };
}
function assetView(a: Asset) {
  return {
    id: a.id,
    kind: a.kind,
    name: a.name,
    identifier: a.identifier,
    classification: a.classification,
    status: a.status,
    workspaceId: a.workspaceId,
    metadata: a.metadata,
    createdAt: a.createdAt,
    updatedAt: a.updatedAt,
  };
}

export function buildRouter(services: AppServices): Router {
  const router = new Router();

  // --- public -------------------------------------------------------------
  router.add({
    method: "GET",
    pattern: "/health",
    handler: () => json(200, { status: "ok", time: new Date().toISOString() }),
  });

  router.add({
    method: "POST",
    pattern: "/auth/login",
    handler: async (ctx) => {
      const b = asRecord(ctx.body);
      const email = reqStr(b, "email");
      const password = reqStr(b, "password");
      const orgId = typeof b.orgId === "string" ? (b.orgId as OrgId) : undefined;
      const result = await services.auth.login({ email, password, ...(orgId ? { orgId } : {}) });
      if (result.kind === "org_selection_required") {
        return json(200, {
          status: "org_selection_required",
          userId: result.userId,
          options: result.options,
        });
      }
      return json(200, {
        status: "authenticated",
        token: result.token,
        userId: result.userId,
        orgId: result.orgId,
        role: result.role,
      });
    },
  });

  // --- authenticated ------------------------------------------------------
  const authed = (handler: (ctx: RequestContext & { auth: AuthContext }) => Promise<ReturnType<typeof json>> | ReturnType<typeof json>) =>
    (ctx: RequestContext) => handler(ctx as RequestContext & { auth: AuthContext });

  router.add({
    method: "POST",
    pattern: "/auth/logout",
    requireAuth: true,
    handler: authed(async (ctx) => {
      await services.sessions.revoke(ctx.auth.sessionId as never);
      return json(200, { ok: true });
    }),
  });

  router.add({
    method: "GET",
    pattern: "/me",
    requireAuth: true,
    handler: authed((ctx) =>
      json(200, {
        userId: ctx.auth.userId,
        orgId: ctx.auth.orgId,
        role: ctx.auth.role,
      }),
    ),
  });

  // --- assets -------------------------------------------------------------
  router.add({
    method: "GET",
    pattern: "/assets",
    requireAuth: true,
    handler: authed(async (ctx) => {
      authorize(ctx.auth.subject, "read", assetResource(ctx.auth.orgId));
      const kind = ctx.query.get("kind") as AssetKind | null;
      const status = ctx.query.get("status");
      const filter: Parameters<typeof listAssets>[1] = {};
      if (kind && (ASSET_KINDS as readonly string[]).includes(kind)) filter.kind = kind;
      if (status === "active" || status === "archived") filter.status = status;
      const assets = await listAssets(ctx.auth.tenant, filter);
      return json(200, { assets: assets.map(assetView) });
    }),
  });

  router.add({
    method: "POST",
    pattern: "/assets",
    requireAuth: true,
    handler: authed(async (ctx) => {
      const b = asRecord(ctx.body);
      const kind = reqStr(b, "kind") as AssetKind;
      if (!(ASSET_KINDS as readonly string[]).includes(kind)) {
        throw new ValidationError(`invalid asset kind: ${kind}`);
      }
      const name = reqStr(b, "name");
      const identifier = reqStr(b, "identifier");
      const classification = (typeof b.classification === "string" ? b.classification : "internal") as AssetClassification;
      authorize(ctx.auth.subject, "create", assetResource(ctx.auth.orgId, classification));
      const asset = await createAsset(ctx.auth.tenant, { kind, name, identifier, classification });
      await appendAudit(ctx.auth.tenant, {
        actor: ctx.auth.principal,
        action: "asset:create",
        resourceType: "asset",
        resourceId: asset.id,
        outcome: "success",
      });
      await recordEvent(ctx.auth.tenant, { type: "asset.created", payload: { id: asset.id, kind } });
      return json(201, { asset: assetView(asset) });
    }),
  });

  router.add({
    method: "GET",
    pattern: "/assets/:id",
    requireAuth: true,
    handler: authed(async (ctx) => {
      const asset = await getAsset(ctx.auth.tenant, ctx.params.id as never);
      if (!asset) throw new NotFoundError("asset not found");
      authorize(ctx.auth.subject, "read", assetResource(ctx.auth.orgId, asset.classification));
      return json(200, { asset: assetView(asset) });
    }),
  });

  router.add({
    method: "PATCH",
    pattern: "/assets/:id",
    requireAuth: true,
    handler: authed(async (ctx) => {
      const existing = await getAsset(ctx.auth.tenant, ctx.params.id as never);
      if (!existing) throw new NotFoundError("asset not found");
      authorize(ctx.auth.subject, "update", assetResource(ctx.auth.orgId, existing.classification));
      const b = asRecord(ctx.body);
      const patch: Parameters<typeof updateAsset>[2] = {};
      if (typeof b.name === "string") patch.name = b.name;
      if (typeof b.classification === "string") patch.classification = b.classification as AssetClassification;
      if (typeof b.metadata === "object" && b.metadata !== null) patch.metadata = b.metadata as Record<string, unknown>;
      const asset = await updateAsset(ctx.auth.tenant, existing.id, patch);
      await appendAudit(ctx.auth.tenant, {
        actor: ctx.auth.principal,
        action: "asset:update",
        resourceType: "asset",
        resourceId: asset.id,
      });
      return json(200, { asset: assetView(asset) });
    }),
  });

  router.add({
    method: "POST",
    pattern: "/assets/:id/archive",
    requireAuth: true,
    handler: authed(async (ctx) => {
      const existing = await getAsset(ctx.auth.tenant, ctx.params.id as never);
      if (!existing) throw new NotFoundError("asset not found");
      authorize(ctx.auth.subject, "update", assetResource(ctx.auth.orgId, existing.classification));
      const asset = await archiveAsset(ctx.auth.tenant, existing.id);
      await appendAudit(ctx.auth.tenant, {
        actor: ctx.auth.principal,
        action: "asset:archive",
        resourceType: "asset",
        resourceId: asset.id,
      });
      return json(200, { asset: assetView(asset) });
    }),
  });

  // --- audit --------------------------------------------------------------
  router.add({
    method: "GET",
    pattern: "/audit",
    requireAuth: true,
    handler: authed(async (ctx) => {
      authorize(ctx.auth.subject, "read", { type: "audit", attributes: { orgId: ctx.auth.orgId } });
      const entries = await queryAudit(ctx.auth.tenant, {});
      return json(200, { entries });
    }),
  });

  return router;
}

export function buildApp(options: BuildAppOptions = {}): { server: Server; services: AppServices } {
  const services = buildServices(options);
  const router = buildRouter(services);
  const server = createApiServer({
    router,
    resolveAuth: (token) => resolveAuth(services, token),
  });
  return { server, services };
}
