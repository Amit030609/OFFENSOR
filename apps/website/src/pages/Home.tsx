import type { CSSProperties } from "react";
import { Link } from "../site/router.js";
import { Section, Container, Eyebrow, SectionHead, Button, TextLink, Reveal, CtaBand } from "../components/primitives.js";
import { ProductGlyph, Shield, Lock, Layers, Check } from "../components/icons.js";
import { PRODUCT_GROUPS, productsInGroup, SECURITY_DOMAINS, PRODUCT_BY_KEY } from "../content/products.js";

function Hero() {
  return (
    <section className="hero">
      <Container>
        <div className="hero__inner hero__grid">
          <div>
            <Eyebrow>The provable security platform</Eyebrow>
            <h1 className="w-mt-s">
              Security outcomes you can <span className="accent">prove</span>, not just assert.
            </h1>
            <p className="hero__lead">
              Offensor is one integrated platform for cybersecurity and digital resilience — authorised
              assessment, continuous validation, cryptographically signed evidence, governance, exposure
              monitoring and a unified command centre. Twelve products, one operating picture.
            </p>
            <div className="hero__cta">
              <Button to="/contact" variant="primary" size="lg" arrow>
                Request a demo
              </Button>
              <Button to="/platform" variant="outline" size="lg">
                Explore the platform
              </Button>
            </div>
            <div className="hero__meta">
              <div>
                <Lock size={16} /> Ed25519-signed evidence
              </div>
              <div>
                <Shield size={16} /> Multi-tenant by design
              </div>
              <div>
                <Layers size={16} /> Twelve integrated products
              </div>
            </div>
          </div>

          <Reveal>
            <div className="evidence-card" aria-hidden="true">
              <div className="evidence-card__top">
                <span className="evidence-card__title">
                  <ProductGlyph product="proof" size={18} /> Evidence record
                </span>
                <span className="verify-chip">
                  <span className="dot" /> Verified
                </span>
              </div>
              <div className="evidence-card__row">
                <span className="label">
                  <ProductGlyph product="engine" size={15} /> Source
                </span>
                <span>Engine · Web &amp; API</span>
              </div>
              <div className="evidence-card__row">
                <span className="label">Integrity</span>
                <span className="evidence-card__hash">sha256·merkle ✓</span>
              </div>
              <div className="evidence-card__row">
                <span className="label">Signature</span>
                <span className="evidence-card__hash">ed25519 ✓</span>
              </div>
              <div className="evidence-card__row">
                <span className="label">Offensor Score</span>
                <span className="evidence-card__grade">A · 92</span>
              </div>
              <div className="evidence-card__row">
                <span className="label">Control coverage</span>
                <span>ISO 27001 · A.12 → mapped</span>
              </div>
            </div>
            <p style={{ marginTop: 10, fontFamily: "var(--ofs-font-mono)", fontSize: "0.68rem", letterSpacing: "0.08em", color: "#6b7280", textTransform: "uppercase", textAlign: "right" }}>
              Illustrative — representative of the Proof evidence record
            </p>
          </Reveal>
        </div>
      </Container>

      <Container>
        <div className="trust-strip">
          <div className="trust-strip__inner">
            <span className="trust-strip__label">Built on</span>
            {[
              "Signed evidence backbone",
              "Row-Level-Security isolation",
              "RBAC + ABAC authorisation",
              "Immutable audit",
              "Sovereign-ready deployment",
            ].map((t) => (
              <span key={t} className="trust-strip__item">
                <Check size={15} /> {t}
              </span>
            ))}
          </div>
        </div>
      </Container>
    </section>
  );
}

function Positioning() {
  return (
    <Section tone="light">
      <div className="w-section-head" style={{ maxWidth: 820 }}>
        <Eyebrow>Why Offensor</Eyebrow>
        <h2 className="w-h2 w-mt-s">
          Most security tooling produces opinions. Offensor produces evidence — signed, verifiable and
          mapped to the controls that matter.
        </h2>
        <p className="w-lead w-mt-m">
          Every finding, from any product, becomes a cryptographically signed evidence record. That single
          decision changes everything downstream: validation is continuous, compliance is backed by proof,
          and leadership sees one honest operating picture instead of a wall of disconnected dashboards.
        </p>
      </div>

      <div className="valuegrid w-mt-l">
        <Reveal>
          <div>
            <span className="num">01</span>
            <h3 className="w-mt-s">Prove</h3>
            <p className="w-muted">
              Authorised assessment across six domains, every finding signed as verifiable evidence and scored
              with the transparent Offensor Score.
            </p>
            <div className="w-mt-m">
              <TextLink to="/products/proof" accent>
                Evidence backbone
              </TextLink>
            </div>
          </div>
        </Reveal>
        <Reveal delay={80}>
          <div>
            <span className="num">02</span>
            <h3 className="w-mt-s">Validate</h3>
            <p className="w-muted">
              Continuous validation campaigns, posture trends over time, probabilistic forecasting and honest
              peer benchmarking — not point-in-time snapshots.
            </p>
            <div className="w-mt-m">
              <TextLink to="/products/arena" accent>
                Continuous validation
              </TextLink>
            </div>
          </div>
        </Reveal>
        <Reveal delay={160}>
          <div>
            <span className="num">03</span>
            <h3 className="w-mt-s">Govern</h3>
            <p className="w-muted">
              Evidence-backed control coverage, authorised scope, assurance documents, sovereign deployment and
              partner delivery — governance that stands up to scrutiny.
            </p>
            <div className="w-mt-m">
              <TextLink to="/products/compliance" accent>
                Governance &amp; compliance
              </TextLink>
            </div>
          </div>
        </Reveal>
      </div>
    </Section>
  );
}

function Ecosystem() {
  return (
    <Section tone="light" id="products" tight>
      <SectionHead
        eyebrow="The ecosystem"
        title="One platform. Twelve integrated products."
        lead="Shared identity, tenancy, RBAC/ABAC, assets, audit and the evidence and orchestration backbones. Each product is production-built — real backend, API, automated tests and a data-connected console."
      />
      <div className="w-mt-l w-stack" style={{ "--w-stack-gap": "44px" } as CSSProperties}>
        {PRODUCT_GROUPS.map((group) => (
          <div key={group.key}>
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
                    <p className="card__kicker">{p.kicker}</p>
                    <div className="card__title">{p.name}</div>
                    <p className="card__body">{p.tagline}</p>
                    <span className="card__foot">
                      Learn more
                      <span aria-hidden="true">→</span>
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

function Differentiators() {
  const items = [
    {
      title: "A signed evidence backbone",
      body: "Every finding is canonicalised, hashed with SHA-256 and a Merkle tree, and Ed25519-signed. Outcomes are independently verifiable — by you, your auditor, or your customer.",
    },
    {
      title: "A safety kernel, by design",
      body: "Engine runs authorised assessments behind explicit authorisation scopes. Live exploitation is gated, not assumed. Trust Centre reads those scopes as the single source of truth.",
    },
    {
      title: "Multi-tenant without compromise",
      body: "Per-tenant Row-Level Security is enabled and forced at the database. Partner and MSSP delivery runs inside each customer's own RLS context — there is no super-tenant and no bypass.",
    },
    {
      title: "Sovereign-ready",
      body: "Data residency, in-country and air-gapped deployment and customer-managed keys, with a rendered, reviewable deployment configuration for regulated and government environments.",
    },
    {
      title: "Honest by construction",
      body: "No fabricated metrics, no live-activity theatre. Sample data is labelled. Benchmarks are real. Where an integration awaits credentials, the platform says so plainly.",
    },
    {
      title: "One operating picture",
      body: "The Command Centre composes a single read-only view across every product — consolidated findings, transparent risk prioritisation and cross-product search, traceable to source.",
    },
  ];
  return (
    <Section tone="dark">
      <SectionHead
        eyebrow="What makes it different"
        title="Engineered for scrutiny."
        lead="Offensor is built for serious enterprise and government engagements — where claims must hold up and evidence must verify."
      />
      <div className="w-grid w-grid--3 w-mt-l">
        {items.map((it) => (
          <Reveal key={it.title}>
            <div className="card">
              <div className="card__icon">
                <Check size={20} />
              </div>
              <div className="card__title">{it.title}</div>
              <p className="card__body">{it.body}</p>
            </div>
          </Reveal>
        ))}
      </div>
    </Section>
  );
}

function Domains() {
  return (
    <Section tone="light">
      <div className="split">
        <div>
          <Eyebrow>Assessment coverage</Eyebrow>
          <h2 className="w-h2 w-mt-s">Six domains, one orchestration backbone.</h2>
          <p className="w-lead w-mt-m">
            Engine orchestrates authorised assessment across the modern attack surface and emits every finding
            as signed Proof evidence. Modules ship as read-only safe reference modules; live exploitation is
            scope-gated.
          </p>
          <div className="w-mt-l">
            <Button to="/products/engine" variant="outline" arrow>
              Explore Engine
            </Button>
          </div>
        </div>
        <div className="w-grid" style={{ gap: 12 }}>
          {SECURITY_DOMAINS.map((d) => (
            <div key={d.name} className="feature">
              <span className="feature__dot">
                <Shield size={15} />
              </span>
              <span className="feature__text">
                {d.name}
                <small>{d.blurb}</small>
              </span>
            </div>
          ))}
        </div>
      </div>
    </Section>
  );
}

function CommandHighlight() {
  const p = PRODUCT_BY_KEY.command;
  return (
    <Section tone="ink">
      <div className="split">
        <div>
          <Eyebrow>{p.kicker}</Eyebrow>
          <h2 className="w-h2 w-mt-s">{p.name}: the whole platform, at a glance.</h2>
          <p className="w-lead w-mt-m">{p.summary}</p>
          <div className="w-mt-l">
            <Button to="/products/command" variant="light" arrow>
              See the Command Centre
            </Button>
          </div>
        </div>
        <ul className="prose" style={{ listStyle: "none", padding: 0, display: "grid", gap: 14 }}>
          {p.capabilities.map((c) => (
            <li key={c} className="feature">
              <span className="feature__dot">
                <Check size={15} />
              </span>
              <span className="feature__text">{c}</span>
            </li>
          ))}
        </ul>
      </div>
    </Section>
  );
}

export function Home() {
  return (
    <>
      <Hero />
      <Positioning />
      <Ecosystem />
      <Differentiators />
      <Domains />
      <CommandHighlight />
      <CtaBand
        title="See provable security in a working platform."
        lead="Request a guided demo tailored to your environment — enterprise, government, sovereign or partner delivery."
        primary={{ label: "Request a demo", to: "/contact" }}
        secondary={{ label: "Explore the platform", to: "/platform" }}
      />
    </>
  );
}
