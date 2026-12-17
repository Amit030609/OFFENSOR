import { Link } from "../site/router.js";
import { Section, Container, Button, CtaBand, TextLink } from "../components/primitives.js";
import { ProductGlyph, Check } from "../components/icons.js";
import { SectionIndex, Reticle, Pull } from "../components/figures.js";
import { PRODUCT_BY_KEY, productsInGroup, PRODUCT_GROUPS, type ProductKey } from "../content/products.js";
import { PRODUCT_STORY } from "../content/product-stories.js";

export function ProductPage({ productKey }: { productKey: ProductKey }) {
  const p = PRODUCT_BY_KEY[productKey];
  const story = PRODUCT_STORY[productKey];
  const group = PRODUCT_GROUPS.find((g) => g.key === p.group)!;
  const related = productsInGroup(p.group).filter((x) => x.key !== p.key);

  return (
    <>
      {/* ---- Hero ---- */}
      <section className="phero">
        <Container>
          <div className="phero__inner">
            <div className="phero__breadcrumb">
              <Link to="/">Home</Link>
              <span aria-hidden="true">/</span>
              <Link to="/platform">Platform</Link>
              <span aria-hidden="true">/</span>
              <span>{p.name}</span>
            </div>

            <div className="split" style={{ marginTop: 26, alignItems: "center" }}>
              <div>
                <div className="w-flex" style={{ gap: 14, marginBottom: 18 }}>
                  <span className="card__icon" style={{ margin: 0 }}>
                    <ProductGlyph product={p.key} size={22} />
                  </span>
                  <span className="tag tag--shipped">
                    <span className="tag__dot" /> Shipped — backend · API · tests · console
                  </span>
                </div>
                <p className="w-eyebrow">{p.kicker}</p>
                <h1 style={{ marginTop: 10 }}>{p.name}</h1>
                <p className="phero__lead">{p.summary}</p>
                <div className="hero__cta">
                  <Button to="/contact" variant="primary" size="lg" arrow>
                    Request a demo
                  </Button>
                  <Button to="/platform" variant="outline" size="lg">
                    Back to platform
                  </Button>
                </div>
              </div>

              <div className="phero__visual">
                <Reticle>
                  <div className="panel">
                    <div className="panel__bar">
                      <span>{p.key}.offensor</span>
                      <span className="panel__dots">
                        <i />
                        <i />
                        <i />
                      </span>
                    </div>
                    <div className="panel__body">
                      <dl className="specstrip" style={{ gridTemplateColumns: "1fr 1fr", borderBlock: 0, gap: 18 }}>
                        <div>
                          <dt>Status</dt>
                          <dd>Shipped</dd>
                        </div>
                        <div>
                          <dt>Category</dt>
                          <dd>{group.label}</dd>
                        </div>
                        <div>
                          <dt>Built as</dt>
                          <dd>Backend · API · tests · console</dd>
                        </div>
                        <div>
                          <dt>For</dt>
                          <dd>{p.audience}</dd>
                        </div>
                      </dl>
                      <div style={{ marginTop: 18, paddingTop: 16, borderTop: "1px solid var(--w-line-dark)" }}>
                        <p style={{ fontFamily: "var(--ofs-font-mono)", fontSize: "0.72rem", letterSpacing: "0.1em", textTransform: "uppercase", color: "var(--ofs-iron)", marginBottom: 10 }}>
                          Capabilities
                        </p>
                        <ul style={{ listStyle: "none", padding: 0, margin: 0, display: "grid", gap: 9 }}>
                          {p.capabilities.slice(0, 4).map((c) => (
                            <li key={c} style={{ display: "grid", gridTemplateColumns: "18px 1fr", gap: 9, fontSize: "0.85rem", color: "#c3c8d0" }}>
                              <Check size={14} />
                              <span>{c}</span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    </div>
                  </div>
                </Reticle>
              </div>
            </div>
          </div>
        </Container>
      </section>

      {/* ---- Problem ---- */}
      <Section tone="light">
        <SectionIndex n="01" label="The problem" />
        <div className="split" style={{ alignItems: "start" }}>
          <Pull wide>{story.problem}</Pull>
          <div>
            <p className="w-eyebrow">Offensor's answer</p>
            <p className="w-lead" style={{ marginTop: 12 }}>
              {story.answer}
            </p>
          </div>
        </div>
      </Section>

      {/* ---- How it works ---- */}
      <Section tone="light" tight className="band">
        <SectionIndex n="02" label="How it works" />
        <h2 className="w-h2" style={{ maxWidth: "16ch", marginBottom: 28 }}>
          From raw signal to a result you can defend.
        </h2>
        <div className="steps">
          {story.how.map((s, i) => (
            <div className="step" key={s.title}>
              <span className="step__n">{String(i + 1).padStart(2, "0")}</span>
              <div>
                <div className="step__t">{s.title}</div>
                <p className="step__x">{s.text}</p>
              </div>
            </div>
          ))}
        </div>
        {p.integrations.length ? (
          <div className="note" style={{ marginTop: 24, maxWidth: 820 }}>
            <strong>Integrated with the platform</strong>
            {p.integrations.join(" · ")}
          </div>
        ) : null}
      </Section>

      {/* ---- Differentiation ---- */}
      <Section tone="dark">
        <SectionIndex n="03" label="What makes it different" />
        <h2 className="w-h2" style={{ maxWidth: "18ch", marginBottom: 28 }}>
          Built to hold up where it matters.
        </h2>
        <div className="diffs">
          {story.differentiation.map((d) => (
            <div className="diff" key={d.title}>
              <div className="diff__t">{d.title}</div>
              <p className="diff__x">{d.text}</p>
            </div>
          ))}
        </div>
        {p.note ? (
          <div className="note" style={{ marginTop: 28, maxWidth: 820 }}>
            <strong>Honest scope</strong>
            {p.note}
          </div>
        ) : null}
      </Section>

      {/* ---- Business value ---- */}
      <Section tone="light">
        <SectionIndex n="04" label="Business value" />
        <div className="split" style={{ alignItems: "start" }}>
          <div>
            <h2 className="w-h2" style={{ maxWidth: "16ch", marginBottom: 24 }}>
              What you get out of it.
            </h2>
            <div className="values">
              {story.value.map((v) => (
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
                <h4>Bring {p.name} to your environment</h4>
                <p className="w-muted" style={{ fontSize: "var(--w-fs-sm)", marginBottom: 16 }}>
                  See it working against a real, integrated platform — tailored to your context.
                </p>
                <Button to="/contact" variant="primary" arrow>
                  Request a demo
                </Button>
              </div>
            </Reticle>
          </aside>
        </div>
      </Section>

      {/* ---- Related ---- */}
      {related.length ? (
        <Section tone="light" tight className="band">
          <div className="w-kicker-row" style={{ marginBottom: 18 }}>
            <h3 className="w-h3">More in {group.label}</h3>
            <TextLink to="/platform">All products</TextLink>
          </div>
          <div className="w-grid w-grid--3">
            {related.map((r) => (
              <Link key={r.key} to={`/products/${r.key}`} className="card card--link product-card">
                <div className="card__icon">
                  <ProductGlyph product={r.key} size={20} />
                </div>
                <div className="card__title">{r.name}</div>
                <p className="card__body">{r.tagline}</p>
                <span className="card__foot">
                  Learn more <span aria-hidden="true">→</span>
                </span>
              </Link>
            ))}
          </div>
        </Section>
      ) : null}

      <CtaBand
        title={`See ${p.name} in a working platform.`}
        primary={{ label: "Request a demo", to: "/contact" }}
        secondary={{ label: "Explore the platform", to: "/platform" }}
      />
    </>
  );
}
