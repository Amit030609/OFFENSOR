import { Link } from "../site/router.js";
import { Section, Container, Button, CtaBand } from "../components/primitives.js";
import { Check, ProductGlyph } from "../components/icons.js";
import { SectionIndex, Reticle, Pull } from "../components/figures.js";

const CAPABILITIES: { t: string; d: string; product: "engine" | "labs" | "darkwatch" }[] = [
  {
    t: "Assessing AI systems and agents",
    d: "Engine includes an AI Agents assessment domain — scope-gated like the rest of the platform — that brings AI systems and autonomous agents into the same authorised, evidence-backed assessment workflow as web, cloud and identity.",
    product: "engine",
  },
  {
    t: "Grounded intelligence, not invented answers",
    d: "DarkWatch's intelligence work is built to summarise and correlate from real sources with citations. The design principle is explicit: no fabricated findings, no confident answers the evidence does not support.",
    product: "darkwatch",
  },
  {
    t: "Method grounded in research",
    d: "Labs keeps Offensor's approach to AI security current with a fast-moving field, so the method is principled and evolving — grounded in work, not in marketing claims.",
    product: "labs",
  },
];

export function AI() {
  return (
    <>
      <section className="phero">
        <Container>
          <div className="phero__inner">
            <div className="phero__breadcrumb">
              <Link to="/">Home</Link>
              <span aria-hidden="true">/</span>
              <span>AI</span>
            </div>

            <div className="split" style={{ marginTop: 26, alignItems: "center" }}>
              <div>
                <p className="w-eyebrow">AI at Offensor</p>
                <h1 style={{ marginTop: 10 }}>AI used with discipline, not as decoration.</h1>
                <p className="phero__lead">
                  Offensor treats AI two ways: as a security surface we help you assess, and as a tool we use
                  carefully inside the platform. Both are held to the same standard as everything else — evidence over
                  assertion, and no claim we can't stand behind.
                </p>
                <div className="hero__cta">
                  <Button to="/contact" variant="primary" size="lg" arrow>
                    Request a demo
                  </Button>
                  <Button to="/solutions/ai-security" variant="outline" size="lg">
                    Security for AI systems
                  </Button>
                </div>
              </div>
              <div className="phero__visual">
                <Reticle>
                  <div className="panel">
                    <div className="panel__bar">
                      <span>ai.posture</span>
                      <span className="panel__dots">
                        <i />
                        <i />
                        <i />
                      </span>
                    </div>
                    <div className="panel__body">
                      <dl className="specstrip" style={{ gridTemplateColumns: "1fr", gap: 14, borderBlock: 0 }}>
                        <div>
                          <dt>AI as a surface</dt>
                          <dd>Scope-gated assessment domain</dd>
                        </div>
                        <div>
                          <dt>AI as a tool</dt>
                          <dd>Cited, grounded, no fabrication</dd>
                        </div>
                        <div>
                          <dt>Standard</dt>
                          <dd>Evidence over assertion</dd>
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

      {/* Stance */}
      <Section tone="light">
        <SectionIndex n="01" label="The stance" />
        <Pull wide>
          Security is the worst place for an AI system to be confidently wrong. So Offensor uses AI where it genuinely
          helps — summarisation, correlation, assessment — and <em>refuses to let it invent</em>. Grounded in sources,
          backed by evidence, and honest about its limits.
        </Pull>
      </Section>

      {/* Two ways */}
      <Section tone="light" tight className="band">
        <SectionIndex n="02" label="Two ways we treat AI" />
        <div className="w-grid w-grid--2 w-mt-l">
          <div className="diff">
            <div className="diff__t">AI as a security surface</div>
            <p className="diff__x">
              Your organisation is deploying AI systems and agents with unfamiliar failure modes — prompt injection,
              tool and action abuse, model and data exposure. Offensor assesses that surface inside the same authorised,
              evidence-backed workflow as the rest of your estate, through Engine's scope-gated AI Agents domain.
            </p>
          </div>
          <div className="diff">
            <div className="diff__t">AI as a tool we use carefully</div>
            <p className="diff__x">
              Inside the platform, AI assists with summarisation and correlation of real signals. It is built to cite
              its sources and to decline rather than fabricate. The platform's value comes from signed evidence, and AI
              never substitutes an invented answer for that evidence.
            </p>
          </div>
        </div>
      </Section>

      {/* Capabilities */}
      <Section tone="dark">
        <SectionIndex n="03" label="Where it shows up" />
        <h2 className="w-h2" style={{ maxWidth: "18ch", marginBottom: 28 }}>
          Concrete, shipped, and scoped.
        </h2>
        <div className="w-grid w-grid--3">
          {CAPABILITIES.map((c) => (
            <div className="diff" key={c.t}>
              <span className="card__icon" style={{ marginBottom: 14 }}>
                <ProductGlyph product={c.product} size={18} />
              </span>
              <div className="diff__t">{c.t}</div>
              <p className="diff__x">{c.d}</p>
            </div>
          ))}
        </div>
      </Section>

      {/* What we don't claim */}
      <Section tone="light">
        <SectionIndex n="04" label="What we don't claim" />
        <div className="split" style={{ alignItems: "start" }}>
          <div>
            <h2 className="w-h2" style={{ maxWidth: "16ch", marginBottom: 24 }}>
              The honest boundary.
            </h2>
            <div className="values">
              {[
                "We do not claim an autonomous AI that defends your estate on its own.",
                "We do not present AI output as evidence — signed records are the evidence.",
                "We do not use generic 'AI' as a label on capabilities it does not describe.",
                "AI assessment is scope-gated and authorised, like every other domain.",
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
                <h4>Assessing the AI you ship?</h4>
                <p className="w-muted" style={{ fontSize: "var(--w-fs-sm)", marginBottom: 16 }}>
                  See how Engine's AI Agents domain brings AI systems into one evidence-backed workflow.
                </p>
                <Button to="/solutions/ai-security" variant="primary" arrow>
                  Security for AI systems
                </Button>
              </div>
            </Reticle>
          </aside>
        </div>
        <div className="note" style={{ marginTop: 24, maxWidth: 860 }}>
          <strong>Why this matters</strong>
          Plenty of security products describe themselves as "AI-powered" without saying what that means. Offensor
          states precisely where AI is used, where it is scope-gated, and where signed evidence — not an AI opinion —
          is doing the work.
        </div>
      </Section>

      <CtaBand
        title="See disciplined AI in a real platform."
        primary={{ label: "Request a demo", to: "/contact" }}
        secondary={{ label: "Read the technology", to: "/technology" }}
      />
    </>
  );
}
