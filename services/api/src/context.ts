/**
 * Request/response types for the API. The gateway is built on Node's http
 * module with a small typed router and middleware chain — no web framework
 * dependency — so the security-critical path (auth, tenant resolution,
 * authorization, audit) is fully explicit and testable.
 */

import type { OrgId, UserId, Principal, TenantContext } from "@offensor/platform-core";
import type { Role, Subject } from "@offensor/iam";
import type { Logger } from "@offensor/observability";

export interface AuthContext {
  principal: Principal;
  orgId: OrgId;
  userId: UserId;
  role: Role;
  tenant: TenantContext;
  /** Prebuilt ABAC subject for authorize(). */
  subject: Subject;
  sessionId: string;
}

export interface RequestContext {
  method: string;
  path: string;
  params: Readonly<Record<string, string>>;
  query: URLSearchParams;
  headers: Readonly<Record<string, string | string[] | undefined>>;
  body: unknown;
  requestId: string;
  /** Request-scoped logger, pre-bound with requestId (and orgId once authed). */
  log: Logger;
  /** Present only on authenticated routes. */
  auth?: AuthContext;
}

export interface JsonResponse {
  status: number;
  body: unknown;
  headers?: Record<string, string>;
}

export type Handler = (ctx: RequestContext) => Promise<JsonResponse> | JsonResponse;

export function json(status: number, body: unknown, headers?: Record<string, string>): JsonResponse {
  return headers ? { status, body, headers } : { status, body };
}

/** An authenticated handler receives a context whose `auth` is guaranteed set. */
export type AuthedHandler = (ctx: RequestContext & { auth: AuthContext }) => Promise<JsonResponse> | JsonResponse;
