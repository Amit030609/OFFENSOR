/**
 * HTTP server pipeline: body parsing, routing, authentication middleware,
 * handler dispatch, and uniform error mapping. PlatformErrors become their
 * declared status + machine code; anything else is a logged 500 that never
 * leaks internals to the client.
 */

import { createServer, type Server, type IncomingMessage, type ServerResponse } from "node:http";
import { randomUUID } from "node:crypto";
import { isPlatformError, UnauthenticatedError } from "@offensor/platform-core";
import type { AuthContext, JsonResponse, RequestContext } from "../context.js";
import type { Router } from "./router.js";

export interface ServerDeps {
  router: Router;
  /** Resolve a bearer token to an auth context, or null if invalid. */
  resolveAuth: (token: string) => Promise<AuthContext | null>;
  /** Optional structured logger; defaults to console. */
  logError?: (err: unknown, ctx: { requestId: string; path: string }) => void;
}

const MAX_BODY_BYTES = 1_000_000; // 1 MB

function readBody(req: IncomingMessage): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let total = 0;
    req.on("data", (c: Buffer) => {
      total += c.length;
      if (total > MAX_BODY_BYTES) {
        reject(new Error("request body too large"));
        req.destroy();
        return;
      }
      chunks.push(c);
    });
    req.on("end", () => resolve(Buffer.concat(chunks)));
    req.on("error", reject);
  });
}

function send(res: ServerResponse, out: JsonResponse, requestId: string): void {
  const payload = JSON.stringify(out.body ?? null);
  res.writeHead(out.status, {
    "content-type": "application/json; charset=utf-8",
    "x-request-id": requestId,
    ...out.headers,
  });
  res.end(payload);
}

function bearer(header: string | string[] | undefined): string | null {
  const h = Array.isArray(header) ? header[0] : header;
  if (!h) return null;
  const m = /^Bearer\s+(.+)$/i.exec(h.trim());
  return m ? m[1]! : null;
}

export function createApiServer(deps: ServerDeps): Server {
  const logError =
    deps.logError ??
    ((err, c) => console.error(`[api] ${c.requestId} ${c.path}:`, (err as Error)?.message ?? err));

  return createServer((req, res) => {
    void handle(req, res, deps, logError);
  });
}

async function handle(
  req: IncomingMessage,
  res: ServerResponse,
  deps: ServerDeps,
  logError: NonNullable<ServerDeps["logError"]>,
): Promise<void> {
  const requestId = randomUUID();
  const method = req.method ?? "GET";
  const url = new URL(req.url ?? "/", "http://localhost");
  const path = url.pathname;

  try {
    const match = deps.router.match(method, path);
    if (!match) {
      const status = deps.router.hasPath(path) ? 405 : 404;
      send(res, { status, body: { error: { code: status === 405 ? "method_not_allowed" : "not_found", message: status === 405 ? "method not allowed" : "not found" } } }, requestId);
      return;
    }

    // Parse body for methods that carry one.
    let body: unknown = undefined;
    if (method === "POST" || method === "PUT" || method === "PATCH") {
      const raw = await readBody(req);
      if (raw.length > 0) {
        try {
          body = JSON.parse(raw.toString("utf8"));
        } catch {
          send(res, { status: 400, body: { error: { code: "validation_failed", message: "invalid JSON body" } } }, requestId);
          return;
        }
      }
    }

    const ctx: RequestContext = {
      method,
      path,
      params: match.params,
      query: url.searchParams,
      headers: req.headers,
      body,
      requestId,
    };

    if (match.route.requireAuth) {
      const token = bearer(req.headers["authorization"]);
      const auth = token ? await deps.resolveAuth(token) : null;
      if (!auth) throw new UnauthenticatedError();
      ctx.auth = auth;
    }

    const out = await match.route.handler(ctx);
    send(res, out, requestId);
  } catch (err) {
    if (isPlatformError(err)) {
      send(res, { status: err.status, body: { error: err.toJSON() } }, requestId);
      return;
    }
    logError(err, { requestId, path });
    send(res, { status: 500, body: { error: { code: "internal", message: "internal error" } } }, requestId);
  }
}
