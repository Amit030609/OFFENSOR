import { Link } from "../site/router.js";
import { Section, Container, Button, CtaBand, TextLink } from "../components/primitives.js";
import { SectionIndex, Reticle, Pull } from "../components/figures.js";

/** Every resource links to something that actually exists on this site. */
const GUIDES: { t: string; d: string; to: string }[] = [
  { t: "How the platform fits together", d: "The shared foundations, two backbones and one gateway that make Offensor one system rather than a bundle.", to: "/platform" },
  { t: "The architecture, in depth", d: "Forced tenant isolation, RBAC/ABAC, signed evidence, the safety kernel and immutable audit — the technical case.", to: "/technology" },
  { t: "How evidence is signed and verified", d: "The offensor.evidence/v1 model: SHA-256 + Merkle integrity, Ed25519 signatures, verifiable independently.", to: "/technology" },
  { t: "How Offensor treats AI", d: "AI as a scope-gated assessment surface and as a disciplined internal tool — with an explicit boundary of what we don't claim.", to: "/ai" },
  { t: "How we secure your data", d: "The controls that protect customer data inside the platform, stated plainly, plus responsible disclosure.", to: "/security" },
  { t: "Choosing a solution by outcome", d: "Continuous validation, provable compliance, exposure management and more — mapped to real products.", to: "/solutions" },
];

export function Resources() {
  return (
    <>
      <section className="phero">
        <Container>
          <div className="phero__inner">
            <div className="phero__breadcrumb">
              <Link to="/">Home</Link>
              <span aria-hidden="true">/</span>
              <span>Resources</span>
            </div>
            <p className="w-eyebrow">Resources</p>
            <h1 style={{ marginTop: 10 }}>Everything you need to evaluate us.</h1>
            <p className="phero__lead">
              No gated whitepapers, no fluff. These are the pages that let a serious buyer understand exactly what
              Offensor is, how it works, and where its honest boundaries are.
            </p>
            <div className="hero__cta">
              <Button to="/contact" variant="primary" size="lg" arrow>
                Request a demo
              </Button>
              <Button to="/platform" variant="outline" size="lg">
                Start with the platform
              </Button>
            </div>
          </div>
        </Container>
      </section>

      {/* Principle */}
      <Section tone="light">
        <SectionIndex n="01" label="Our approach to resources" />
        <Pull wide>
          A resource library should help you make a decision, not harvest your email. We would rather point you at the
          real thing — <em>how the platform actually works</em> — than hand you a brochure.
        </Pull>
      </Section>

      {/* Guides */}
      <Section tone="light" tight className="band">
        <SectionIndex n="02" label="Evaluate the platform" />
        <div className="w-grid w-grid--3 w-mt-l">
          {GUIDES.map((g) => (
            <Link key={g.t} to={g.to} className="card card--link">
              <div className="card__title">{g.t}</div>
              <p className="card__body">{g.d}</p>
              <span className="card__foot">
                Read <span aria-hidden="true">→</span>
              </span>
            </Link>
          ))}
        </div>
      </Section>

      {/* Verify for yourself */}
      <Section tone="dark">
        <SectionIndex n="03" label="Verify it yourself" />
        <div className="split" style={{ alignItems: "center" }}>
          <div>
            <h2 className="w-h2" style={{ maxWidth: "16ch", marginBottom: 18 }}>
              The best resource is proof.
            </h2>
            <p className="w-lead" style={{ color: "#c3c8d0", maxWidth: "46ch" }}>
              Offensor's central claim is that its findings are signed evidence you can verify independently. That is
              not a slogan you have to accept — in a demo, you can check a signed evidence record yourself, via the
              verification CLI or the API.
            </p>
            <div style={{ marginTop: 24 }}>
              <TextLink to="/contact" accent>
                Ask for a verification walkthrough
              </TextLink>
            </div>
          </div>
          <Reticle>
            <div className="panel">
              <div className="panel__bar">
                <span>verify.evidence</span>
                <span className="panel__dots">
                  <i />
                  <i />
                  <i />
                </span>
              </div>
              <div className="panel__body">
                <dl className="specstrip" style={{ gridTemplateColumns: "1fr", gap: 14, borderBlock: 0 }}>
                  <div>
                    <dt>Integrity</dt>
                    <dd>sha256 · merkle ✓</dd>
                  </div>
                  <div>
                    <dt>Signature</dt>
                    <dd>ed25519 ✓</dd>
                  </div>
                  <div>
                    <dt>Verifiable by</dt>
                    <dd>CLI · API · independently</dd>
                  </div>
                </dl>
                <p style={{ fontFamily: "var(--ofs-font-mono)", fontSize: "0.68rem", letterSpacing: "0.08em", textTransform: "uppercase", color: "var(--w-muted-dark, #7d828c)", marginTop: 14 }}>
                  Illustrative — representative of a verification result
                </p>
              </div>
            </div>
          </Reticle>
        </div>
      </Section>

      {/* Honest note */}
      <Section tone="light" tight className="band">
        <div className="note" style={{ maxWidth: 860 }}>
          <strong>An expanding library</strong>
          This is a deliberately honest starting point. A deeper library — documentation, guides and worked examples —
          is expanding, and we'll add resources here as they are genuinely ready rather than list placeholders.
        </div>
      </Section>

      <CtaBand
        title="Seen enough to be curious?"
        primary={{ label: "Request a demo", to: "/contact" }}
        secondary={{ label: "Read the technology", to: "/technology" }}
      />
    </>
  );
}
