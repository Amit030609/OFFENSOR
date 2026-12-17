/**
 * HTTP server pipeline: body parsing, routing, authentication middleware,
 * handler dispatch, and uniform error mapping. PlatformErrors become their
 * declared status + machine code; anything else is a logged 500 that never
 * leaks internals to the client.
 */

import { createServer, type Server, type IncomingMessage, type ServerResponse } from "node:http";
import { randomUUID } from "node:crypto";
import { isPlatformError, UnauthenticatedError } from "@offensor/platform-core";
import { createLogger, metrics as defaultMetrics, statusClass, type Logger, type MetricsRegistry } from "@offensor/observability";
import type { AuthContext, JsonResponse, RequestContext } from "../context.js";
import type { Router } from "./router.js";

export interface ServerDeps {
  router: Router;
  /** Resolve a bearer token to an auth context, or null if invalid. */
  resolveAuth: (token: string) => Promise<AuthContext | null>;
  /** Structured logger; defaults to a JSON stdout logger. */
  logger?: Logger;
  /** Metrics registry; defaults to the process-wide registry. */
  metrics?: MetricsRegistry;
}

const HTTP_REQUESTS = "http_requests_total";
const HTTP_DURATION = "http_request_duration_ms";
const HTTP_ERRORS = "http_errors_total";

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
  // A string body is sent verbatim (e.g. Prometheus text); the route supplies
  // its own content-type. Everything else is JSON-encoded.
  const isRaw = typeof out.body === "string";
  const payload = isRaw ? (out.body as string) : JSON.stringify(out.body ?? null);
  res.writeHead(out.status, {
    "content-type": "application/json; charset=utf-8",
    // Baseline security response headers for a JSON API. HSTS/CSP are set at the
    // TLS-terminating edge in production (documented in the deployment guide).
    "x-content-type-options": "nosniff",
    "x-frame-options": "DENY",
    "referrer-policy": "no-referrer",
    ...out.headers,
    "x-request-id": requestId,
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
  const logger = deps.logger ?? createLogger();
  const metrics = deps.metrics ?? defaultMetrics;
  return createServer((req, res) => {
    void handle(req, res, deps, logger, metrics);
  });
}

async function handle(
  req: IncomingMessage,
  res: ServerResponse,
  deps: ServerDeps,
  logger: Logger,
  metrics: MetricsRegistry,
): Promise<void> {
  const requestId = randomUUID();
  const method = req.method ?? "GET";
  const url = new URL(req.url ?? "/", "http://localhost");
  const path = url.pathname;
  const start = performance.now();
  // Child logger carries the correlation id onto every line for this request.
  const reqLog = logger.child({ requestId });

  // Route TEMPLATE (never the raw path) keeps metric/label cardinality bounded
  // and prevents ids or user input from leaking into a series name.
  let routeLabel = "unmatched";
  let status = 500;

  try {
    const match = deps.router.match(method, path);
    if (!match) {
      status = deps.router.hasPath(path) ? 405 : 404;
      send(res, { status, body: { error: { code: status === 405 ? "method_not_allowed" : "not_found", message: status === 405 ? "method not allowed" : "not found" } } }, requestId);
      return;
    }
    routeLabel = match.route.pattern;

    // Parse body for methods that carry one.
    let body: unknown = undefined;
    if (method === "POST" || method === "PUT" || method === "PATCH") {
      const raw = await readBody(req);
      if (raw.length > 0) {
        try {
          body = JSON.parse(raw.toString("utf8"));
        } catch {
          status = 400;
          send(res, { status, body: { error: { code: "validation_failed", message: "invalid JSON body" } } }, requestId);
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
      log: reqLog,
    };

    if (match.route.requireAuth) {
      const token = bearer(req.headers["authorization"]);
      const auth = token ? await deps.resolveAuth(token) : null;
      if (!auth) throw new UnauthenticatedError();
      ctx.auth = auth;
      // Bind tenant to the request logger once known (orgId is not sensitive).
      ctx.log = reqLog.child({ orgId: auth.orgId, role: auth.role });
    }

    const out = await match.route.handler(ctx);
    status = out.status;
    send(res, out, requestId);
  } catch (err) {
    if (isPlatformError(err)) {
      status = err.status;
      // Expected, typed errors (401/403/404/422…) are not server faults; log at
      // info without the stack so the access log still reflects the outcome.
      send(res, { status, body: { error: err.toJSON() } }, requestId);
      return;
    }
    status = 500;
    metrics.inc(HTTP_ERRORS, { route: routeLabel });
    reqLog.error("unhandled request error", { route: routeLabel, method, err });
    send(res, { status, body: { error: { code: "internal", message: "internal error" } } }, requestId);
  } finally {
    const durationMs = performance.now() - start;
    const cls = statusClass(status);
    metrics.inc(HTTP_REQUESTS, { method, route: routeLabel, status: cls });
    metrics.observe(HTTP_DURATION, durationMs, { method, route: routeLabel });
    // One structured access line per request. Health checks are logged at debug
    // to avoid flooding the log with probe traffic.
    const level = status >= 500 ? "error" : status >= 400 ? "warn" : "info";
    const line = { method, route: routeLabel, status, durationMs: Math.round(durationMs) };
    if (routeLabel === "/health" || routeLabel === "/health/ready") reqLog.debug("request", line);
    else reqLog[level]("request", line);
  }
}
