import { Link } from "../site/router.js";
import { Section, Container, Button, CtaBand } from "../components/primitives.js";
import { Check, Shield, Lock, Layers } from "../components/icons.js";
import { SectionIndex, Reticle, Pull } from "../components/figures.js";

const CONTROLS: { t: string; d: string }[] = [
  {
    t: "Tenant isolation, enforced in the database",
    d: "Every customer's data is separated by per-tenant Row-Level Security that is enabled and forced in Postgres. Isolation is enforced below the application, and cross-tenant denial is covered by automated tests.",
  },
  {
    t: "Least-privilege authorisation",
    d: "Access is governed by RBAC and ABAC with deny-overrides and default-deny. Permission is granted explicitly; the absence of a grant is a denial, not an oversight.",
  },
  {
    t: "Signed, tamper-evident evidence",
    d: "Security findings are stored as signed evidence with SHA-256 + Merkle integrity and Ed25519 signatures, so records can be verified and tampering is detectable rather than silent.",
  },
  {
    t: "Immutable, append-only audit",
    d: "Sensitive actions are written to an append-only audit log protected by database triggers. The history of what happened cannot be quietly rewritten.",
  },
  {
    t: "Safety-first assessment",
    d: "Offensive capability is gated. Assessment domains ship as read-only safe reference modules; live, higher-impact action is gated behind explicit authorisation and scope enforced by a safety kernel.",
  },
  {
    t: "Secrets kept server-side",
    d: "Private signing keys and secrets stay on the server side of the platform; they are never shipped to the browser. The evidence a client verifies is public by design, the keys that sign it are not.",
  },
];

export function Security() {
  return (
    <>
      <section className="phero">
        <Container>
          <div className="phero__inner">
            <div className="phero__breadcrumb">
              <Link to="/">Home</Link>
              <span aria-hidden="true">/</span>
              <span>Security &amp; trust</span>
            </div>

            <div className="split" style={{ marginTop: 26, alignItems: "center" }}>
              <div>
                <p className="w-eyebrow">Security &amp; trust</p>
                <h1 style={{ marginTop: 10 }}>A security company has to be secure.</h1>
                <p className="phero__lead">
                  Offensor holds itself to the standard it sells. The same architecture that makes your outcomes
                  provable — forced tenant isolation, least-privilege access, signed evidence and immutable audit —
                  is how we protect your data inside the platform.
                </p>
                <div className="hero__cta">
                  <Button to="/contact" variant="primary" size="lg" arrow>
                    Talk to our team
                  </Button>
                  <Button to="/technology" variant="outline" size="lg">
                    Read the architecture
                  </Button>
                </div>
              </div>
              <div className="phero__visual">
                <Reticle>
                  <div className="panel">
                    <div className="panel__bar">
                      <span>security.posture</span>
                      <span className="panel__dots">
                        <i />
                        <i />
                        <i />
                      </span>
                    </div>
                    <div className="panel__body">
                      <ul style={{ listStyle: "none", padding: 0, margin: 0, display: "grid", gap: 14 }}>
                        {[
                          { icon: <Layers size={15} />, t: "Tenant isolation", d: "RLS · enabled and forced" },
                          { icon: <Shield size={15} />, t: "Authorisation", d: "RBAC + ABAC · default-deny" },
                          { icon: <Lock size={15} />, t: "Evidence", d: "signed · tamper-evident" },
                          { icon: <Check size={15} />, t: "Audit", d: "append-only · trigger-protected" },
                        ].map((r) => (
                          <li key={r.t} style={{ display: "grid", gridTemplateColumns: "26px 1fr", gap: 10, alignItems: "center" }}>
                            <span className="card__icon" style={{ margin: 0, width: 26, height: 26 }}>
                              {r.icon}
                            </span>
                            <span style={{ fontSize: "0.85rem", color: "#c3c8d0" }}>
                              <strong style={{ color: "#fff" }}>{r.t}</strong> — {r.d}
                            </span>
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

      {/* Principle */}
      <Section tone="light">
        <SectionIndex n="01" label="The principle" />
        <Pull wide>
          We will not ask you to trust a claim we cannot back. The platform is built so that its own security is a
          property you can <em>inspect</em>, not a promise you have to take on faith.
        </Pull>
      </Section>

      {/* Controls */}
      <Section tone="dark">
        <SectionIndex n="02" label="How we protect your data" />
        <h2 className="w-h2" style={{ maxWidth: "18ch", marginBottom: 28 }}>
          The controls, stated plainly.
        </h2>
        <div className="diffs">
          {CONTROLS.map((c) => (
            <div className="diff" key={c.t}>
              <div className="diff__t">{c.t}</div>
              <p className="diff__x">{c.d}</p>
            </div>
          ))}
        </div>
      </Section>

      {/* Data handling */}
      <Section tone="light">
        <SectionIndex n="03" label="How we handle data" />
        <div className="split" style={{ alignItems: "start" }}>
          <div>
            <h2 className="w-h2" style={{ maxWidth: "16ch", marginBottom: 24 }}>
              Your data, on your terms.
            </h2>
            <div className="values">
              {[
                "Each organisation's data is isolated at the database layer.",
                "Lead and contact details you submit are used only to respond to you.",
                "For sovereignty-sensitive deployments, Sovereign expresses an explicit residency and deployment posture.",
                "Signed evidence is verifiable by you, independently, via CLI or API.",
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
                <h4>Responsible disclosure</h4>
                <p className="w-muted" style={{ fontSize: "var(--w-fs-sm)", marginBottom: 14 }}>
                  Found a security issue in Offensor? We want to hear about it. Reach out through our team and we'll
                  coordinate a responsible disclosure.
                </p>
                <Button to="/contact" variant="primary" arrow>
                  Report an issue
                </Button>
              </div>
            </Reticle>
          </aside>
        </div>
      </Section>

      {/* Honest note on certifications */}
      <Section tone="light" tight className="band">
        <SectionIndex n="04" label="What we claim, and what we don't" />
        <div className="note" style={{ maxWidth: 860 }}>
          <strong>Honest boundaries</strong>
          This page describes security controls that are built into the platform and backed by automated tests,
          including tests for cross-tenant denial and audit integrity. It does not assert specific third-party
          certifications or audit attestations; where a formal certification applies to a deployment, we will say so
          explicitly rather than imply it. We would rather state exactly what is true than decorate the page with
          badges.
        </div>
      </Section>

      <CtaBand
        title="Security questions? Bring them."
        lead="We would rather answer a hard question now than oversell and disappoint later."
        primary={{ label: "Talk to our team", to: "/contact" }}
        secondary={{ label: "Read the architecture", to: "/technology" }}
      />
    </>
  );
}
