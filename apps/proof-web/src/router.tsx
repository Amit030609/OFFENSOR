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
