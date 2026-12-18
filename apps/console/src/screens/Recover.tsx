import { useState } from "react";
import { api, ApiError } from "../api.js";
import { navigate, hashParam } from "../router.js";

/**
 * Customer password recovery. The user pastes a single-use recovery token
 * (issued by an operator until a customer email provider is configured) and
 * sets a new password. On success, MFA is cleared and existing sessions revoked,
 * and they are sent to sign in.
 */
export function Recover() {
  const [token, setToken] = useState(() => hashParam("token") ?? "");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);

  async function submit() {
    setError(null);
    if (password.length < 10) { setError("Choose a password of at least 10 characters."); return; }
    if (password !== confirm) { setError("Passwords do not match."); return; }
    setBusy(true);
    try {
      await api.recoverConsume(token.trim(), password);
      setDone(true);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Recovery failed.");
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
        <div className="cx-login__tag">Regain access to your Offensor account.</div>
      </div>
      <div className="cx-login__formside">
        <div className="cx-login__card">
          {done ? (
            <>
              <h1 className="cx-h1" style={{ marginBottom: 6 }}>Password reset</h1>
              <p className="cx-sub" style={{ marginTop: 0 }}>Your password has been reset and any multi-factor authentication cleared.</p>
              <p className="cx-hint">Sign in with your new password, then re-enrol MFA from Account security.</p>
              <button className="ofs-btn ofs-btn--primary" onClick={() => navigate("#/login")}>Go to sign in</button>
            </>
          ) : (
            <>
              <h1 className="cx-h1" style={{ marginBottom: 6 }}>Recover access</h1>
              <p className="cx-sub" style={{ marginTop: 0 }}>Use a one-time recovery token to set a new password.</p>
              {error ? <div className="cx-error" role="alert" style={{ marginBottom: 14 }}>{error}</div> : null}
              <p className="cx-hint" style={{ marginTop: 0 }}>
                Ask your Offensor administrator for a recovery token if you don't have one. It expires in one hour and can be used once.
              </p>
              <form onSubmit={(e) => { e.preventDefault(); void submit(); }} className="cx-stack">
                <label className="ofs-field">
                  <span className="ofs-label">Recovery token</span>
                  <input className="ofs-input" type="password" autoComplete="off" value={token} onChange={(e) => setToken(e.target.value)} required />
                </label>
                <label className="ofs-field">
                  <span className="ofs-label">New password</span>
                  <input className="ofs-input" type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
                  <span className="cx-hint">Minimum 10 characters.</span>
                </label>
                <label className="ofs-field">
                  <span className="ofs-label">Confirm new password</span>
                  <input className="ofs-input" type="password" autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} required />
                </label>
                <button className="ofs-btn ofs-btn--primary" type="submit" disabled={busy}>{busy ? "Resetting…" : "Reset password"}</button>
                <p className="cx-hint" style={{ margin: 0 }}><a href="#/login">Back to sign in</a></p>
              </form>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
