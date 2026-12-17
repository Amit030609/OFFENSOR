import { Link } from "../site/router.js";
import { Section, Container, Button, CtaBand } from "../components/primitives.js";
import { Check, ProductGlyph } from "../components/icons.js";
import { SectionIndex, Reticle, Pull } from "../components/figures.js";

const CAPABILITIES: { t: string; d: string }[] = [
  {
    t: "Deliver for many customers on one platform",
    d: "The Partners product is built for multi-customer delivery, with per-customer isolation enforced by the same forced Row-Level Security that protects every tenant. One platform, many customers, no leakage between them.",
  },
  {
    t: "Signed evidence your customers can verify",
    d: "Everything you deliver is backed by signed, verifiable evidence. Your customers can check the work independently — which is a stronger position for a service provider than 'trust our report'.",
  },
  {
    t: "One operating picture across your book",
    d: "Command Centre gives a coherent picture across the customers you deliver for, so your team works from one place instead of juggling a console per client.",
  },
  {
    t: "Expert depth where it's needed",
    d: "Elite engagements add expert-led offensive work on the same evidence backbone, so partners can reach for depth without leaving the platform.",
  },
];

export function Partners() {
  return (
    <>
      <section className="phero">
        <Container>
          <div className="phero__inner">
            <div className="phero__breadcrumb">
              <Link to="/">Home</Link>
              <span aria-hidden="true">/</span>
              <span>Partners</span>
            </div>

            <div className="split" style={{ marginTop: 26, alignItems: "center" }}>
              <div>
                <p className="w-eyebrow">Partners &amp; MSSP</p>
                <h1 style={{ marginTop: 10 }}>Deliver provable security, at scale.</h1>
                <p className="phero__lead">
                  MSSPs, consultancies and delivery partners can run Offensor across many customers on one platform —
                  with per-customer isolation, signed evidence your clients can verify, and one operating picture over
                  your whole book.
                </p>
                <div className="hero__cta">
                  <Button to="/contact" variant="primary" size="lg" arrow>
                    Become a partner
                  </Button>
                  <Button to="/products/partners" variant="outline" size="lg">
                    See the Partners product
                  </Button>
                </div>
              </div>
              <div className="phero__visual">
                <Reticle>
                  <div className="panel">
                    <div className="panel__bar">
                      <span>partners.delivery</span>
                      <span className="panel__dots">
                        <i />
                        <i />
                        <i />
                      </span>
                    </div>
                    <div className="panel__body">
                      <ul style={{ listStyle: "none", padding: 0, margin: 0, display: "grid", gap: 12 }}>
                        {(["partners", "command", "proof", "elite"] as const).map((k) => (
                          <li key={k} style={{ display: "grid", gridTemplateColumns: "26px 1fr", gap: 10, alignItems: "center" }}>
                            <span className="card__icon" style={{ margin: 0, width: 26, height: 26 }}>
                              <ProductGlyph product={k} size={15} />
                            </span>
                            <Link to={`/products/${k}`} className="partner-ref">
                              {k === "partners" ? "Partners — multi-customer delivery" : k === "command" ? "Command Centre — one picture" : k === "proof" ? "Proof — verifiable evidence" : "Elite — expert engagements"}
                            </Link>
                          </li>
                        ))}
                      </ul>
                    </div>
                  </div>
                </Reticle>
              </div>
            </div>
          </div>
        </Container>
      </section>

      {/* Why partner */}
      <Section tone="light">
        <SectionIndex n="01" label="Why partner with Offensor" />
        <Pull wide>
          A service provider's credibility rests on the client being able to trust the work. Offensor hands your
          customers <em>evidence they can verify themselves</em> — the strongest position a partner can deliver from.
        </Pull>
      </Section>

      {/* Capabilities */}
      <Section tone="dark">
        <SectionIndex n="02" label="What the platform gives partners" />
        <h2 className="w-h2" style={{ maxWidth: "18ch", marginBottom: 28 }}>
          Built for delivery, not just for one tenant.
        </h2>
        <div className="diffs">
          {CAPABILITIES.map((c) => (
            <div className="diff" key={c.t}>
              <div className="diff__t">{c.t}</div>
              <p className="diff__x">{c.d}</p>
            </div>
          ))}
        </div>
      </Section>

      {/* Value */}
      <Section tone="light">
        <SectionIndex n="03" label="The value to your practice" />
        <div className="values" style={{ maxWidth: 760 }}>
          {[
            "A differentiated offer: provable outcomes, not just reports",
            "Many customers on one isolated, audited platform",
            "Expert depth available on the same evidence backbone",
            "One operating picture across the customers you serve",
          ].map((v) => (
            <div className="value" key={v}>
              <Check size={18} />
              <span>{v}</span>
            </div>
          ))}
        </div>
        <div className="note" style={{ marginTop: 28, maxWidth: 860 }}>
          <strong>Where the partner programme stands</strong>
          The multi-customer delivery capability is a shipped product. The commercial partner programme — tiers,
          enablement and formal onboarding — is being built, and we would rather shape it with early partners than
          publish a tier sheet we cannot yet stand behind. Start a conversation and we'll be straight about where
          things are.
        </div>
      </Section>

      <CtaBand
        title="Let's build a partnership."
        lead="Tell us about your practice and the customers you deliver for."
        primary={{ label: "Become a partner", to: "/contact" }}
        secondary={{ label: "See the Partners product", to: "/products/partners" }}
      />
    </>
  );
}
