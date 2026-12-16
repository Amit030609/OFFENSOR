import type { ReactNode } from "react";
import { useAuth } from "../auth.js";
import { useHashRoute, navigate } from "../router.js";

interface NavItem { to: string; label: string; icon: string; }

const NAV: { section: string; items: NavItem[] }[] = [
  {
    section: "Evidence",
    items: [
      { to: "#/", label: "Overview", icon: "◎" },
      { to: "#/evidence", label: "Repository", icon: "▤" },
      { to: "#/score", label: "Offensor Score", icon: "◈" },
      { to: "#/mapping", label: "Control mapping", icon: "⊞" },
    ],
  },
  {
    section: "Trust",
    items: [
      { to: "#/exports", label: "Export centre", icon: "⇩" },
      { to: "#/keys", label: "Signing keys", icon: "⚿" },
    ],
  },
];

function isActive(to: string, hash: string): boolean {
  const path = (hash || "#/").replace(/^#/, "");
  const target = to.replace(/^#/, "");
  if (target === "/") return path === "/" || path === "";
  return path === target || path.startsWith(target + "/");
}

export function Shell({ children }: { children: ReactNode }) {
  const { session, logout } = useAuth();
  const hash = useHashRoute();

  return (
    <div className="ofs-root ofs-shell">
      <nav className="ofs-nav" aria-label="Primary">
        <a className="ofs-nav__brand" href="#/" style={{ textDecoration: "none", color: "inherit" }}>
          <img src="/offensor-mark.svg" alt="" className="proof-login__brandmark-light" />
          <span className="ofs-nav__wordmark">Offensor <span className="ofs-muted" style={{ color: "#8b919c" }}>Proof</span></span>
        </a>

        {NAV.map((group) => (
          <div key={group.section}>
            <div className="ofs-nav__section">{group.section}</div>
            {group.items.map((item) => (
              <a
                key={item.to}
                href={item.to}
                className={`ofs-nav__link ${isActive(item.to, hash) ? "is-active" : ""}`}
                aria-current={isActive(item.to, hash) ? "page" : undefined}
              >
                <span aria-hidden style={{ width: 18, textAlign: "center" }}>{item.icon}</span>
                {item.label}
              </a>
            ))}
          </div>
        ))}

        <div className="ofs-nav__spacer" />
        <div className="ofs-nav__foot">
          <div style={{ color: "#cfd3da", fontWeight: 500 }}>{session?.userId ? session.userId.replace(/^usr_/, "").slice(0, 10) : "—"}</div>
          <div style={{ marginBottom: 8 }}>{session?.role} · {session?.orgId?.replace(/^org_/, "").slice(0, 8)}</div>
          <button type="button" className="ofs-btn ofs-btn--ghost ofs-btn--sm" style={{ color: "#cfd3da", borderColor: "rgba(255,255,255,0.2)" }} onClick={() => void logout()}>
            Sign out
          </button>
        </div>
      </nav>

      <main className="ofs-main">
        <div className="proof-main">{children}</div>
      </main>
    </div>
  );
}

export function PageHeader({ eyebrow, title, sub, actions }: { eyebrow?: string; title: string; sub?: string; actions?: ReactNode }) {
  return (
    <header className="proof-header">
      <div>
        {eyebrow ? <div className="ofs-eyebrow">{eyebrow}</div> : null}
        <h1 className="ofs-h1" style={{ marginTop: eyebrow ? 6 : 0 }}>{title}</h1>
        {sub ? <p className="ofs-muted proof-header__sub">{sub}</p> : null}
      </div>
      {actions ? <div className="ofs-row">{actions}</div> : null}
    </header>
  );
}

export function goto(to: string) { navigate(to); }
