/**
 * Tiny path router with `:param` segments. Routes are matched by method then by
 * path; the first match wins. No regex surprises, no dependency.
 */

import type { Handler } from "../context.js";

export interface RouteDef {
  method: string;
  /** e.g. "/assets/:id" */
  pattern: string;
  handler: Handler;
  /** When true, the auth middleware must populate ctx.auth or the request is 401. */
  requireAuth?: boolean;
}

interface CompiledRoute extends RouteDef {
  segments: string[];
}

export interface MatchResult {
  route: CompiledRoute;
  params: Record<string, string>;
}

export class Router {
  readonly #routes: CompiledRoute[] = [];

  add(route: RouteDef): this {
    this.#routes.push({ ...route, segments: splitPath(route.pattern) });
    return this;
  }

  match(method: string, path: string): MatchResult | null {
    const pathSegs = splitPath(path);
    for (const route of this.#routes) {
      if (route.method !== method) continue;
      if (route.segments.length !== pathSegs.length) continue;
      const params: Record<string, string> = {};
      let ok = true;
      for (let i = 0; i < route.segments.length; i++) {
        const r = route.segments[i]!;
        const p = pathSegs[i]!;
        if (r.startsWith(":")) {
          params[r.slice(1)] = decodeURIComponent(p);
        } else if (r !== p) {
          ok = false;
          break;
        }
      }
      if (ok) return { route, params };
    }
    return null;
  }

  /** Does any route exist for this path (any method)? For 405 vs 404. */
  hasPath(path: string): boolean {
    const pathSegs = splitPath(path);
    return this.#routes.some((route) => {
      if (route.segments.length !== pathSegs.length) return false;
      return route.segments.every((r, i) => r.startsWith(":") || r === pathSegs[i]);
    });
  }
}

function splitPath(path: string): string[] {
  const clean = path.split("?")[0]!.replace(/\/+$/, "");
  const trimmed = clean.startsWith("/") ? clean.slice(1) : clean;
  return trimmed === "" ? [""] : trimmed.split("/");
}
