import { useState } from "react";
import { useAuth } from "../auth.js";
import type { OrgOption } from "../api.js";
import { navigate } from "../router.js";

export function Login() {
  const { login } = useAuth();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [options, setOptions] = useState<OrgOption[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(orgId?: string) {
    setBusy(true);
    setError(null);
    try {
      const r = await login(email, password, orgId);
      if (r.kind === "org_selection_required") setOptions(r.options);
      else navigate("#/");
    } catch (e) {
      setError(e instanceof Error ? e.message : "sign in failed");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="cx-login">
      <div className="cx-login__brandside">
        <div className="cx-row" style={{ gap: 12 }}>
          <img className="cx-login__mark" src="/offensor-mark.svg" alt="Offensor" />
          <span style={{ fontWeight: 600, fontSize: 20 }}>Offensor</span>
        </div>
        <div className="cx-login__tag">The security command platform. We play the attacker. You win.</div>
        <ul className="cx-login__pts">
          <li>Authorised assessment orchestration across six domains</li>
          <li>Signed, independently verifiable evidence</li>
          <li>Continuous validation, benchmarking and honest risk forecasting</li>
        </ul>
      </div>
      <div className="cx-login__formside">
        <div className="cx-login__card">
          <h1 className="cx-h1" style={{ marginBottom: 6 }}>Sign in</h1>
          <p className="cx-sub" style={{ marginTop: 0 }}>Access your Offensor command console.</p>

          {error ? <div className="cx-error" role="alert" style={{ marginBottom: 14 }}>{error}</div> : null}

          {!options ? (
            <form onSubmit={(e) => { e.preventDefault(); void submit(); }} className="cx-stack">
              <label className="ofs-field">
                <span className="ofs-label">Work email</span>
                <input className="ofs-input" type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} required />
              </label>
              <label className="ofs-field">
                <span className="ofs-label">Password</span>
                <input className="ofs-input" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
              </label>
              <button className="ofs-btn ofs-btn--primary" type="submit" disabled={busy}>{busy ? "Signing in…" : "Sign in"}</button>
            </form>
          ) : (
            <div className="cx-stack">
              <p className="cx-hint">Select an organisation to continue.</p>
              {options.map((o) => (
                <button key={o.orgId} type="button" className="ofs-btn ofs-btn--ghost" onClick={() => void submit(o.orgId)} disabled={busy}>
                  {o.name ?? o.orgId} {o.role ? <span className="cx-muted">· {o.role}</span> : null}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
