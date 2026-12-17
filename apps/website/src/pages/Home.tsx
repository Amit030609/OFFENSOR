import { Link } from "../site/router.js";
import { Section, Container, Eyebrow, Button, TextLink, Reveal, CtaBand } from "../components/primitives.js";
import { ProductGlyph, Shield, Lock, Layers, Check } from "../components/icons.js";
import { SectionIndex, Reticle, Pull, ApertureMotif, ArchitectureDiagram, EvidenceFlowDiagram } from "../components/figures.js";
import { PRODUCT_GROUPS, productsInGroup, SECURITY_DOMAINS, PRODUCT_BY_KEY } from "../content/products.js";

function Hero() {
  return (
    <section className="hero">
      <ApertureMotif />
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
            <Reticle>
              <div className="panel">
                <div className="panel__bar">
                  <span>proof · evidence record</span>
                  <span className="verify-chip">
                    <span className="dot" /> Verified
                  </span>
                </div>
                <div className="panel__body" style={{ padding: 0 }}>
                  <div className="evidence-card" style={{ border: 0, borderRadius: 0, boxShadow: "none", background: "transparent" }}>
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
                </div>
              </div>
            </Reticle>
            <p style={{ marginTop: 10, fontFamily: "var(--ofs-font-mono)", fontSize: "0.68rem", letterSpacing: "0.08em", color: "#6b7280", textTransform: "uppercase", textAlign: "right" }}>
              Illustrative — representative of a Proof evidence record
            </p>
          </Reveal>
        </div>
      </Container>

      <Container>
        <div className="signalrow" style={{ marginBottom: 8 }}>
          {[
            ["12", " products", "One integrated platform"],
            ["6", " domains", "Authorised assessment coverage"],
            ["Ed25519", "", "Every finding signed"],
            ["RLS", " forced", "Per-tenant isolation"],
          ].map(([k, u, l]) => (
            <div key={l}>
              <div className="k">
                {k}
                <span className="u">{u}</span>
              </div>
              <div className="l">{l}</div>
            </div>
          ))}
        </div>
      </Container>
    </section>
  );
}

function Positioning() {
  return (
    <Section tone="light">
      <SectionIndex n="01" label="Why Offensor" />
      <div className="split" style={{ alignItems: "start" }}>
        <Pull wide>
          Most security tooling produces opinions. Offensor produces <em>evidence</em> — signed, verifiable,
          and mapped to the controls that matter.
        </Pull>
        <div>
          <p className="w-lead">
            Every finding, from any product, becomes a cryptographically signed evidence record. That single
            decision changes everything downstream: validation is continuous, compliance is backed by proof,
            and leadership sees one honest operating picture instead of a wall of disconnected dashboards.
          </p>
          <div className="w-mt-m">
            <TextLink to="/products/proof" accent>
              The evidence backbone
            </TextLink>
          </div>
        </div>
      </div>

      <div className="valuegrid w-mt-l">
        {[
          { n: "01", t: "Prove", x: "Authorised assessment across six domains, every finding signed as verifiable evidence and scored with the transparent Offensor Score.", to: "/products/proof", l: "Evidence backbone" },
          { n: "02", t: "Validate", x: "Continuous validation campaigns, posture trends over time, probabilistic forecasting and honest peer benchmarking — not point-in-time snapshots.", to: "/products/arena", l: "Continuous validation" },
          { n: "03", t: "Govern", x: "Evidence-backed control coverage, authorised scope, assurance documents, sovereign deployment and partner delivery — governance that stands up to scrutiny.", to: "/products/compliance", l: "Governance & compliance" },
        ].map((c, i) => (
          <Reveal key={c.n} delay={i * 80}>
            <div>
              <span className="num">{c.n}</span>
              <h3 className="w-mt-s">{c.t}</h3>
              <p className="w-muted">{c.x}</p>
              <div className="w-mt-m">
                <TextLink to={c.to} accent>
                  {c.l}
                </TextLink>
              </div>
            </div>
          </Reveal>
        ))}
      </div>
    </Section>
  );
}

function Architecture() {
  return (
    <Section tone="dark">
      <SectionIndex n="02" label="Architecture" />
      <div className="split" style={{ alignItems: "end", marginBottom: 32 }}>
        <div>
          <h2 className="w-h2">One system, built on shared foundations.</h2>
          <p className="w-lead w-mt-m">
            Every product shares one identity, tenancy, authorisation model, asset inventory, audit log and
            event bus — and two backbones: Proof for signed evidence and Engine for authorised orchestration.
            That is what makes outcomes provable and the whole picture coherent.
          </p>
        </div>
        <div style={{ textAlign: "left" }}>
          <Button to="/platform" variant="light" arrow>
            How it fits together
          </Button>
        </div>
      </div>
      <Reveal>
        <Reticle>
          <div className="panel">
            <div className="panel__bar">
              <span>platform · architecture</span>
              <span className="panel__dots">
                <i />
                <i />
                <i />
              </span>
            </div>
            <div className="panel__body" style={{ padding: "28px 24px" }}>
              <ArchitectureDiagram />
            </div>
          </div>
        </Reticle>
      </Reveal>
    </Section>
  );
}

function Ecosystem() {
  return (
    <Section tone="light" id="products" className="band">
      <SectionIndex n="03" label="The ecosystem" />
      <div className="w-section-head" style={{ maxWidth: 720 }}>
        <h2 className="w-h2">One platform. Twelve integrated products.</h2>
        <p className="w-lead w-mt-s">
          Shared identity, tenancy, RBAC/ABAC, assets, audit and the evidence and orchestration backbones.
          Each product is production-built — real backend, API, automated tests and a data-connected console.
        </p>
      </div>
      <div className="w-mt-l w-stack" style={{ marginTop: 44 }}>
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
                    <p className="card__kicker">{p.kicker}</p>
                    <div className="card__title">{p.name}</div>
                    <p className="card__body">{p.tagline}</p>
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

function EvidenceBand() {
  return (
    <Section tone="ink">
      <SectionIndex n="04" label="The evidence backbone" />
      <div className="w-section-head" style={{ maxWidth: 680, marginBottom: 32 }}>
        <h2 className="w-h2">Every finding becomes proof.</h2>
        <p className="w-lead w-mt-s">
          A finding from any product is canonicalised, hashed, Ed25519-signed, scored and mapped to controls —
          so what you report can be verified independently, by anyone.
        </p>
      </div>
      <Reveal>
        <Reticle>
          <div className="panel">
            <div className="panel__bar">
              <span>proof · evidence lifecycle</span>
              <span style={{ color: "var(--ofs-iron)" }}>illustrative</span>
            </div>
            <div className="panel__body">
              <EvidenceFlowDiagram />
            </div>
          </div>
        </Reticle>
      </Reveal>
    </Section>
  );
}

function Differentiators() {
  const items = [
    { title: "A signed evidence backbone", body: "Every finding is canonicalised, hashed with SHA-256 and a Merkle tree, and Ed25519-signed. Outcomes are independently verifiable — by you, your auditor, or your customer." },
    { title: "A safety kernel, by design", body: "Engine runs authorised assessments behind explicit authorisation scopes. Live exploitation is gated, not assumed. Trust Centre reads those scopes as the single source of truth." },
    { title: "Multi-tenant without compromise", body: "Per-tenant Row-Level Security is enabled and forced at the database. Partner and MSSP delivery runs inside each customer's own RLS context — no super-tenant, no bypass." },
    { title: "Sovereign-ready", body: "Data residency, in-country and air-gapped deployment and customer-managed keys, with a rendered, reviewable deployment configuration for regulated and government environments." },
    { title: "Honest by construction", body: "No fabricated metrics, no live-activity theatre. Sample data is labelled. Benchmarks are real. Where an integration awaits credentials, the platform says so plainly." },
    { title: "One operating picture", body: "The Command Centre composes a single read-only view across every product — consolidated findings, transparent risk prioritisation and cross-product search, traceable to source." },
  ];
  return (
    <Section tone="light">
      <SectionIndex n="05" label="What makes it different" />
      <div className="w-section-head" style={{ maxWidth: 680, marginBottom: 32 }}>
        <h2 className="w-h2">Engineered for scrutiny.</h2>
        <p className="w-lead w-mt-s">
          Offensor is built for serious enterprise and government engagements — where claims must hold up and
          evidence must verify.
        </p>
      </div>
      <div className="diffs" style={{ gridTemplateColumns: "repeat(3, 1fr)" }}>
        {items.map((it) => (
          <Reveal key={it.title}>
            <div className="diff">
              <div className="diff__t">{it.title}</div>
              <p className="diff__x">{it.body}</p>
            </div>
          </Reveal>
        ))}
      </div>
    </Section>
  );
}

function Domains() {
  return (
    <Section tone="light" className="band">
      <SectionIndex n="06" label="Assessment coverage" />
      <div className="split">
        <div>
          <h2 className="w-h2">Six domains, one orchestration backbone.</h2>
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
    <Section tone="dark">
      <SectionIndex n="07" label="Unified command" />
      <div className="split">
        <div>
          <h2 className="w-h2">{p.name}: the whole platform, at a glance.</h2>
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
      <Architecture />
      <Ecosystem />
      <EvidenceBand />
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
