import { Link } from "../site/router.js";
import { Section, Container, Button, CtaBand } from "../components/primitives.js";
import { Check } from "../components/icons.js";
import { SectionIndex, Reticle, Pull, ApertureMotif } from "../components/figures.js";

const PRINCIPLES: { t: string; d: string }[] = [
  {
    t: "Evidence over assertion",
    d: "The security industry runs on claims. We build so that outcomes are signed, verifiable and tenant-isolated — things you can check, not things you have to believe.",
  },
  {
    t: "Honesty as a product requirement",
    d: "We state what is shipped, what is simulated, and what is awaiting credentials. A success message is not proof; a badge is not a certification. We would rather under-claim and over-deliver.",
  },
  {
    t: "Safety before capability",
    d: "Offensive power without discipline is a liability. Assessment ships as read-only safe reference modules; live, higher-impact action is gated behind a safety kernel and explicit authorisation.",
  },
  {
    t: "One system, by design",
    d: "Every product shares identity, tenancy, evidence and audit. Coherence is engineered in, not bolted on, so the whole picture holds together.",
  },
];

export function Company() {
  return (
    <>
      <section className="phero">
        <ApertureMotif />
        <Container>
          <div className="phero__inner">
            <div className="phero__breadcrumb">
              <Link to="/">Home</Link>
              <span aria-hidden="true">/</span>
              <span>Company</span>
            </div>
            <p className="w-eyebrow">Company</p>
            <h1 style={{ marginTop: 10 }}>We exist to make security provable.</h1>
            <p className="phero__lead">
              Offensor is building one integrated platform for cybersecurity and digital resilience — authorised
              assessment, continuous validation, cryptographically signed evidence, governance, exposure monitoring and
              a unified command centre. The thread through all of it is a single idea: security outcomes should be
              something you can prove.
            </p>
            <div className="hero__cta">
              <Button to="/contact" variant="primary" size="lg" arrow>
                Talk to us
              </Button>
              <Button to="/platform" variant="outline" size="lg">
                See the platform
              </Button>
            </div>
          </div>
        </Container>
      </section>

      {/* Mission */}
      <Section tone="light">
        <SectionIndex n="01" label="Why we exist" />
        <Pull wide>
          Most security tooling produces opinions. We think the organisations defending real systems deserve
          <em> evidence</em> — and that the difference between the two is the difference between hoping you are secure
          and being able to show it.
        </Pull>
      </Section>

      {/* Principles */}
      <Section tone="dark">
        <SectionIndex n="02" label="What we believe" />
        <h2 className="w-h2" style={{ maxWidth: "18ch", marginBottom: 28 }}>
          The principles the platform is built on.
        </h2>
        <div className="diffs">
          {PRINCIPLES.map((p) => (
            <div className="diff" key={p.t}>
              <div className="diff__t">{p.t}</div>
              <p className="diff__x">{p.d}</p>
            </div>
          ))}
        </div>
      </Section>

      {/* What we're building */}
      <Section tone="light">
        <SectionIndex n="03" label="What we're building" />
        <div className="split" style={{ alignItems: "start" }}>
          <div>
            <h2 className="w-h2" style={{ maxWidth: "16ch", marginBottom: 24 }}>
              One platform, twelve products.
            </h2>
            <div className="values">
              {[
                "Authorised assessment across six security domains",
                "Cryptographically signed, independently verifiable evidence",
                "Continuous validation, exposure projection and external monitoring",
                "Governance, compliance mapping and a shareable trust posture",
                "A unified command centre over the whole programme",
              ].map((v) => (
                <div className="value" key={v}>
                  <Check size={18} />
                  <span>{v}</span>
                </div>
              ))}
            </div>
          </div>
          <aside>
            <Reticle>
              <div className="aside-card" style={{ position: "static" }}>
                <h4>Work with us</h4>
                <p className="w-muted" style={{ fontSize: "var(--w-fs-sm)", marginBottom: 14 }}>
                  Whether you want to evaluate the platform, deliver it as a partner, or talk about where we're headed —
                  we'd like to hear from you.
                </p>
                <Button to="/contact" variant="primary" arrow>
                  Start a conversation
                </Button>
              </div>
            </Reticle>
          </aside>
        </div>
        <div className="note" style={{ marginTop: 28, maxWidth: 860 }}>
          <strong>Straight talk</strong>
          We keep this page free of invented specifics — no fabricated headcount, funding, customer names or
          certifications. When there is something real and material to share about the company, it will appear here.
          Until then, the most honest thing we can show you is the platform itself.
        </div>
      </Section>

      <CtaBand
        title="Come see what provable security looks like."
        primary={{ label: "Request a demo", to: "/contact" }}
        secondary={{ label: "Read our principles in the platform", to: "/platform" }}
      />
    </>
  );
}
