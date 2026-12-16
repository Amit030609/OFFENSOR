import { useState } from "react";
import { useAuth } from "../auth.js";
import { navigate } from "../router.js";
import type { OrgOption } from "../api.js";
import { Spinner } from "../components/ui.js";

const DEMO_EMAIL = "security.lead@meridian-demo.offensor.com";
const DEMO_PASSWORD = "proof-demo-password-2026";

export function Login() {
  const { login } = useAuth();
  const [email, setEmail] = useState(DEMO_EMAIL);
  const [password, setPassword] = useState(DEMO_PASSWORD);
  const [orgs, setOrgs] = useState<OrgOption[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(orgId?: string) {
    setBusy(true);
    setError(null);
    try {
      const result = await login(email, password, orgId);
      if (result.kind === "org_selection_required") {
        setOrgs(result.options);
      } else {
        navigate("#/");
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "sign-in failed");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="ofs-root proof-login">
      <aside className="proof-login__hero">
        <div className="proof-login__hero-brand">
          <img src="/offensor-mark.svg" alt="" className="proof-login__brandmark-light" />
          <span style={{ fontWeight: 600, fontSize: 18 }}>Offensor</span>
        </div>
        <div>
          <div className="ofs-eyebrow" style={{ color: "#8b919c" }}>Offensor Proof</div>
          <p className="proof-login__claim">Evidence you can verify, not just believe.</p>
          <p style={{ color: "#aeb4bf", maxWidth: "42ch", fontSize: 14 }}>
            Every finding is cryptographically signed, bound to its artefacts by a Merkle root,
            and independently verifiable — offline, with public keys alone.
          </p>
        </div>
        <div style={{ color: "#6b7280", fontSize: 12, fontFamily: "var(--ofs-font-mono)" }}>offensor.evidence/v1 · Ed25519 · SHA-256</div>
      </aside>

      <section className="proof-login__panel">
        <form
          className="proof-login__form ofs-stack"
          onSubmit={(e) => { e.preventDefault(); void submit(); }}
        >
          <div>
            <h1 className="ofs-h1">Sign in</h1>
            <p className="ofs-muted" style={{ marginTop: 6 }}>Access your organisation's evidence console.</p>
          </div>

          {!orgs ? (
            <>
              <label className="ofs-field">
                <span className="ofs-label">Email</span>
                <input className="ofs-input" type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} required />
              </label>
              <label className="ofs-field">
                <span className="ofs-label">Password</span>
                <input className="ofs-input" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
              </label>
              {error ? <div className="proof-error" role="alert">{error}</div> : null}
              <button className="ofs-btn ofs-btn--primary" type="submit" disabled={busy}>
                {busy ? <Spinner /> : "Continue"}
              </button>
            </>
          ) : (
            <div className="ofs-stack">
              <div className="ofs-label">Choose an organisation</div>
              {orgs.map((o) => (
                <button key={o.orgId} type="button" className="ofs-btn ofs-btn--ghost" style={{ justifyContent: "space-between" }} onClick={() => void submit(o.orgId)} disabled={busy}>
                  <span>{o.name ?? o.orgId}</span>
                  <span className="ofs-muted" style={{ fontSize: 12 }}>{o.role ?? ""}</span>
                </button>
              ))}
              {error ? <div className="proof-error" role="alert">{error}</div> : null}
            </div>
          )}

          <div className="proof-login__demo">
            <strong>Demonstration account.</strong> Pre-filled with labelled demo data for the Meridian
            Financial sample tenant. Replace with your own credentials in production.
          </div>
        </form>
      </section>
    </div>
  );
}
