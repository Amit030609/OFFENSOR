import { Link } from "../site/router.js";
import { Section, Container, Eyebrow, Button, CtaBand, TextLink } from "../components/primitives.js";
import { ProductGlyph, Check } from "../components/icons.js";
import { PRODUCT_BY_KEY, productsInGroup, PRODUCT_GROUPS, type ProductKey } from "../content/products.js";

export function ProductPage({ productKey }: { productKey: ProductKey }) {
  const p = PRODUCT_BY_KEY[productKey];
  const group = PRODUCT_GROUPS.find((g) => g.key === p.group)!;
  const related = productsInGroup(p.group).filter((x) => x.key !== p.key);

  return (
    <>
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
            <div className="w-flex" style={{ marginTop: 18, gap: 16 }}>
              <span className="card__icon" style={{ margin: 0 }}>
                <ProductGlyph product={p.key} size={22} />
              </span>
              <span className="tag tag--shipped">
                <span className="tag__dot" /> Shipped — backend · API · tests · console
              </span>
            </div>
            <Eyebrow>{p.kicker}</Eyebrow>
            <h1>{p.name}</h1>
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
        </Container>
      </section>

      <Section tone="light">
        <div className="split">
          <div>
            <Eyebrow>Capabilities</Eyebrow>
            <h2 className="w-h2 w-mt-s">What {p.name} does.</h2>
            <ul className="prose w-mt-m" style={{ listStyle: "none", padding: 0, display: "grid", gap: 14 }}>
              {p.capabilities.map((c) => (
                <li key={c} className="feature">
                  <span className="feature__dot">
                    <Check size={15} />
                  </span>
                  <span className="feature__text">{c}</span>
                </li>
              ))}
            </ul>

            <hr className="w-divider" style={{ margin: "36px 0" }} />

            <Eyebrow>How it connects</Eyebrow>
            <h3 className="w-h3 w-mt-s">Integrated with the platform.</h3>
            <ul className="prose w-mt-m" style={{ listStyle: "none", padding: 0, display: "grid", gap: 14 }}>
              {p.integrations.map((c) => (
                <li key={c} className="feature">
                  <span className="feature__dot">
                    <ProductGlyph product={p.key} size={14} />
                  </span>
                  <span className="feature__text">{c}</span>
                </li>
              ))}
            </ul>

            {p.note ? (
              <div className="note w-mt-l">
                <strong>Honest scope</strong>
                {p.note}
              </div>
            ) : null}
          </div>

          <aside>
            <div className="aside-card">
              <h4>At a glance</h4>
              <dl>
                <div>
                  <dt>Status</dt>
                  <dd>
                    <span className="tag tag--shipped" style={{ marginTop: 4 }}>
                      <span className="tag__dot" /> Shipped
                    </span>
                  </dd>
                </div>
                <div>
                  <dt>Category</dt>
                  <dd>{group.label}</dd>
                </div>
                <div>
                  <dt>Built as</dt>
                  <dd>Backend domain · API · automated tests · data-connected console</dd>
                </div>
                <div>
                  <dt>For</dt>
                  <dd>{p.audience}</dd>
                </div>
              </dl>
              <div style={{ marginTop: 18 }}>
                <Button to="/contact" variant="primary" arrow>
                  Talk to us
                </Button>
              </div>
            </div>
          </aside>
        </div>
      </Section>

      {related.length ? (
        <Section tone="light" tight>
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
