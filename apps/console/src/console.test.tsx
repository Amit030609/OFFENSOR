import { describe, it, expect, beforeAll } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { shortId, relTime, pct, titleCase } from "./format.js";
import { Badge, SeverityPill, SeverityBar, ScoreGauge, Sparkline, Empty } from "./components/ui.js";
import { loadSession, saveSession, clearSession, type Session } from "./api.js";
import { PRODUCTS, ADMIN_PRODUCT } from "./components/Shell.js";
import {
  loadPlatformSession,
  savePlatformSession,
  clearPlatformSession,
  type PlatformSession,
} from "./platform/platformClient.js";
import { PlatformModules } from "./platform/screens/Modules.js";
import { hashPath, matchFirst, type Route } from "./router.js";
import { ROUTES, PUBLIC_PATHS } from "./App.js";

describe("format helpers", () => {
  it("shortId strips the prefix and truncates", () => {
    expect(shortId("evr_01ABCDEFGHIJKLMNOP", 6)).toBe("01ABCD…");
    expect(shortId("short")).toBe("short");
  });
  it("relTime handles empty and recent values", () => {
    expect(relTime(null)).toBe("—");
    expect(relTime(new Date().toISOString())).toBe("just now");
  });
  it("pct rounds to whole percent", () => {
    expect(pct(0.3334)).toBe("33%");
    expect(pct(1)).toBe("100%");
  });
  it("titleCase splits on separators", () => {
    expect(titleCase("insufficient_data")).toBe("Insufficient Data");
    expect(titleCase("web_api")).toBe("Web Api");
  });
});

describe("presentational components render data-backed markup", () => {
  it("Badge labels from its kind by default", () => {
    expect(renderToStaticMarkup(<Badge kind="completed" />)).toContain("Completed");
  });
  it("SeverityPill shows the severity", () => {
    const html = renderToStaticMarkup(<SeverityPill severity="critical" />);
    expect(html).toContain("critical");
    expect(html).toContain("ofs-pill--critical");
  });
  it("SeverityBar renders a legend with real counts", () => {
    const html = renderToStaticMarkup(<SeverityBar counts={{ critical: 1, high: 2, medium: 0, low: 0, info: 0 }} />);
    expect(html).toContain("Critical");
    expect(html).toContain(">1<");
    expect(html).toContain(">2<");
  });
  it("ScoreGauge shows the score and grade", () => {
    const html = renderToStaticMarkup(<ScoreGauge score={750} grade="B" />);
    expect(html).toContain("750");
    expect(html).toContain("B");
  });
  it("Sparkline refuses to draw with fewer than two points", () => {
    expect(renderToStaticMarkup(<Sparkline values={[500]} />)).toContain("Not enough history");
    expect(renderToStaticMarkup(<Sparkline values={[400, 500, 600]} />)).toContain("polyline");
  });
  it("Empty state renders an actionable title and hint", () => {
    const html = renderToStaticMarkup(<Empty title="No forecast yet" hint="Generate a forecast." />);
    expect(html).toContain("No forecast yet");
    expect(html).toContain("Generate a forecast.");
  });
});

describe("session persistence", () => {
  beforeAll(() => {
    const store = new Map<string, string>();
    (globalThis as { localStorage?: unknown }).localStorage = {
      getItem: (k: string) => (store.has(k) ? store.get(k)! : null),
      setItem: (k: string, v: string) => void store.set(k, v),
      removeItem: (k: string) => void store.delete(k),
      clear: () => store.clear(),
    };
  });
  it("round-trips a session and clears it", () => {
    expect(loadSession()).toBeNull();
    const s: Session = { token: "t", userId: "usr_1", orgId: "org_1", role: "admin" };
    saveSession(s);
    expect(loadSession()).toEqual(s);
    clearSession();
    expect(loadSession()).toBeNull();
  });
});

describe("exposure (CTEM) nav (M10.5)", () => {
  it("Exposure is part of the base portfolio with its four workflow screens", () => {
    const p = PRODUCTS.find((x) => x.key === "exposure");
    expect(p).toBeTruthy();
    expect(p!.to).toBe("#/exposure");
    expect(p!.nav.map((n) => n.to)).toEqual([
      "#/exposure", "#/exposure/scopes", "#/exposure/surface", "#/exposure/exposures",
    ]);
  });
});

describe("administration nav gating (M8.5)", () => {
  it("Administration is a separate, opt-in product — never part of the base portfolio", () => {
    expect(PRODUCTS.some((p) => p.key === "admin")).toBe(false);
    expect(ADMIN_PRODUCT.key).toBe("admin");
    expect(ADMIN_PRODUCT.to).toBe("#/admin");
    expect(ADMIN_PRODUCT.nav[0]!.to).toBe("#/admin");
  });
  it("the portfolio shown to a manager appends Administration; others see only products", () => {
    const forManager = [...PRODUCTS, ADMIN_PRODUCT];
    const forOther = PRODUCTS;
    expect(forManager.filter((p) => p.key === "admin")).toHaveLength(1);
    expect(forOther.filter((p) => p.key === "admin")).toHaveLength(0);
  });
});

describe("platform (Super Admin) console", () => {
  beforeAll(() => {
    const store = new Map<string, string>();
    (globalThis as { localStorage?: unknown }).localStorage = {
      getItem: (k: string) => (store.has(k) ? store.get(k)! : null),
      setItem: (k: string, v: string) => void store.set(k, v),
      removeItem: (k: string) => void store.delete(k),
      clear: () => store.clear(),
    };
  });

  it("stores its session under a key separate from the tenant session", () => {
    // A platform (Super Admin) session must never be confused with a customer
    // session: distinct storage, distinct bearer token.
    clearSession();
    clearPlatformSession();
    expect(loadPlatformSession()).toBeNull();

    const ps: PlatformSession = {
      token: "ptok",
      adminId: "padm_1",
      email: "founder@example.com",
      displayName: "Founder",
      isFounder: true,
      mfaEnabled: false,
    };
    savePlatformSession(ps);
    expect(loadPlatformSession()).toEqual(ps);

    // Writing a tenant session must not touch the platform session and vice versa.
    const ts: Session = { token: "ttok", userId: "usr_1", orgId: "org_1", role: "admin" };
    saveSession(ts);
    expect(loadPlatformSession()).toEqual(ps);
    expect(loadSession()).toEqual(ts);
    expect(ps.token).not.toEqual(ts.token);

    clearSession();
    expect(loadPlatformSession()).toEqual(ps); // clearing tenant leaves platform intact
    clearPlatformSession();
    expect(loadPlatformSession()).toBeNull();
    saveSession(ts);
    expect(loadSession()).toEqual(ts);
    clearSession();
  });

  it("Modules screen states honestly that entitlements are not yet per-organisation", () => {
    const html = renderToStaticMarkup(<PlatformModules />);
    expect(html).toContain("Product modules");
    expect(html).toContain("entitlement");
  });
});

describe("hash router helpers (OPS-3 customer auth routing)", () => {
  it("hashPath strips the query string so #/accept?token=… matches the /accept route", () => {
    expect(hashPath("#/accept?token=abc123")).toBe("/accept");
    expect(hashPath("#/recover?token=xyz&foo=bar")).toBe("/recover");
    expect(hashPath("#/admin")).toBe("/admin");
    expect(hashPath("")).toBe("/");
    expect(hashPath("#")).toBe("/");
  });
});

describe("customer auth lifecycle routing (OPS-3)", () => {
  it("login, invitation acceptance and recovery are the only public (unauthenticated) paths", () => {
    // A customer must be able to reach exactly these without a session; every
    // other route sits behind the auth gate.
    expect([...PUBLIC_PATHS].sort()).toEqual(["/accept", "/login", "/recover"]);
  });

  it("does NOT expose any platform (Super Admin) path as a public customer route", () => {
    // Customer auth must stay wholly separate from the Super Admin control plane.
    for (const p of PUBLIC_PATHS) {
      expect(p.startsWith("/platform")).toBe(false);
    }
  });

  it("the onboarding and self-service account screens are real, matchable routes", () => {
    const paths = ROUTES.map((r: Route) => r.path);
    expect(paths).toContain("/welcome");
    expect(paths).toContain("/account/security");
    // These are authed routes, so they must NOT be in the public set.
    expect(PUBLIC_PATHS.has("/welcome")).toBe(false);
    expect(PUBLIC_PATHS.has("/account/security")).toBe(false);
  });

  it("matchFirst resolves the onboarding and account routes from their hashes", () => {
    expect(matchFirst(ROUTES, "#/welcome")).toBeTruthy();
    expect(matchFirst(ROUTES, "#/account/security")).toBeTruthy();
    // A query string is stripped before matching by the App, which calls
    // matchFirst with the raw hash only for already-pathed routes; the public
    // screens are handled ahead of matchFirst.
    expect(matchFirst(ROUTES, "#/does-not-exist")).toBeNull();
  });
});
