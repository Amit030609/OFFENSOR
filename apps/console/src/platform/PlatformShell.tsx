import type { ReactNode } from "react";
import { useHashRoute } from "../router.js";
import { usePlatformAuth } from "./platformAuth.js";

const NAV = [
  { to: "#/platform/dashboard", label: "Overview", icon: "◉" },
  { to: "#/platform/organizations", label: "Organisations", icon: "⬡" },
  { to: "#/platform/audit", label: "Audit log", icon: "▤" },
  { to: "#/platform/modules", label: "Modules", icon: "▦" },
  { to: "#/platform/security", label: "Security", icon: "⚿" },
];

function pathOf(hash: string): string {
  return (hash || "#/").replace(/^#/, "") || "/";
}
function isActive(to: string, hash: string): boolean {
  return pathOf(hash) === to.replace(/^#/, "");
}

export function PlatformShell({ children }: { children: ReactNode }) {
  const hash = useHashRoute();
  const { session, logout } = usePlatformAuth();
  const initials = (session?.displayName ?? "SA").slice(0, 2).toUpperCase();

  return (
    <div className="cx-app">
      <a className="cx-skiplink" href="#main">Skip to content</a>
      <header className="cx-topbar">
        <a className="cx-brand" href="#/platform/dashboard">
          <img src="/offensor-mark.svg" alt="Offensor" />
          <span>Offensor</span>
        </a>
        <nav className="cx-switch" aria-label="Platform">
          <span className="cx-switch__item is-active" aria-current="page">
            <span className="cx-dot" aria-hidden /> Platform administration
          </span>
        </nav>
        <div className="cx-topbar__spacer" />
        <div className="cx-topbar__tools">
          <span className="cx-orgchip" title="Control plane"><span aria-hidden>⬢</span> Super Admin</span>
          <button type="button" className="cx-userchip" onClick={() => void logout()} title="Sign out">
            <span className="cx-avatar" aria-hidden>{initials}</span>
            Sign out
          </button>
        </div>
      </header>

      <div className="cx-body">
        <aside className="cx-sidebar" aria-label="Platform navigation">
          <div className="cx-sidebar__title">Platform</div>
          {NAV.map((item) => (
            <a key={item.to} href={item.to} className={`cx-navlink ${isActive(item.to, hash) ? "is-active" : ""}`} aria-current={isActive(item.to, hash) ? "page" : undefined}>
              <span className="cx-navlink__icon" aria-hidden>{item.icon}</span>
              {item.label}
            </a>
          ))}
        </aside>
        <main className="cx-content" id="main">
          <div className="cx-content__inner">{children}</div>
        </main>
      </div>
    </div>
  );
}
