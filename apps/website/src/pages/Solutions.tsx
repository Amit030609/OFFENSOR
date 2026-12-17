import { Link } from "../site/router.js";
import { Section, Container, Button, CtaBand, TextLink } from "../components/primitives.js";
import { ProductGlyph, Check, ArrowRight } from "../components/icons.js";
import { SectionIndex, Reticle, Pull, ApertureMotif } from "../components/figures.js";
import { SOLUTIONS, SOLUTION_BY_SLUG, type Solution } from "../content/solutions.js";
import { PRODUCT_BY_KEY } from "../content/products.js";

/** /solutions — the hub that routes a buyer by the outcome they want. */
export function SolutionsHub() {
  return (
    <>
      <section className="phero">
        <ApertureMotif />
        <Container>
          <div className="phero__inner">
            <div className="phero__breadcrumb">
              <Link to="/">Home</Link>
              <span aria-hidden="true">/</span>
              <span>Solutions</span>
            </div>
            <p className="w-eyebrow">Solutions</p>
            <h1 style={{ marginTop: 10 }}>Start from the outcome you need.</h1>
            <p className="phero__lead">
              Offensor is one platform, but security leaders come to it with a specific outcome in mind. Pick the one
              that matches your priority — each is a real combination of shipped products, not a repackaged slogan.
            </p>
            <div className="hero__cta">
              <Button to="/contact" variant="primary" size="lg" arrow>
                Request a demo
              </Button>
              <Button to="/platform" variant="outline" size="lg">
                See the whole platform
              </Button>
            </div>
          </div>
        </Container>
      </section>

      <Section tone="light">
        <SectionIndex n="01" label="Security outcomes" />
        <div className="w-grid w-grid--2 w-mt-l">
          {SOLUTIONS.map((s) => (
            <Link key={s.slug} to={`/solutions/${s.slug}`} className="card card--link">
              <p className="card__kicker">{s.kicker}</p>
              <div className="card__title">{s.name}</div>
              <p className="card__body">{s.tagline}</p>
              <div className="w-flex" style={{ gap: 8, marginTop: 14, flexWrap: "wrap" }}>
                {s.products.map((p) => (
                  <span key={p.key} className="tag" style={{ fontSize: "0.72rem" }}>
                    {PRODUCT_BY_KEY[p.key].name}
                  </span>
                ))}
              </div>
              <span className="card__foot">
                Explore <span aria-hidden="true">→</span>
              </span>
            </Link>
          ))}
        </div>
      </Section>

      <CtaBand
        title="Not sure which outcome is the priority?"
        lead="Tell us where you are and we'll point you at the shortest path to value."
        primary={{ label: "Request a demo", to: "/contact" }}
        secondary={{ label: "Explore the platform", to: "/platform" }}
      />
    </>
  );
}

/** /solutions/:slug — one outcome, told as problem → answer → how → value. */
export function SolutionPage({ slug }: { slug: string }) {
  const s: Solution = SOLUTION_BY_SLUG[slug]!;

  return (
    <>
      <section className="phero">
        <Container>
          <div className="phero__inner">
            <div className="phero__breadcrumb">
              <Link to="/">Home</Link>
              <span aria-hidden="true">/</span>
              <Link to="/solutions">Solutions</Link>
              <span aria-hidden="true">/</span>
              <span>{s.name}</span>
            </div>

            <div className="split" style={{ marginTop: 26, alignItems: "center" }}>
              <div>
                <p className="w-eyebrow">{s.kicker}</p>
                <h1 style={{ marginTop: 10 }}>{s.name}</h1>
                <p className="phero__lead">{s.summary}</p>
                <div className="hero__cta">
                  <Button to="/contact" variant="primary" size="lg" arrow>
                    Request a demo
                  </Button>
                  <Button to="/solutions" variant="outline" size="lg">
                    All solutions
                  </Button>
                </div>
              </div>

              <div className="phero__visual">
                <Reticle>
                  <div className="panel">
                    <div className="panel__bar">
                      <span>{s.slug}</span>
                      <span className="panel__dots">
                        <i />
                        <i />
                        <i />
                      </span>
                    </div>
                    <div className="panel__body">
                      <p
                        style={{
                          fontFamily: "var(--ofs-font-mono)",
                          fontSize: "0.72rem",
                          letterSpacing: "0.1em",
                          textTransform: "uppercase",
                          color: "var(--ofs-iron)",
                          marginBottom: 12,
                        }}
                      >
                        Delivered by
                      </p>
                      <ul style={{ listStyle: "none", padding: 0, margin: 0, display: "grid", gap: 12 }}>
                        {s.products.map((p) => (
                          <li key={p.key} style={{ display: "grid", gridTemplateColumns: "26px 1fr", gap: 10, alignItems: "start" }}>
                            <span className="card__icon" style={{ margin: 0, width: 26, height: 26 }}>
                              <ProductGlyph product={p.key} size={15} />
                            </span>
                            <span style={{ fontSize: "0.85rem", color: "#c3c8d0" }}>
                              <strong style={{ color: "#fff" }}>{PRODUCT_BY_KEY[p.key].name}</strong>
                              <br />
                              {p.role}
                            </span>
                          </li>
                        ))}
                      </ul>
                      {s.signals ? (
                        <dl className="specstrip" style={{ gridTemplateColumns: "1fr 1fr", gap: 14, marginTop: 18, paddingTop: 16, borderTop: "1px solid var(--w-line-dark)", borderBlockEnd: 0 }}>
                          {s.signals.map((sig) => (
                            <div key={sig.l}>
                              <dt>{sig.l}</dt>
                              <dd>{sig.v}</dd>
                            </div>
                          ))}
                        </dl>
                      ) : null}
                    </div>
                  </div>
                </Reticle>
              </div>
            </div>
          </div>
        </Container>
      </section>

      {/* Problem + why existing approaches fall short */}
      <Section tone="light">
        <SectionIndex n="01" label="The problem" />
        <div className="split" style={{ alignItems: "start" }}>
          <Pull wide>{s.problem}</Pull>
          <div>
            <p className="w-eyebrow">Why the usual approach falls short</p>
            <p className="w-lead" style={{ marginTop: 12 }}>
              {s.inadequacy}
            </p>
          </div>
        </div>
      </Section>

      {/* What Offensor provides */}
      <Section tone="light" tight className="band">
        <SectionIndex n="02" label="What Offensor provides" />
        <p className="w-lead" style={{ maxWidth: "62ch" }}>{s.provides}</p>
      </Section>

      {/* How it works */}
      <Section tone="dark">
        <SectionIndex n="03" label="How it works" />
        <h2 className="w-h2" style={{ maxWidth: "18ch", marginBottom: 28 }}>
          A loop you can run and prove.
        </h2>
        <div className="steps">
          {s.how.map((h, i) => (
            <div className="step" key={h.title}>
              <span className="step__n">{String(i + 1).padStart(2, "0")}</span>
              <div>
                <div className="step__t">{h.title}</div>
                <p className="step__x">{h.text}</p>
              </div>
            </div>
          ))}
        </div>
        {s.note ? (
          <div className="note" style={{ marginTop: 28, maxWidth: 820 }}>
            <strong>Honest scope</strong>
            {s.note}
          </div>
        ) : null}
      </Section>

      {/* Value + products */}
      <Section tone="light">
        <SectionIndex n="04" label="The value" />
        <div className="split" style={{ alignItems: "start" }}>
          <div>
            <h2 className="w-h2" style={{ maxWidth: "16ch", marginBottom: 24 }}>
              What you get out of it.
            </h2>
            <div className="values">
              {s.value.map((v) => (
                <div className="value" key={v}>
                  <Check size={18} />
                  <span>{v}</span>
                </div>
              ))}
            </div>
          </div>
          <aside>
            <div className="w-kicker-row" style={{ marginBottom: 14 }}>
              <h3 className="w-h3">The products behind it</h3>
            </div>
            <div className="w-stack" style={{ display: "grid", gap: 12 }}>
              {s.products.map((p) => {
                const prod = PRODUCT_BY_KEY[p.key];
                return (
                  <Link key={p.key} to={`/products/${p.key}`} className="card card--link">
                    <div className="w-flex" style={{ gap: 12, alignItems: "center" }}>
                      <span className="card__icon" style={{ margin: 0 }}>
                        <ProductGlyph product={p.key} size={18} />
                      </span>
                      <div>
                        <div className="card__title" style={{ fontSize: "1rem" }}>{prod.name}</div>
                        <p className="card__body" style={{ margin: 0, fontSize: "0.85rem" }}>{p.role}</p>
                      </div>
                      <ArrowRight />
                    </div>
                  </Link>
                );
              })}
            </div>
          </aside>
        </div>
      </Section>

      {/* Other solutions */}
      <Section tone="light" tight className="band">
        <div className="w-kicker-row" style={{ marginBottom: 18 }}>
          <h3 className="w-h3">Other outcomes</h3>
          <TextLink to="/solutions">All solutions</TextLink>
        </div>
        <div className="w-grid w-grid--3">
          {SOLUTIONS.filter((x) => x.slug !== s.slug).slice(0, 3).map((o) => (
            <Link key={o.slug} to={`/solutions/${o.slug}`} className="card card--link">
              <div className="card__title">{o.name}</div>
              <p className="card__body">{o.tagline}</p>
              <span className="card__foot">
                Explore <span aria-hidden="true">→</span>
              </span>
            </Link>
          ))}
        </div>
      </Section>

      <CtaBand
        title={`${s.name}, in a working platform.`}
        primary={{ label: "Request a demo", to: "/contact" }}
        secondary={{ label: "Explore the platform", to: "/platform" }}
      />
    </>
  );
}
