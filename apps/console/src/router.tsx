import { useEffect, useState } from "react";

/**
 * Minimal dependency-free hash router. Routes are "#/path" with optional
 * ":param" segments. Keeps the bundle lean and the navigation fully testable.
 */

export interface Route {
  path: string; // e.g. "/evidence/:id"
  render: (params: Record<string, string>) => JSX.Element;
}

export function useHashRoute(): string {
  const [hash, setHash] = useState(() => window.location.hash || "#/");
  useEffect(() => {
    const on = () => setHash(window.location.hash || "#/");
    window.addEventListener("hashchange", on);
    return () => window.removeEventListener("hashchange", on);
  }, []);
  return hash;
}

export function navigate(to: string): void {
  window.location.hash = to.startsWith("#") ? to : `#${to}`;
}

/** The path part of the current hash, with any "?query" stripped (for matching). */
export function hashPath(hash: string): string {
  const p = hash.replace(/^#/, "") || "/";
  const q = p.indexOf("?");
  return q >= 0 ? p.slice(0, q) : p;
}

/** Read a query parameter from the current hash (e.g. #/accept?token=abc). */
export function hashParam(name: string): string | null {
  const h = window.location.hash || "";
  const q = h.indexOf("?");
  if (q < 0) return null;
  return new URLSearchParams(h.slice(q + 1)).get(name);
}

function matchRoute(pattern: string, path: string): Record<string, string> | null {
  const pp = pattern.split("/").filter(Boolean);
  const ap = path.split("/").filter(Boolean);
  if (pp.length !== ap.length) return null;
  const params: Record<string, string> = {};
  for (let i = 0; i < pp.length; i++) {
    const seg = pp[i]!;
    const val = ap[i]!;
    if (seg.startsWith(":")) params[seg.slice(1)] = decodeURIComponent(val);
    else if (seg !== val) return null;
  }
  return params;
}

export function matchFirst(routes: Route[], hash: string): { route: Route; params: Record<string, string> } | null {
  const path = hash.replace(/^#/, "") || "/";
  for (const route of routes) {
    const params = matchRoute(route.path, path);
    if (params) return { route, params };
  }
  return null;
}

export function Link({ to, className, children, ...rest }: { to: string; className?: string; children: React.ReactNode } & React.HTMLAttributes<HTMLAnchorElement>) {
  return (
    <a
      href={to.startsWith("#") ? to : `#${to}`}
      className={className}
      onClick={(e) => {
        // let the browser set the hash; also handle modified clicks normally
        rest.onClick?.(e);
      }}
      {...rest}
    >
      {children}
    </a>
  );
}
