import { Link } from "../site/router.js";
import { Section, Container, Button, CtaBand, TextLink } from "../components/primitives.js";
import { ProductGlyph, Check, ArrowRight } from "../components/icons.js";
import { SectionIndex, Reticle, Pull, ApertureMotif } from "../components/figures.js";
import { INDUSTRIES, INDUSTRY_BY_SLUG, type Industry } from "../content/industries.js";
import { PRODUCT_BY_KEY } from "../content/products.js";

/** /industries — the hub routing a buyer by sector. */
export function IndustriesHub() {
  return (
    <>
      <section className="phero">
        <ApertureMotif />
        <Container>
          <div className="phero__inner">
            <div className="phero__breadcrumb">
              <Link to="/">Home</Link>
              <span aria-hidden="true">/</span>
              <span>Industries</span>
            </div>
            <p className="w-eyebrow">Industries</p>
            <h1 style={{ marginTop: 10 }}>Built for the pressures of your sector.</h1>
            <p className="phero__lead">
              The platform is the same; the pressures are not. These pages map Offensor's real, shipped capabilities
              to the specific demands of your industry — with no invented statistics and no sector claims we can't
              stand behind.
            </p>
            <div className="hero__cta">
              <Button to="/contact" variant="primary" size="lg" arrow>
                Request a demo
              </Button>
              <Button to="/solutions" variant="outline" size="lg">
                Browse by outcome
              </Button>
            </div>
          </div>
        </Container>
      </section>

      <Section tone="light">
        <SectionIndex n="01" label="By sector" />
        <div className="w-grid w-grid--2 w-mt-l">
          {INDUSTRIES.map((ind) => (
            <Link key={ind.slug} to={`/industries/${ind.slug}`} className="card card--link">
              <p className="card__kicker">{ind.kicker}</p>
              <div className="card__title">{ind.name}</div>
              <p className="card__body">{ind.tagline}</p>
              <div className="w-flex" style={{ gap: 8, marginTop: 14, flexWrap: "wrap" }}>
                {ind.products.map((p) => (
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
        title="See how it maps to your environment."
        lead="Tell us about your sector and estate, and we'll tailor the walkthrough to it."
        primary={{ label: "Request a demo", to: "/contact" }}
        secondary={{ label: "Explore the platform", to: "/platform" }}
      />
    </>
  );
}

/** /industries/:slug — one sector, told as context → pressures → approach → value. */
export function IndustryPage({ slug }: { slug: string }) {
  const ind: Industry = INDUSTRY_BY_SLUG[slug]!;

  return (
    <>
      <section className="phero">
        <Container>
          <div className="phero__inner">
            <div className="phero__breadcrumb">
              <Link to="/">Home</Link>
              <span aria-hidden="true">/</span>
              <Link to="/industries">Industries</Link>
              <span aria-hidden="true">/</span>
              <span>{ind.name}</span>
            </div>

            <div className="split" style={{ marginTop: 26, alignItems: "center" }}>
              <div>
                <p className="w-eyebrow">{ind.kicker}</p>
                <h1 style={{ marginTop: 10 }}>{ind.name}</h1>
                <p className="phero__lead">{ind.summary}</p>
                <div className="hero__cta">
                  <Button to="/contact" variant="primary" size="lg" arrow>
                    Request a demo
                  </Button>
                  <Button to="/industries" variant="outline" size="lg">
                    All industries
                  </Button>
                </div>
              </div>

              <div className="phero__visual">
                <Reticle>
                  <div className="panel">
                    <div className="panel__bar">
                      <span>{ind.slug}</span>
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
                        How Offensor applies
                      </p>
                      <ul style={{ listStyle: "none", padding: 0, margin: 0, display: "grid", gap: 12 }}>
                        {ind.products.map((p) => (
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
                    </div>
                  </div>
                </Reticle>
              </div>
            </div>
          </div>
        </Container>
      </section>

      {/* Context */}
      <Section tone="light">
        <SectionIndex n="01" label="The context" />
        <Pull wide>{ind.context}</Pull>
      </Section>

      {/* Pressures */}
      <Section tone="light" tight className="band">
        <SectionIndex n="02" label="The pressures" />
        <div className="w-grid w-grid--3 w-mt-l">
          {ind.pressures.map((p) => (
            <div className="diff" key={p.title}>
              <div className="diff__t">{p.title}</div>
              <p className="diff__x">{p.text}</p>
            </div>
          ))}
        </div>
      </Section>

      {/* Approach + how */}
      <Section tone="dark">
        <SectionIndex n="03" label="The Offensor approach" />
        <p className="w-lead" style={{ maxWidth: "62ch", marginBottom: 32, color: "#c3c8d0" }}>{ind.approach}</p>
        <div className="steps">
          {ind.how.map((h, i) => (
            <div className="step" key={h.title}>
              <span className="step__n">{String(i + 1).padStart(2, "0")}</span>
              <div>
                <div className="step__t">{h.title}</div>
                <p className="step__x">{h.text}</p>
              </div>
            </div>
          ))}
        </div>
        {ind.note ? (
          <div className="note" style={{ marginTop: 28, maxWidth: 820 }}>
            <strong>Honest scope</strong>
            {ind.note}
          </div>
        ) : null}
      </Section>

      {/* Value */}
      <Section tone="light">
        <SectionIndex n="04" label="The value" />
        <div className="split" style={{ alignItems: "start" }}>
          <div>
            <h2 className="w-h2" style={{ maxWidth: "16ch", marginBottom: 24 }}>
              What it means for you.
            </h2>
            <div className="values">
              {ind.value.map((v) => (
                <div className="value" key={v}>
                  <Check size={18} />
                  <span>{v}</span>
                </div>
              ))}
            </div>
          </div>
          <aside>
            <div className="w-kicker-row" style={{ marginBottom: 14 }}>
              <h3 className="w-h3">The products involved</h3>
            </div>
            <div className="w-stack" style={{ display: "grid", gap: 12 }}>
              {ind.products.map((p) => {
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

      {/* Other industries */}
      <Section tone="light" tight className="band">
        <div className="w-kicker-row" style={{ marginBottom: 18 }}>
          <h3 className="w-h3">Other sectors</h3>
          <TextLink to="/industries">All industries</TextLink>
        </div>
        <div className="w-grid w-grid--3">
          {INDUSTRIES.filter((x) => x.slug !== ind.slug).slice(0, 3).map((o) => (
            <Link key={o.slug} to={`/industries/${o.slug}`} className="card card--link">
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
        title={`Offensor for ${ind.name.toLowerCase()}.`}
        primary={{ label: "Request a demo", to: "/contact" }}
        secondary={{ label: "Explore the platform", to: "/platform" }}
      />
    </>
  );
}
