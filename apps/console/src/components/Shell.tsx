import { useState, type ReactNode } from "react";
import { useAuth } from "../auth.js";
import { useHashRoute, navigate } from "../router.js";
import { useAsync } from "../hooks.js";
import { api } from "../api.js";
import { shortId } from "../format.js";
import { AiAssistant } from "./assistant.js";

/** A representative glyph per product for the vertical command rail. */
export const PRODUCT_ICON: Record<string, string> = {
  command: "◎", engine: "▸", arena: "◈", forecast: "◇", proof: "▤",
  compliance: "▦", trust: "◉", elite: "◆", labs: "✦", sovereign: "⬣",
  partners: "◫", integrations: "⧉", intel: "⚑", darkwatch: "◴",
  exposure: "⬡", governance: "⊘", reporting: "▦", admin: "⬡",
};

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
  const [aiOpen, setAiOpen] = useState(false);

  // Live unread-alert count for the command-bar bell (tolerant: never blocks UI).
  const notifs = useAsync(() => api.commandNotifications(true).catch(() => null), []);
  const unread = notifs.data?.notifications.unread ?? 0;

  const hasSub = current.nav.length > 0;

  return (
    <div className="cx-env">
      <a className="cx-skiplink" href="#main">Skip to content</a>
      <div className={`cx-shell${hasSub ? "" : " cx-shell--flat"}`}>
        {/* ---- Product rail ---- */}
        <nav className="cx-rail" aria-label="Products">
          <a className="cx-rail__brand" href="#/" title="Offensor Command Centre">
            <img src="/offensor-mark.svg" alt="Offensor" />
          </a>
          <div className="cx-rail__scroll">
            {products.map((p) => (
              <a
                key={p.key}
                className={`cx-rail__item ${current.key === p.key ? "is-active" : ""}`}
                href={p.available ? p.to : undefined}
                aria-disabled={!p.available}
                aria-current={current.key === p.key ? "page" : undefined}
              >
                <span aria-hidden>{PRODUCT_ICON[p.key] ?? "◻"}</span>
                <span className="cx-rail__tip">{p.label}{p.available ? "" : " — coming soon"}</span>
              </a>
            ))}
          </div>
        </nav>

        {/* ---- Command bar ---- */}
        <header className="cx-cmdbar">
          <div className="cx-cmdbar__ctx">
            <span className="cx-cmdbar__eyebrow">{current.key === "command" ? "Command Centre" : "OFFENSOR"}</span>
            <span className="cx-cmdbar__title">{current.label}</span>
          </div>
          {/* mobile product switcher */}
          <div className="cx-mobilebar">
            <select
              aria-label="Switch product"
              value={current.key}
              onChange={(e) => { const p = products.find((x) => x.key === e.target.value); if (p?.available) navigate(p.to); }}
              className="ofs-select"
              style={{ padding: "6px 10px" }}
            >
              {products.filter((p) => p.available).map((p) => <option key={p.key} value={p.key}>{p.label}</option>)}
            </select>
          </div>
          <div className="cx-cmdbar__spacer" />
          <button type="button" className="cx-search" onClick={() => navigate("#/command/search")} title="Search across every product">
            <span aria-hidden>⚲</span>
            <span>Search intelligence…</span>
            <span className="cx-search__spacer" />
            <span className="cx-kbd" aria-hidden>/</span>
          </button>
          <button type="button" className="cx-tool cx-tool--ai" onClick={() => setAiOpen(true)} title="OFFENSOR Intelligence assistant" aria-label="Open intelligence assistant">
            <span aria-hidden>✦</span>
          </button>
          <a className="cx-tool" href="#/command/alerts" title="Alerts" aria-label={`Alerts${unread > 0 ? `, ${unread} unread` : ""}`}>
            <span aria-hidden>⚑</span>
            {unread > 0 ? <span className="cx-tool__badge">{unread > 99 ? "99+" : unread}</span> : null}
          </a>
          <span className="cx-orgtag" title="Organisation">
            <span aria-hidden>⬡</span> {session ? shortId(session.orgId, 8) : "—"}
          </span>
          <a className="cx-userbtn" href="#/account/security" title="Account & security">
            <span className="cx-avatar" aria-hidden>{initials}</span>
            <span>{session?.role}</span>
          </a>
          <button type="button" className="cx-tool" onClick={() => void logout()} title="Sign out" aria-label="Sign out">
            <span aria-hidden>⏻</span>
          </button>
        </header>

        {/* ---- Secondary sub-nav ---- */}
        {hasSub ? (
          <aside className="cx-subnav" aria-label={`${current.label} navigation`}>
            <div className="cx-subnav__title">{current.label}</div>
            {current.nav.map((item) => (
              <a key={item.to} href={item.to} className={`cx-subnav__link ${isActive(item.to, hash) ? "is-active" : ""}`} aria-current={isActive(item.to, hash) ? "page" : undefined}>
                <span className="cx-subnav__ico" aria-hidden>{item.icon}</span>
                {item.label}
              </a>
            ))}
          </aside>
        ) : null}

        {/* ---- Stage ---- */}
        <main className="cx-stage" id="main">
          <div className="cx-stage__inner">{children}</div>
        </main>
      </div>

      {aiOpen ? <AiAssistant onClose={() => setAiOpen(false)} /> : null}
    </div>
  );
}
