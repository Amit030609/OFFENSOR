import { useState } from "react";
import { useAuth } from "../auth.js";
import type { OrgOption } from "../api.js";
import { navigate } from "../router.js";

export function Login() {
  const { login, expired, clearExpired } = useAuth();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [options, setOptions] = useState<OrgOption[] | null>(null);
  const [mfa, setMfa] = useState(false);
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(orgId?: string) {
    setBusy(true);
    setError(null);
    clearExpired();
    try {
      const r = await login(email, password, orgId, mfa ? code : undefined);
      if (r.kind === "mfa_required") {
        setMfa(true);
      } else if (r.kind === "org_selection_required") {
        setOptions(r.options);
      } else {
        navigate("#/");
      }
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
        <div>
          <div className="cx-eyebrow" style={{ color: "var(--ofs-iron)", marginBottom: 14 }}>SECURITY COMMAND PLATFORM</div>
          <div className="cx-login__tag">We play the attacker. You win.</div>
          <ul className="cx-login__pts" style={{ marginTop: 28 }}>
            <li>Authorised assessment orchestration across six domains</li>
            <li>Signed, independently verifiable evidence</li>
            <li>Continuous validation, benchmarking and honest risk forecasting</li>
            <li>One Command Centre over your entire security posture</li>
          </ul>
        </div>
        <div className="cx-login__status">
          <span className="cx-live-dot" aria-hidden /> Platform operational · app.offensor.com
        </div>
      </div>
      <div className="cx-login__formside">
        <div className="cx-login__card">
          <h1 className="cx-h1" style={{ marginBottom: 6 }}>Sign in</h1>
          <p className="cx-sub" style={{ marginTop: 0 }}>Access your Offensor command console.</p>

          {expired ? (
            <div className="cx-error" role="status" style={{ marginBottom: 14 }}>
              Your session expired. Please sign in again.
            </div>
          ) : null}
          {error ? <div className="cx-error" role="alert" style={{ marginBottom: 14 }}>{error}</div> : null}

          {!options ? (
            <form onSubmit={(e) => { e.preventDefault(); void submit(); }} className="cx-stack">
              <label className="ofs-field">
                <span className="ofs-label">Work email</span>
                <input className="ofs-input" type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} required disabled={mfa} />
              </label>
              <label className="ofs-field">
                <span className="ofs-label">Password</span>
                <input className="ofs-input" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required disabled={mfa} />
              </label>
              {mfa ? (
                <label className="ofs-field">
                  <span className="ofs-label">Authentication code</span>
                  <input className="ofs-input" inputMode="numeric" autoComplete="one-time-code" placeholder="6-digit code" value={code} onChange={(e) => setCode(e.target.value)} required autoFocus />
                  <span className="cx-hint">Enter the code from your authenticator app.</span>
                </label>
              ) : null}
              <button className="ofs-btn ofs-btn--primary" type="submit" disabled={busy}>
                {busy ? "Signing in…" : mfa ? "Verify & sign in" : "Sign in"}
              </button>
              <p className="cx-hint" style={{ margin: 0 }}>
                Have an invitation? <a href="#/accept">Activate your account</a> ·{" "}
                <a href="#/recover">Forgot password?</a>
              </p>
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
