import { Link } from "../site/router.js";
import { Section, Container, Button, CtaBand } from "../components/primitives.js";
import { Check } from "../components/icons.js";
import { SectionIndex, Reticle, Pull, ArchitectureDiagram, EvidenceFlowDiagram } from "../components/figures.js";

const PILLARS: { t: string; d: string }[] = [
  {
    t: "One identity and authorisation model",
    d: "Password hashing, sessions, RBAC and ABAC with deny-overrides and default-deny. Authorisation is one model every product shares, tested for cross-tenant denial — not reimplemented per feature.",
  },
  {
    t: "Tenant isolation, enabled and forced",
    d: "Per-tenant Row-Level Security is enabled and forced at the database. Tenancy is enforced by Postgres itself, below the application, so a query cannot accidentally cross a tenant boundary.",
  },
  {
    t: "Signed, verifiable evidence",
    d: "Every finding is an offensor.evidence/v1 record with SHA-256 + Merkle integrity and an Ed25519 signature, verifiable independently via CLI or API. Trust is replaced by proof.",
  },
  {
    t: "Authorised orchestration behind a safety kernel",
    d: "Engine runs assessment behind a safety kernel that enforces scope and authorisation as a technical control. Assessment domains ship as read-only safe reference modules; live exploitation is gated.",
  },
  {
    t: "Immutable, append-only audit",
    d: "Every sensitive action is written to an append-only audit log, protected by database triggers. The record of what happened cannot be quietly rewritten.",
  },
  {
    t: "A shared event backbone",
    d: "A common event bus connects products without point-to-point coupling, so the platform composes cleanly instead of accreting brittle integrations.",
  },
];

export function Technology() {
  return (
    <>
      <section className="phero">
        <Container>
          <div className="phero__inner">
            <div className="phero__breadcrumb">
              <Link to="/">Home</Link>
              <span aria-hidden="true">/</span>
              <span>Technology</span>
            </div>

            <div className="split" style={{ marginTop: 26, alignItems: "center" }}>
              <div>
                <p className="w-eyebrow">Technology &amp; architecture</p>
                <h1 style={{ marginTop: 10 }}>Engineered so outcomes are provable.</h1>
                <p className="phero__lead">
                  Offensor is one system with shared foundations, two backbones and a safety-first assessment engine.
                  The architecture is the product: it is what makes outcomes provable and the whole picture coherent.
                </p>
                <div className="hero__cta">
                  <Button to="/contact" variant="primary" size="lg" arrow>
                    Request a technical demo
                  </Button>
                  <Button to="/platform" variant="outline" size="lg">
                    Platform overview
                  </Button>
                </div>
              </div>
              <div className="phero__visual">
                <Reticle>
                  <div className="panel">
                    <div className="panel__bar">
                      <span>architecture</span>
                      <span className="panel__dots">
                        <i />
                        <i />
                        <i />
                      </span>
                    </div>
                    <div className="panel__body">
                      <dl className="specstrip" style={{ gridTemplateColumns: "1fr 1fr", gap: 16, borderBlock: 0 }}>
                        <div>
                          <dt>Tenancy</dt>
                          <dd>RLS · forced</dd>
                        </div>
                        <div>
                          <dt>Authorisation</dt>
                          <dd>RBAC + ABAC</dd>
                        </div>
                        <div>
                          <dt>Integrity</dt>
                          <dd>sha256 · merkle</dd>
                        </div>
                        <div>
                          <dt>Signatures</dt>
                          <dd>ed25519</dd>
                        </div>
                        <div>
                          <dt>Audit</dt>
                          <dd>append-only</dd>
                        </div>
                        <div>
                          <dt>Evidence</dt>
                          <dd>offensor.evidence/v1</dd>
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

      {/* Thesis */}
      <Section tone="light">
        <SectionIndex n="01" label="The thesis" />
        <Pull wide>
          Most security tooling produces opinions. Offensor is engineered to produce <em>evidence</em> — signed,
          verifiable and tenant-isolated — so that what the platform tells you can be independently checked, not
          merely believed.
        </Pull>
      </Section>

      {/* Architecture diagram */}
      <Section tone="light" tight className="band">
        <SectionIndex n="02" label="The architecture" />
        <h2 className="w-h2" style={{ maxWidth: "20ch", marginBottom: 10 }}>
          Shared foundations, two backbones, one gateway.
        </h2>
        <p className="w-lead" style={{ maxWidth: "60ch", marginBottom: 28 }}>
          Every product is built on the same core and exposed through one API gateway. Data flows cleanly between
          products because there is nothing to reconcile after the fact.
        </p>
        <Reticle>
          <div className="panel">
            <div className="panel__bar">
              <span>platform.architecture</span>
              <span className="panel__dots">
                <i />
                <i />
                <i />
              </span>
            </div>
            <div className="panel__body" style={{ padding: "22px 20px" }}>
              <ArchitectureDiagram />
            </div>
          </div>
        </Reticle>
      </Section>

      {/* Pillars */}
      <Section tone="dark">
        <SectionIndex n="03" label="The guarantees" />
        <h2 className="w-h2" style={{ maxWidth: "18ch", marginBottom: 28 }}>
          Six properties the platform is built to hold.
        </h2>
        <div className="diffs">
          {PILLARS.map((p) => (
            <div className="diff" key={p.t}>
              <div className="diff__t">{p.t}</div>
              <p className="diff__x">{p.d}</p>
            </div>
          ))}
        </div>
      </Section>

      {/* Evidence flow */}
      <Section tone="ink">
        <SectionIndex n="04" label="The evidence model" />
        <div className="split" style={{ alignItems: "center" }}>
          <div>
            <h2 className="w-h2" style={{ maxWidth: "16ch", marginBottom: 18 }}>
              A finding you can verify, not just read.
            </h2>
            <p className="w-lead" style={{ color: "#c3c8d0", maxWidth: "44ch" }}>
              A finding from any product becomes a signed evidence record, is weighted into an Offensor Score, and is
              mapped to the controls you report against. Integrity and signature travel with it, so anyone can check
              it independently.
            </p>
            <div className="values" style={{ marginTop: 24 }}>
              {["SHA-256 + Merkle integrity", "Ed25519 signatures", "Verifiable by CLI or API", "offensor.evidence/v1 schema"].map((v) => (
                <div className="value" key={v}>
                  <Check size={18} />
                  <span style={{ color: "#c3c8d0" }}>{v}</span>
                </div>
              ))}
            </div>
          </div>
          <Reticle>
            <div className="panel">
              <div className="panel__bar">
                <span>evidence.lifecycle</span>
                <span className="panel__dots">
                  <i />
                  <i />
                  <i />
                </span>
              </div>
              <div className="panel__body" style={{ padding: "22px 18px" }}>
                <EvidenceFlowDiagram />
                <p style={{ fontFamily: "var(--ofs-font-mono)", fontSize: "0.68rem", letterSpacing: "0.08em", textTransform: "uppercase", color: "var(--w-muted-dark, #7d828c)", marginTop: 8 }}>
                  Illustrative — representative of the evidence lifecycle
                </p>
              </div>
            </div>
          </Reticle>
        </div>
      </Section>

      {/* Safety stance */}
      <Section tone="light">
        <SectionIndex n="05" label="The safety stance" />
        <div className="split" style={{ alignItems: "start" }}>
          <Pull wide>
            Powerful capability without discipline is a liability. Offensor gates live, higher-impact action behind a
            safety kernel and explicit authorisation — by design, and stated plainly.
          </Pull>
          <div>
            <p className="w-eyebrow">What this means in practice</p>
            <p className="w-lead" style={{ marginTop: 12 }}>
              Engine's six assessment domains — web &amp; API, identity &amp; cloud, AI agents, quantum exposure, the
              human layer, and OT &amp; critical infrastructure — ship as read-only safe reference modules. Live
              exploitation is gated behind authorisation and scope that the safety kernel enforces technically. We say
              exactly what is enforced versus attested, and we do not overstate it.
            </p>
          </div>
        </div>
        <div className="note" style={{ marginTop: 24, maxWidth: 860 }}>
          <strong>Honest boundaries</strong>
          The architecture described here is production-built and backed by automated tests, including tests for
          cross-tenant denial and audit integrity. Where a capability is scope-gated or awaiting external credentials,
          that is stated on the relevant product rather than hidden behind the architecture.
        </div>
      </Section>

      <CtaBand
        title="Go deep with our team."
        lead="Bring your architects. We'll walk the real system — foundations, backbones, evidence and safety kernel."
        primary={{ label: "Request a technical demo", to: "/contact" }}
        secondary={{ label: "Explore the platform", to: "/platform" }}
      />
    </>
  );
}
