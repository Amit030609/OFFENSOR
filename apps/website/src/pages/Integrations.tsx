import { Link } from "../site/router.js";
import { Section, Container, Button, CtaBand } from "../components/primitives.js";
import { Check } from "../components/icons.js";
import { SectionIndex, Reticle, Pull } from "../components/figures.js";

/** Grouped by status so the honest boundary is impossible to miss. */
const SHIPPED: { t: string; d: string }[] = [
  {
    t: "The offensor.evidence/v1 schema",
    d: "A single, versioned evidence format every product emits. Anything that can read the schema can consume evidence from the whole platform — one contract instead of a dozen bespoke feeds.",
  },
  {
    t: "The API gateway",
    d: "A unified API surface in front of every product, with shared authentication and tenancy. Integrations target one gateway, not twelve separate services.",
  },
  {
    t: "Independent verification (CLI + API)",
    d: "Signed evidence can be verified outside the platform entirely — by your own systems, via the verification CLI or the API — so trust never depends on taking Offensor's word for it.",
  },
  {
    t: "The shared event bus",
    d: "A common event backbone connects products internally without point-to-point coupling, which is also what makes a clean external integration surface possible.",
  },
  {
    t: "DarkWatch provider SDK",
    d: "A provider SDK defines how external intelligence sources plug into DarkWatch. One provider is fully functional today; the SDK is the contract the rest connect through.",
  },
];

const ROADMAP: { t: string; d: string }[] = [
  {
    t: "Licensed intelligence providers",
    d: "DarkWatch is built to aggregate multiple licensed intelligence sources through its provider SDK. These connect once their provider credentials are in place — the integration is built and waiting on credentials, not unbuilt.",
  },
  {
    t: "Onward lead and CRM delivery",
    d: "Demo and contact requests are durably recorded by the platform today. Onward delivery to email and CRM is a defined next step, stated plainly on the contact experience rather than implied as already live.",
  },
  {
    t: "Ecosystem connectors",
    d: "The evidence schema and event bus are designed so that SIEM, ticketing and GRC connectors can be built on a single contract. We will list specific connectors here when they are real — not before.",
  },
];

export function Integrations() {
  return (
    <>
      <section className="phero">
        <Container>
          <div className="phero__inner">
            <div className="phero__breadcrumb">
              <Link to="/">Home</Link>
              <span aria-hidden="true">/</span>
              <span>Integrations</span>
            </div>

            <div className="split" style={{ marginTop: 26, alignItems: "center" }}>
              <div>
                <p className="w-eyebrow">Integrations</p>
                <h1 style={{ marginTop: 10 }}>Built to connect on one contract.</h1>
                <p className="phero__lead">
                  Offensor integrates through a single, versioned evidence schema and one API gateway rather than a
                  tangle of point-to-point connectors. Here is exactly what connects today — and, honestly, what is on
                  the way.
                </p>
                <div className="hero__cta">
                  <Button to="/contact" variant="primary" size="lg" arrow>
                    Discuss an integration
                  </Button>
                  <Button to="/technology" variant="outline" size="lg">
                    See the architecture
                  </Button>
                </div>
              </div>
              <div className="phero__visual">
                <Reticle>
                  <div className="panel">
                    <div className="panel__bar">
                      <span>integration.surface</span>
                      <span className="panel__dots">
                        <i />
                        <i />
                        <i />
                      </span>
                    </div>
                    <div className="panel__body">
                      <dl className="specstrip" style={{ gridTemplateColumns: "1fr", gap: 14, borderBlock: 0 }}>
                        <div>
                          <dt>Evidence contract</dt>
                          <dd>offensor.evidence/v1</dd>
                        </div>
                        <div>
                          <dt>Surface</dt>
                          <dd>One API gateway</dd>
                        </div>
                        <div>
                          <dt>Verification</dt>
                          <dd>CLI · API · independent</dd>
                        </div>
                        <div>
                          <dt>Extension</dt>
                          <dd>Provider SDK · event bus</dd>
                        </div>
                      </dl>
                    </div>
                  </div>
                </Reticle>
              </div>
            </div>
          </div>
        </Container>
      </section>

      {/* Philosophy */}
      <Section tone="light">
        <SectionIndex n="01" label="The approach" />
        <Pull wide>
          Most platforms integrate by accumulating connectors. Offensor integrates by having <em>one contract</em> —
          a signed evidence schema every product shares — so what connects to one part of the platform connects to all
          of it.
        </Pull>
      </Section>

      {/* Shipped */}
      <Section tone="light" tight className="band">
        <SectionIndex n="02" label="Available today" />
        <h2 className="w-h2" style={{ maxWidth: "20ch", marginBottom: 28 }}>
          The extension points that are live.
        </h2>
        <div className="w-grid w-grid--2">
          {SHIPPED.map((s) => (
            <div className="diff" key={s.t}>
              <span className="tag tag--shipped" style={{ marginBottom: 12 }}>
                <span className="tag__dot" /> Shipped
              </span>
              <div className="diff__t">{s.t}</div>
              <p className="diff__x">{s.d}</p>
            </div>
          ))}
        </div>
      </Section>

      {/* Roadmap */}
      <Section tone="dark">
        <SectionIndex n="03" label="On the way — stated honestly" />
        <h2 className="w-h2" style={{ maxWidth: "20ch", marginBottom: 12 }}>
          What is built and waiting, and what is planned.
        </h2>
        <p className="w-lead" style={{ maxWidth: "58ch", marginBottom: 28, color: "#c3c8d0" }}>
          We distinguish between integrations that exist and are awaiting credentials, and integrations that are
          planned. We will not list a logo here to imply a partnership that does not exist.
        </p>
        <div className="steps">
          {ROADMAP.map((r, i) => (
            <div className="step" key={r.t}>
              <span className="step__n">{String(i + 1).padStart(2, "0")}</span>
              <div>
                <div className="step__t">{r.t}</div>
                <p className="step__x">{r.d}</p>
              </div>
            </div>
          ))}
        </div>
        <div className="note" style={{ marginTop: 28, maxWidth: 820 }}>
          <strong>No fabricated integrations</strong>
          This page deliberately shows no third-party logos. When a specific integration is real and available, it
          will be named here — until then, we describe the extension points honestly rather than imply partnerships we
          have not built.
        </div>
      </Section>

      {/* Why it matters */}
      <Section tone="light">
        <SectionIndex n="04" label="Why it matters" />
        <div className="values" style={{ maxWidth: 760 }}>
          {[
            "One contract to build against, not a dozen bespoke feeds",
            "Evidence you can verify in your own systems, independently",
            "A clean surface for SIEM, ticketing and GRC connectors as they ship",
            "An honest status for every integration — shipped, awaiting credentials, or planned",
          ].map((v) => (
            <div className="value" key={v}>
              <Check size={18} />
              <span>{v}</span>
            </div>
          ))}
        </div>
      </Section>

      <CtaBand
        title="Have an integration in mind?"
        lead="Tell us what you need to connect, and we'll tell you honestly where it stands."
        primary={{ label: "Discuss an integration", to: "/contact" }}
        secondary={{ label: "Explore the platform", to: "/platform" }}
      />
    </>
  );
}
