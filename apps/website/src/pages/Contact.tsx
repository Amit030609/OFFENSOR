import { useState, type FormEvent } from "react";
import { Link } from "../site/router.js";
import { Section, Container, Eyebrow, Button } from "../components/primitives.js";
import { Check, Shield, Lock, Layers } from "../components/icons.js";
import { submitLead, type LeadPayload } from "../lib/leads.js";
import { track } from "../lib/analytics.js";

const INTEREST_GROUPS: { label: string; options: { value: string; label: string }[] }[] = [
  {
    label: "By outcome",
    options: [
      { value: "continuous-validation", label: "Continuous security validation" },
      { value: "provable-compliance", label: "Provable, audit-ready compliance" },
      { value: "exposure-management", label: "Continuous exposure management" },
      { value: "offensive-assessment", label: "Authorised offensive assessment" },
      { value: "unified-command", label: "One security operating picture" },
      { value: "ai-security", label: "Security for AI systems" },
    ],
  },
  {
    label: "By product",
    options: [
      { value: "platform", label: "The platform overall" },
      { value: "proof", label: "Proof — signed evidence" },
      { value: "engine", label: "Engine — assessment" },
      { value: "arena", label: "Arena — continuous validation" },
      { value: "compliance", label: "Compliance Hub" },
      { value: "trust", label: "Trust Centre" },
      { value: "darkwatch", label: "DarkWatch — exposure" },
      { value: "command", label: "Command Centre" },
    ],
  },
  {
    label: "Delivery & other",
    options: [
      { value: "sovereign", label: "Sovereign deployment" },
      { value: "partners", label: "Partner / MSSP delivery" },
      { value: "partnership", label: "A partnership conversation" },
      { value: "other", label: "Something else" },
    ],
  },
];

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

type Errors = Partial<Record<"name" | "email" | "consent", string>>;

export function Contact() {
  const [values, setValues] = useState({
    name: "",
    email: "",
    company: "",
    role: "",
    interest: "",
    message: "",
    consent: false,
    company_url: "", // honeypot
  });
  const [errors, setErrors] = useState<Errors>({});
  const [state, setState] = useState<"idle" | "submitting" | "success" | "error">("idle");
  const [banner, setBanner] = useState<string>("");

  const set = (k: keyof typeof values, v: string | boolean) =>
    setValues((prev) => ({ ...prev, [k]: v }));

  function validate(): Errors {
    const e: Errors = {};
    if (values.name.trim().length < 2) e.name = "Please enter your name.";
    if (!EMAIL_RE.test(values.email.trim())) e.email = "Please enter a valid work email.";
    if (!values.consent) e.consent = "Please confirm you're happy for us to contact you.";
    return e;
  }

  async function onSubmit(ev: FormEvent) {
    ev.preventDefault();
    const e = validate();
    setErrors(e);
    if (Object.keys(e).length > 0) return;

    setState("submitting");
    setBanner("");
    const payload: LeadPayload = {
      name: values.name.trim(),
      email: values.email.trim(),
      consent: values.consent,
    };
    if (values.company.trim()) payload.company = values.company.trim();
    if (values.role.trim()) payload.role = values.role.trim();
    if (values.interest) payload.interest = values.interest;
    if (values.message.trim()) payload.message = values.message.trim();
    if (values.company_url) payload.company_url = values.company_url;

    const res = await submitLead(payload);
    if (res.ok) {
      setState("success");
      track("demo_request_submitted", values.interest ? { interest: values.interest } : undefined);
    } else {
      setState("error");
      setBanner(res.error ?? "Something went wrong. Please try again.");
    }
  }

  return (
    <>
      <section className="phero">
        <Container>
          <div className="phero__inner">
            <div className="phero__breadcrumb">
              <Link to="/">Home</Link>
              <span aria-hidden="true">/</span>
              <span>Request a demo</span>
            </div>
            <Eyebrow>Request a demo</Eyebrow>
            <h1>See provable security in a working platform.</h1>
            <p className="phero__lead">
              Tell us a little about your environment and what you're trying to achieve. We'll arrange a guided
              walkthrough tailored to you — enterprise, government, sovereign or partner delivery.
            </p>
            <ol className="demo-steps" aria-label="What happens next">
              <li>
                <span className="demo-steps__n">01</span>
                <span className="demo-steps__t">You tell us about your environment and goals.</span>
              </li>
              <li>
                <span className="demo-steps__n">02</span>
                <span className="demo-steps__t">We tailor a live walkthrough of the real platform.</span>
              </li>
              <li>
                <span className="demo-steps__n">03</span>
                <span className="demo-steps__t">You get a straight answer on fit — shipped and roadmap.</span>
              </li>
            </ol>
          </div>
        </Container>
      </section>

      <Section tone="light">
        <div className="split">
          <div>
            {state === "success" ? (
              <div className="form-success" role="status">
                <div className="form-success__mark">
                  <Check size={26} />
                </div>
                <h2 className="w-h3">Thank you — your request is in.</h2>
                <p className="w-muted w-mt-s" style={{ maxWidth: 440, marginInline: "auto" }}>
                  We've recorded your request and a member of the team will be in touch. If anything is urgent,
                  mention it when we reach out.
                </p>
                <div className="w-mt-m">
                  <Button to="/platform" variant="outline" arrow>
                    Explore the platform
                  </Button>
                </div>
              </div>
            ) : (
              <form className="form-grid" onSubmit={onSubmit} noValidate>
                {state === "error" && banner ? (
                  <div className="form-error-banner" role="alert">
                    {banner}
                  </div>
                ) : null}

                <div className="form-row">
                  <div className={`field${errors.name ? " field--error" : ""}`}>
                    <label htmlFor="name">
                      Name <span className="req">*</span>
                    </label>
                    <input
                      id="name"
                      name="name"
                      autoComplete="name"
                      value={values.name}
                      onChange={(e) => set("name", e.target.value)}
                      aria-invalid={errors.name ? true : undefined}
                      aria-describedby={errors.name ? "name-err" : undefined}
                    />
                    {errors.name ? (
                      <span className="field__err" id="name-err">
                        {errors.name}
                      </span>
                    ) : null}
                  </div>
                  <div className={`field${errors.email ? " field--error" : ""}`}>
                    <label htmlFor="email">
                      Work email <span className="req">*</span>
                    </label>
                    <input
                      id="email"
                      name="email"
                      type="email"
                      autoComplete="email"
                      value={values.email}
                      onChange={(e) => set("email", e.target.value)}
                      aria-invalid={errors.email ? true : undefined}
                      aria-describedby={errors.email ? "email-err" : undefined}
                    />
                    {errors.email ? (
                      <span className="field__err" id="email-err">
                        {errors.email}
                      </span>
                    ) : null}
                  </div>
                </div>

                <div className="form-row">
                  <div className="field">
                    <label htmlFor="company">Organisation</label>
                    <input
                      id="company"
                      name="company"
                      autoComplete="organization"
                      value={values.company}
                      onChange={(e) => set("company", e.target.value)}
                    />
                  </div>
                  <div className="field">
                    <label htmlFor="role">Role</label>
                    <input
                      id="role"
                      name="role"
                      autoComplete="organization-title"
                      value={values.role}
                      onChange={(e) => set("role", e.target.value)}
                    />
                  </div>
                </div>

                <div className="field">
                  <label htmlFor="interest">What are you most interested in?</label>
                  <select id="interest" name="interest" value={values.interest} onChange={(e) => set("interest", e.target.value)}>
                    <option value="">Select an area (optional)</option>
                    {INTEREST_GROUPS.map((g) => (
                      <optgroup key={g.label} label={g.label}>
                        {g.options.map((i) => (
                          <option key={i.value} value={i.value}>
                            {i.label}
                          </option>
                        ))}
                      </optgroup>
                    ))}
                  </select>
                </div>

                <div className="field">
                  <label htmlFor="message">How can we help?</label>
                  <textarea
                    id="message"
                    name="message"
                    value={values.message}
                    onChange={(e) => set("message", e.target.value)}
                    placeholder="A sentence or two about your environment and goals."
                  />
                  <span className="field__hint">Optional — but it helps us tailor the walkthrough.</span>
                </div>

                {/* Honeypot: hidden from users, catches naive bots. */}
                <div className="hp" aria-hidden="true">
                  <label htmlFor="company_url">Company URL</label>
                  <input
                    id="company_url"
                    name="company_url"
                    tabIndex={-1}
                    autoComplete="off"
                    value={values.company_url}
                    onChange={(e) => set("company_url", e.target.value)}
                  />
                </div>

                <div className={`field${errors.consent ? " field--error" : ""}`}>
                  <label style={{ display: "flex", gap: 10, alignItems: "flex-start", fontWeight: 400 }}>
                    <input
                      type="checkbox"
                      checked={values.consent}
                      onChange={(e) => set("consent", e.target.checked)}
                      style={{ width: 18, height: 18, marginTop: 3, accentColor: "var(--ofs-iron)" }}
                      aria-describedby={errors.consent ? "consent-err" : undefined}
                    />
                    <span className="w-muted" style={{ fontSize: "var(--w-fs-sm)" }}>
                      I'm happy for Offensor to contact me about my request. We'll only use your details to
                      respond. <span className="req">*</span>
                    </span>
                  </label>
                  {errors.consent ? (
                    <span className="field__err" id="consent-err">
                      {errors.consent}
                    </span>
                  ) : null}
                </div>

                <div>
                  <Button type="submit" variant="primary" size="lg" arrow>
                    {state === "submitting" ? "Sending…" : "Request a demo"}
                  </Button>
                </div>
              </form>
            )}
          </div>

          <aside>
            <div className="aside-card">
              <h4>What to expect</h4>
              <ul className="prose" style={{ listStyle: "none", padding: 0, display: "grid", gap: 14 }}>
                <li className="feature">
                  <span className="feature__dot">
                    <Layers size={15} />
                  </span>
                  <span className="feature__text" style={{ fontSize: "var(--w-fs-sm)" }}>
                    A walkthrough of the live platform, tailored to your context.
                  </span>
                </li>
                <li className="feature">
                  <span className="feature__dot">
                    <Shield size={15} />
                  </span>
                  <span className="feature__text" style={{ fontSize: "var(--w-fs-sm)" }}>
                    A straight answer on fit — including what's shipped and what's on the roadmap.
                  </span>
                </li>
                <li className="feature">
                  <span className="feature__dot">
                    <Lock size={15} />
                  </span>
                  <span className="feature__text" style={{ fontSize: "var(--w-fs-sm)" }}>
                    Your details are stored securely and used only to respond.
                  </span>
                </li>
              </ul>
              <hr className="w-divider" style={{ margin: "18px 0" }} />
              <p className="w-muted" style={{ fontSize: "0.8125rem" }}>
                Onward delivery to email and CRM is being connected; today your request is durably recorded by the
                platform and actioned by the team.
              </p>
            </div>
          </aside>
        </div>
      </Section>
    </>
  );
}
