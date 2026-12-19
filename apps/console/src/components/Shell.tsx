import type { ReactNode } from "react";
import { useAuth } from "../auth.js";
import { useHashRoute, navigate } from "../router.js";
import { shortId } from "../format.js";

export interface SubNavItem { to: string; label: string; icon: string }
export interface ProductDef {
  key: string;
  label: string;
  to: string;
  available: boolean;
  nav: SubNavItem[];
}

/** The product portfolio in the switcher. Shipped products are available now;
 *  the rest are shown as forthcoming (disabled) so the portfolio is honest. */
export const PRODUCTS: ProductDef[] = [
  {
    key: "command", label: "Command Centre", to: "#/", available: true,
    nav: [
      { to: "#/", label: "Overview", icon: "◉" },
      { to: "#/command/findings", label: "Findings", icon: "▤" },
      { to: "#/command/risk", label: "Risk prioritisation", icon: "◆" },
      { to: "#/command/search", label: "Search", icon: "⚲" },
      { to: "#/command/remediation", label: "Remediation", icon: "✔" },
      { to: "#/command/alerts", label: "Alerts", icon: "⚑" },
    ],
  },
  {
    key: "engine", label: "Engine", to: "#/engine/runs", available: true,
    nav: [
      { to: "#/engine/runs", label: "Assessment runs", icon: "▸" },
      { to: "#/engine/scopes", label: "Authorisation scopes", icon: "◆" },
    ],
  },
  {
    key: "arena", label: "Arena", to: "#/arena/posture", available: true,
    nav: [
      { to: "#/arena/posture", label: "Posture & benchmark", icon: "◈" },
      { to: "#/arena/campaigns", label: "Campaigns", icon: "⚑" },
    ],
  },
  {
    key: "forecast", label: "Forecast", to: "#/forecast", available: true,
    nav: [{ to: "#/forecast", label: "Risk forecast", icon: "◇" }],
  },
  {
    key: "proof", label: "Proof", to: "#/proof/evidence", available: true,
    nav: [
      { to: "#/proof/evidence", label: "Evidence", icon: "▤" },
      { to: "#/proof/score", label: "Offensor Score", icon: "◎" },
    ],
  },
  {
    key: "compliance", label: "Compliance Hub", to: "#/compliance/frameworks", available: true,
    nav: [{ to: "#/compliance/frameworks", label: "Frameworks & controls", icon: "▦" }],
  },
  {
    key: "trust", label: "Trust Centre", to: "#/trust/centre", available: true,
    nav: [{ to: "#/trust/centre", label: "Assurance & governance", icon: "◉" }],
  },
  {
    key: "elite", label: "Elite", to: "#/elite/engagements", available: true,
    nav: [{ to: "#/elite/engagements", label: "Engagements", icon: "◆" }],
  },
  {
    key: "labs", label: "Labs", to: "#/labs/advisories", available: true,
    nav: [{ to: "#/labs/advisories", label: "Advisory library", icon: "✦" }],
  },
  {
    key: "sovereign", label: "Sovereign", to: "#/sovereign", available: true,
    nav: [{ to: "#/sovereign", label: "Residency & deployment", icon: "⬣" }],
  },
  {
    key: "partners", label: "Partners", to: "#/partners", available: true,
    nav: [
      { to: "#/partners", label: "Partner portfolio", icon: "◫" },
      { to: "#/partners/access", label: "Partner access", icon: "⚿" },
    ],
  },
  {
    key: "integrations", label: "Integrations", to: "#/integrations", available: true,
    nav: [
      { to: "#/integrations", label: "Marketplace", icon: "⧉" },
      { to: "#/integrations/findings", label: "Ingested findings", icon: "▤" },
      { to: "#/integrations/jobs", label: "Activity", icon: "▸" },
    ],
  },
  {
    key: "intel", label: "Threat intel", to: "#/intel", available: true,
    nav: [
      { to: "#/intel", label: "Briefs", icon: "⚑" },
      { to: "#/intel/providers", label: "Model providers", icon: "◇" },
    ],
  },
  {
    key: "darkwatch", label: "DarkWatch", to: "#/darkwatch", available: true,
    nav: [
      { to: "#/darkwatch", label: "Exposure dashboard", icon: "◴" },
      { to: "#/darkwatch/monitoring", label: "Monitoring", icon: "◎" },
      { to: "#/darkwatch/intel", label: "Intelligence", icon: "⚑" },
      { to: "#/darkwatch/cases", label: "Cases & response", icon: "⚿" },
    ],
  },
  {
    key: "exposure", label: "Exposure (CTEM)", to: "#/exposure", available: true,
    nav: [
      { to: "#/exposure", label: "Exposure overview", icon: "◎" },
      { to: "#/exposure/scopes", label: "Scopes & sources", icon: "◆" },
      { to: "#/exposure/surface", label: "Surface inventory", icon: "▦" },
      { to: "#/exposure/exposures", label: "Exposures", icon: "⚑" },
    ],
  },
  {
    key: "governance", label: "Governance", to: "#/governance/inventory", available: true,
    nav: [
      { to: "#/governance/inventory", label: "Data inventory", icon: "▦" },
      { to: "#/governance/retention", label: "Retention", icon: "◷" },
      { to: "#/governance/erasure", label: "Tenant erasure", icon: "⊘" },
    ],
  },
  {
    key: "reporting", label: "Reports", to: "#/reporting", available: true,
    nav: [
      { to: "#/reporting", label: "Reports & exports", icon: "▤" },
    ],
  },
];

/** Organisation administration (M8.5). Shown in the switcher only to owners and
 *  admins; the route itself is independently guarded in the screen and on the
 *  server, so this is a convenience gate, not the security boundary. */
export const ADMIN_PRODUCT: ProductDef = {
  key: "admin", label: "Administration", to: "#/admin", available: true,
  nav: [{ to: "#/admin", label: "Organisation & members", icon: "⬡" }],
};

function pathOf(hash: string): string {
  return (hash || "#/").replace(/^#/, "") || "/";
}
function productForHash(hash: string): ProductDef {
  const p = pathOf(hash);
  if (p === "/" || p === "") return PRODUCTS[0]!;
  const seg = p.split("/").filter(Boolean)[0];
  return [...PRODUCTS, ADMIN_PRODUCT].find((x) => x.key === seg) ?? PRODUCTS[0]!;
}
function isActive(to: string, hash: string): boolean {
  return pathOf(hash) === to.replace(/^#/, "");
}

export function Shell({ children }: { children: ReactNode }) {
  const { session, logout } = useAuth();
  const hash = useHashRoute();
  const current = productForHash(hash);
  const initials = (session?.userId ?? "u").replace(/^usr_/, "").slice(0, 2).toUpperCase();
  const canAdmin = session?.role === "owner" || session?.role === "admin";
  const products = canAdmin ? [...PRODUCTS, ADMIN_PRODUCT] : PRODUCTS;

  return (
    <div className="cx-app">
      <a className="cx-skiplink" href="#main">Skip to content</a>
      <header className="cx-topbar">
        <a className="cx-brand" href="#/">
          <img src="/offensor-mark.svg" alt="Offensor" />
          <span>Offensor <span className="cx-brand__sub">Console</span></span>
        </a>
        <nav className="cx-switch" aria-label="Products">
          {products.map((p) => (
            <a
              key={p.key}
              className={`cx-switch__item ${current.key === p.key ? "is-active" : ""}`}
              href={p.available ? p.to : undefined}
              aria-disabled={!p.available}
              aria-current={current.key === p.key ? "page" : undefined}
              title={p.available ? p.label : `${p.label} — coming soon`}
            >
              <span className="cx-dot" aria-hidden /> {p.label}
            </a>
          ))}
        </nav>
        <div className="cx-topbar__spacer" />
        <div className="cx-topbar__tools">
          <button type="button" className="cx-cmdk" onClick={() => navigate("#/command/search")} title="Search across every product">
            <span aria-hidden>⚲</span>
            <span>Search</span>
            <span className="cx-cmdk__spacer" />
            <span className="cx-kbd" aria-hidden>/</span>
          </button>
          <span className="cx-orgchip" title="Organisation">
            <span aria-hidden>⬡</span> {session ? shortId(session.orgId, 8) : "—"}
          </span>
          <a className="cx-userchip" href="#/account/security" title="Account security">
            <span className="cx-avatar" aria-hidden>{initials}</span>
            {session?.role}
          </a>
          <button type="button" className="cx-userchip" onClick={() => void logout()} title="Sign out">
            Sign out
          </button>
        </div>
      </header>

      <div className="cx-body">
        {current.nav.length > 0 ? (
          <aside className="cx-sidebar" aria-label={`${current.label} navigation`}>
            <div className="cx-sidebar__title">{current.label}</div>
            {current.nav.map((item) => (
              <a key={item.to} href={item.to} className={`cx-navlink ${isActive(item.to, hash) ? "is-active" : ""}`} aria-current={isActive(item.to, hash) ? "page" : undefined}>
                <span className="cx-navlink__icon" aria-hidden>{item.icon}</span>
                {item.label}
              </a>
            ))}
          </aside>
        ) : null}
        <main className="cx-content" id="main">
          <div className="cx-content__inner">{children}</div>
        </main>
      </div>
    </div>
  );
}
