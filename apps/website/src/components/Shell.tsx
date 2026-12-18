/**
 * The site shell: a sticky translucent header with a products mega-menu, an
 * accessible mobile navigation, and the footer. Navigation is keyboard-operable
 * (Escape closes menus; outside clicks dismiss) and links only to real pages.
 */
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Link, useLocation } from "../site/router.js";
import { Mark } from "./Brand.js";
import { Caret, Menu, Close } from "./icons.js";
import { Button, Container } from "./primitives.js";
import { PRIMARY_NAV, productMega, footerColumns, SITE, CONSOLE_LOGIN_URL } from "../content/site.js";
import { PRODUCTS } from "../content/products.js";

function Header() {
  const { path } = useLocation();
  const [mega, setMega] = useState(false);
  const [mobile, setMobile] = useState(false);
  const headerRef = useRef<HTMLElement>(null);

  // close menus on route change
  useEffect(() => {
    setMega(false);
    setMobile(false);
  }, [path]);

  // Escape + outside click close the mega menu
  useEffect(() => {
    if (!mega) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setMega(false);
    const onClick = (e: MouseEvent) => {
      if (headerRef.current && !headerRef.current.contains(e.target as Node)) setMega(false);
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("mousedown", onClick);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("mousedown", onClick);
    };
  }, [mega]);

  useEffect(() => {
    document.body.style.overflow = mobile ? "hidden" : "";
    return () => {
      document.body.style.overflow = "";
    };
  }, [mobile]);

  const groups = productMega();

  return (
    <header className="site-header" ref={headerRef}>
      <Container>
        <div className="site-header__bar">
          <Link to="/" className="site-brand" aria-label={`${SITE.name} home`}>
            <Mark className="site-brand__mark" />
            <span>{SITE.name}</span>
          </Link>

          <nav className="site-nav" aria-label="Primary">
            <Link to="/platform" className="site-nav__link">
              Platform
            </Link>
            <button
              className="site-nav__link"
              aria-expanded={mega}
              aria-haspopup="true"
              onClick={() => setMega((v) => !v)}
            >
              Products <Caret />
            </button>
            {PRIMARY_NAV.filter((n) => n.to !== "/platform" && n.to !== "/platform#products").map(
              (n) => (
                <Link key={n.to} to={n.to} className="site-nav__link">
                  {n.label}
                </Link>
              ),
            )}
          </nav>

          <div className="site-header__spacer" />

          <div className="site-header__cta">
            <Button href={CONSOLE_LOGIN_URL} variant="ghost">
              Customer login
            </Button>
            <Button to="/contact" variant="primary" arrow>
              Request a demo
            </Button>
          </div>

          <button
            className="site-burger"
            aria-label={mobile ? "Close menu" : "Open menu"}
            aria-expanded={mobile}
            onClick={() => setMobile((v) => !v)}
          >
            {mobile ? <Close /> : <Menu />}
          </button>
        </div>
      </Container>

      {mega ? (
        <div className="site-mega" role="region" aria-label="Products">
          <Container>
            <div className="site-mega__inner">
              {groups.map(({ group, products }) => (
                <div className="site-mega__col" key={group.key}>
                  <h4>{group.label}</h4>
                  {products.map((p) => (
                    <Link key={p.key} to={`/products/${p.key}`} className="site-mega__item">
                      <strong>{p.name}</strong>
                      <span>{p.tagline}</span>
                    </Link>
                  ))}
                </div>
              ))}
            </div>
          </Container>
        </div>
      ) : null}

      {mobile ? (
        <div className="site-mobile" id="mobile-nav">
          <Link to="/platform" onNavigate={() => setMobile(false)}>
            Platform overview
          </Link>
          <Link to="/solutions" onNavigate={() => setMobile(false)}>
            Solutions
          </Link>
          <Link to="/industries" onNavigate={() => setMobile(false)}>
            Industries
          </Link>
          <Link to="/technology" onNavigate={() => setMobile(false)}>
            Technology
          </Link>
          <Link to="/ai" onNavigate={() => setMobile(false)}>
            AI
          </Link>
          <Link to="/security" onNavigate={() => setMobile(false)}>
            Security &amp; trust
          </Link>
          <Link to="/integrations" onNavigate={() => setMobile(false)}>
            Integrations
          </Link>
          <Link to="/partners" onNavigate={() => setMobile(false)}>
            Partners
          </Link>
          <Link to="/resources" onNavigate={() => setMobile(false)}>
            Resources
          </Link>
          <Link to="/company" onNavigate={() => setMobile(false)}>
            Company
          </Link>
          <h4>Products</h4>
          {PRODUCTS.map((p) => (
            <Link key={p.key} to={`/products/${p.key}`} onNavigate={() => setMobile(false)}>
              {p.name}
            </Link>
          ))}
          <a
            href={CONSOLE_LOGIN_URL}
            rel="noopener"
            className="site-mobile__login"
            onClick={() => setMobile(false)}
          >
            Customer login
          </a>
          <Button to="/contact" variant="primary" arrow>
            Request a demo
          </Button>
        </div>
      ) : null}
    </header>
  );
}

function Footer() {
  const cols = footerColumns();
  return (
    <footer className="site-footer">
      <Container>
        <div className="site-footer__top">
          <div className="site-footer__brand">
            <Link to="/" className="site-brand" aria-label={`${SITE.name} home`}>
              <Mark className="site-brand__mark" />
              <span>{SITE.name}</span>
            </Link>
            <p>{SITE.description}</p>
          </div>
          {cols.map((c) => (
            <div key={c.heading}>
              <h4>{c.heading}</h4>
              <div className="site-footer__links">
                {c.links.map((l) => (
                  <Link key={l.to + l.label} to={l.to}>
                    {l.label}
                  </Link>
                ))}
              </div>
            </div>
          ))}
        </div>
        <div className="site-footer__bottom">
          <span>
            © {new Date().getFullYear()} {SITE.name}. All rights reserved.
          </span>
          <span className="mono">Provable security — evidence, not assertions.</span>
        </div>
      </Container>
    </footer>
  );
}

export function Shell({ children }: { children: ReactNode }) {
  return (
    <>
      <a className="site-skip" href="#main">
        Skip to content
      </a>
      <Header />
      <main id="main">{children}</main>
      <Footer />
    </>
  );
}
