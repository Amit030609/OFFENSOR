import { Link } from "../site/router.js";
import { Section, Container, Eyebrow, SectionHead, Button, TextLink, Reveal, CtaBand } from "../components/primitives.js";
import { ProductGlyph, Shield, Lock, Layers, Check, Fingerprint, Grid, Flow, Broadcast } from "../components/icons.js";
import { PRODUCT_GROUPS, productsInGroup, SECURITY_DOMAINS } from "../content/products.js";

function Hero() {
  return (
    <section className="phero">
      <Container>
        <div className="phero__inner">
          <div className="phero__breadcrumb">
            <Link to="/">Home</Link>
            <span aria-hidden="true">/</span>
            <span>Platform</span>
          </div>
          <Eyebrow>The platform</Eyebrow>
          <h1>One integrated platform, not a bag of tools.</h1>
          <p className="phero__lead">
            Offensor is a single system. Every product shares one identity, tenancy, authorisation model,
            asset inventory, audit log and event bus — and two backbones: Proof for signed evidence and Engine
            for authorised orchestration. That is what makes outcomes provable and the whole picture coherent.
          </p>
          <div className="hero__cta">
            <Button to="/contact" variant="primary" size="lg" arrow>
              Request a demo
            </Button>
            <Button href="#products" variant="outline" size="lg">
              See all products
            </Button>
          </div>
        </div>
      </Container>
    </section>
  );
}

function Architecture() {
  const shared = [
    { icon: <Fingerprint size={20} />, t: "Identity & access", d: "One identity model with password hashing, sessions, RBAC and ABAC." },
    { icon: <Grid size={20} />, t: "Multi-tenancy", d: "Per-tenant Row-Level Security, enabled and forced at the database." },
    { icon: <Shield size={20} />, t: "Evidence backbone", d: "Proof signs, stores, verifies and scores every finding as evidence." },
    { icon: <Flow size={20} />, t: "Orchestration backbone", d: "Engine runs authorised assessment behind a safety kernel." },
    { icon: <Layers size={20} />, t: "Assets & audit", d: "A shared asset model and an immutable, append-only audit log." },
    { icon: <Broadcast size={20} />, t: "Events", d: "A common event bus connects products without point-to-point coupling." },
  ];
  return (
    <Section tone="light">
      <SectionHead
        eyebrow="Architecture"
        title="Shared foundations, by design."
        lead="Because everything is built on the same core, data flows cleanly between products and nothing has to be reconciled after the fact."
      />
      <div className="w-grid w-grid--3 w-mt-l">
        {shared.map((s) => (
          <Reveal key={s.t}>
            <div className="card">
              <div className="card__icon">{s.icon}</div>
              <div className="card__title">{s.t}</div>
              <p className="card__body">{s.d}</p>
            </div>
          </Reveal>
        ))}
      </div>
      <div className="note w-mt-l" style={{ maxWidth: 760 }}>
        <strong>How it fits together</strong>
        Proof is the common evidence backbone — every product emits <code style={{ fontFamily: "var(--ofs-font-mono)" }}>offensor.evidence/v1</code> records that Proof signs
        and verifies. Engine is the orchestration backbone. Arena builds on Proof and Engine; Forecast builds on
        Arena and Proof; governance, delivery and exposure products layer on top. The Command Centre reads them
        all.
      </div>
    </Section>
  );
}

function Products() {
  return (
    <Section tone="light" id="products" tight>
      <SectionHead
        eyebrow="The ecosystem"
        title="Twelve products, each production-built."
        lead="Every product below is shipped: a real backend domain, API routes, automated tests and a data-connected console. Status here is kept truthful."
      />
      <div className="w-mt-l w-stack" style={{ marginTop: 40 }}>
        {PRODUCT_GROUPS.map((group) => (
          <div key={group.key} style={{ marginBottom: 40 }}>
            <div className="w-kicker-row" style={{ marginBottom: 18 }}>
              <h3 className="w-h3">{group.label}</h3>
              <span className="w-muted" style={{ fontSize: "0.95rem" }}>
                {group.blurb}
              </span>
            </div>
            <div className="w-grid w-grid--2">
              {productsInGroup(group.key).map((p) => (
                <Reveal key={p.key}>
                  <Link to={`/products/${p.key}`} className="card card--link product-card">
                    <div className="card__icon">
                      <ProductGlyph product={p.key} size={22} />
                    </div>
                    <div className="w-flex" style={{ justifyContent: "space-between", alignItems: "flex-start" }}>
                      <div>
                        <p className="card__kicker">{p.kicker}</p>
                        <div className="card__title">{p.name}</div>
                      </div>
                      <span className="tag tag--shipped">
                        <span className="tag__dot" /> Shipped
                      </span>
                    </div>
                    <p className="card__body">{p.summary}</p>
                    <span className="card__foot">
                      Learn more <span aria-hidden="true">→</span>
                    </span>
                  </Link>
                </Reveal>
              ))}
            </div>
          </div>
        ))}
      </div>
    </Section>
  );
}

function Security() {
  const items = [
    { icon: <Lock size={20} />, t: "Signed, verifiable evidence", d: "SHA-256 + Merkle integrity and Ed25519 signatures; verify independently via CLI or API." },
    { icon: <Shield size={20} />, t: "Tenant isolation, forced", d: "Row-Level Security is enabled and forced; append-only tables are protected by database triggers." },
    { icon: <Check size={20} />, t: "RBAC + ABAC", d: "Role-based and attribute-based authorisation with deny-overrides and default-deny, tested for cross-tenant denial." },
    { icon: <Shield size={20} />, t: "Immutable audit", d: "Every sensitive action is recorded in an append-only audit log with full outcome and metadata." },
  ];
  return (
    <Section tone="dark">
      <div className="split">
        <div>
          <Eyebrow>Security model</Eyebrow>
          <h2 className="w-h2 w-mt-s">Security is the substrate, not a feature.</h2>
          <p className="w-lead w-mt-m">
            The platform is built security-first: isolation, authorisation, cryptographic integrity and audit
            are foundational and tested, not bolted on. Private signing keys never reach the browser.
          </p>
          <div className="w-mt-l">
            <Button to="/products/trust" variant="light" arrow>
              Governance &amp; Trust Centre
            </Button>
          </div>
        </div>
        <div className="w-grid" style={{ gap: 14 }}>
          {items.map((it) => (
            <div key={it.t} className="feature">
              <span className="feature__dot">{it.icon}</span>
              <span className="feature__text">
                {it.t}
                <small>{it.d}</small>
              </span>
            </div>
          ))}
        </div>
      </div>
    </Section>
  );
}

function Domains() {
  return (
    <Section tone="light">
      <SectionHead
        eyebrow="Assessment coverage"
        title="The modern attack surface, covered."
        lead="Engine orchestrates authorised assessment across six domains as read-only safe reference modules; live exploitation is scope-gated behind explicit authorisation."
      />
      <div className="w-grid w-grid--3 w-mt-l">
        {SECURITY_DOMAINS.map((d) => (
          <Reveal key={d.name}>
            <div className="card">
              <div className="card__icon">
                <Shield size={20} />
              </div>
              <div className="card__title">{d.name}</div>
              <p className="card__body">{d.blurb}</p>
            </div>
          </Reveal>
        ))}
      </div>
      <div className="w-mt-l">
        <TextLink to="/products/engine" accent>
          How Engine works
        </TextLink>
      </div>
    </Section>
  );
}

export function Platform() {
  return (
    <>
      <Hero />
      <Architecture />
      <Products />
      <Security />
      <Domains />
      <CtaBand
        title="Bring the whole platform to your environment."
        lead="Enterprise, government, sovereign or partner delivery — we will tailor a walkthrough to your context."
        primary={{ label: "Request a demo", to: "/contact" }}
        secondary={{ label: "Command Centre", to: "/products/command" }}
      />
    </>
  );
}
