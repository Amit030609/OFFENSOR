import { useState } from "react";
import { navigate } from "../../router.js";
import { usePlatformAuth } from "../platformAuth.js";
import { platformApi, PlatformApiError } from "../platformClient.js";

function AuthShell({ title, sub, children, foot }: { title: string; sub: string; children: React.ReactNode; foot?: React.ReactNode }) {
  return (
    <div className="cx-login">
      <div className="cx-login__brandside">
        <div className="cx-row" style={{ gap: 12 }}>
          <img className="cx-login__mark" src="/offensor-mark.svg" alt="Offensor" />
          <span style={{ fontWeight: 600, fontSize: 20 }}>Offensor</span>
          <span className="cx-badge cx-badge--neutral" style={{ marginLeft: 6 }}>Platform</span>
        </div>
        <div>
          <div className="cx-eyebrow" style={{ color: "var(--ofs-iron)", marginBottom: 14 }}>FOUNDER CONTROL PLANE</div>
          <div className="cx-login__tag">Super Admin control plane.</div>
          <ul className="cx-login__pts" style={{ marginTop: 28 }}>
            <li>Operate the platform: customers, users and access</li>
            <li>Separate, audited administration — isolated from customer data</li>
            <li>Secure single-use activation, MFA and session control</li>
          </ul>
        </div>
        <div className="cx-login__status">
          <span className="cx-live-dot" aria-hidden /> Isolated control plane · audited
        </div>
      </div>
      <div className="cx-login__formside">
        <div className="cx-login__card">
          <h1 className="cx-h1" style={{ marginBottom: 6 }}>{title}</h1>
          <p className="cx-sub" style={{ marginTop: 0 }}>{sub}</p>
          {children}
          {foot ? <div style={{ marginTop: 18 }}>{foot}</div> : null}
        </div>
      </div>
    </div>
  );
}

export function PlatformLogin() {
  const { login } = usePlatformAuth();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [mfa, setMfa] = useState(false);
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit() {
    setBusy(true);
    setError(null);
    try {
      const r = await login(email, password, mfa ? code : undefined);
      if (r.kind === "mfa_required") {
        setMfa(true);
        setError(null);
      } else {
        navigate("#/platform/dashboard");
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "sign in failed");
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthShell
      title="Super Admin sign in"
      sub="Access the Offensor platform administration console."
      foot={
        <p className="cx-hint" style={{ margin: 0 }}>
          First time? <a href="#/platform/activate">Activate your Founder account</a> ·{" "}
          <a href="#/platform/recover">Recover access</a>
        </p>
      }
    >
      {error ? <div className="cx-error" role="alert" style={{ marginBottom: 14 }}>{error}</div> : null}
      <form onSubmit={(e) => { e.preventDefault(); void submit(); }} className="cx-stack">
        <label className="ofs-field">
          <span className="ofs-label">Email</span>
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
          {busy ? "Signing in…" : mfa ? "Verify &amp; sign in" : "Sign in"}
        </button>
      </form>
    </AuthShell>
  );
}

export function PlatformActivate() {
  const { login } = usePlatformAuth();
  const [token, setToken] = useState("");
  const [email, setEmail] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);

  async function submit() {
    setError(null);
    if (password.length < 12) { setError("Choose a password of at least 12 characters."); return; }
    if (password !== confirm) { setError("Passwords do not match."); return; }
    setBusy(true);
    try {
      await platformApi.activate({ token: token.trim(), email: email.trim(), password, displayName: displayName.trim() });
      // Provisioned — sign straight in (no MFA yet on a brand-new account).
      const r = await login(email.trim(), password);
      if (r.kind === "authenticated") { navigate("#/platform/dashboard"); return; }
      setDone(true);
    } catch (e) {
      if (e instanceof PlatformApiError && e.status === 409) {
        setError("A Founder account already exists. Use sign in or recovery instead.");
      } else {
        setError(e instanceof Error ? e.message : "activation failed");
      }
    } finally {
      setBusy(false);
    }
  }

  if (done) {
    return (
      <AuthShell title="Account activated" sub="Your Founder Super Admin account is ready.">
        <p className="cx-hint">You can now sign in.</p>
        <button className="ofs-btn ofs-btn--primary" onClick={() => navigate("#/platform")}>Go to sign in</button>
      </AuthShell>
    );
  }

  return (
    <AuthShell
      title="Activate Founder account"
      sub="One-time setup using your secure activation token."
      foot={<p className="cx-hint" style={{ margin: 0 }}>Already activated? <a href="#/platform">Sign in</a></p>}
    >
      {error ? <div className="cx-error" role="alert" style={{ marginBottom: 14 }}>{error}</div> : null}
      <p className="cx-hint" style={{ marginTop: 0 }}>
        Paste the activation token from <code>platform-bootstrap-init</code>. It is used once and never stored in plain text.
      </p>
      <form onSubmit={(e) => { e.preventDefault(); void submit(); }} className="cx-stack">
        <label className="ofs-field">
          <span className="ofs-label">Activation token</span>
          <input className="ofs-input" type="password" autoComplete="off" value={token} onChange={(e) => setToken(e.target.value)} required />
        </label>
        <label className="ofs-field">
          <span className="ofs-label">Your name</span>
          <input className="ofs-input" value={displayName} onChange={(e) => setDisplayName(e.target.value)} required />
        </label>
        <label className="ofs-field">
          <span className="ofs-label">Email</span>
          <input className="ofs-input" type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} required />
        </label>
        <label className="ofs-field">
          <span className="ofs-label">Password</span>
          <input className="ofs-input" type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
          <span className="cx-hint">Minimum 12 characters.</span>
        </label>
        <label className="ofs-field">
          <span className="ofs-label">Confirm password</span>
          <input className="ofs-input" type="password" autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} required />
        </label>
        <button className="ofs-btn ofs-btn--primary" type="submit" disabled={busy}>{busy ? "Activating…" : "Activate &amp; sign in"}</button>
      </form>
    </AuthShell>
  );
}

export function PlatformRecover() {
  const [token, setToken] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);

  async function submit() {
    setError(null);
    if (password.length < 12) { setError("Choose a password of at least 12 characters."); return; }
    if (password !== confirm) { setError("Passwords do not match."); return; }
    setBusy(true);
    try {
      await platformApi.recover(token.trim(), password);
      setDone(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : "recovery failed");
    } finally {
      setBusy(false);
    }
  }

  if (done) {
    return (
      <AuthShell title="Access recovered" sub="Your password has been reset and MFA cleared.">
        <p className="cx-hint">Sign in with your new password, then re-enrol MFA from Security.</p>
        <button className="ofs-btn ofs-btn--primary" onClick={() => navigate("#/platform")}>Go to sign in</button>
      </AuthShell>
    );
  }

  return (
    <AuthShell
      title="Recover access"
      sub="Use a one-time recovery token to reset your password."
      foot={<p className="cx-hint" style={{ margin: 0 }}><a href="#/platform">Back to sign in</a></p>}
    >
      {error ? <div className="cx-error" role="alert" style={{ marginBottom: 14 }}>{error}</div> : null}
      <p className="cx-hint" style={{ marginTop: 0 }}>
        Paste the recovery token from <code>platform-recovery-init</code>. It expires in one hour and can be used once.
      </p>
      <form onSubmit={(e) => { e.preventDefault(); void submit(); }} className="cx-stack">
        <label className="ofs-field">
          <span className="ofs-label">Recovery token</span>
          <input className="ofs-input" type="password" autoComplete="off" value={token} onChange={(e) => setToken(e.target.value)} required />
        </label>
        <label className="ofs-field">
          <span className="ofs-label">New password</span>
          <input className="ofs-input" type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
        </label>
        <label className="ofs-field">
          <span className="ofs-label">Confirm new password</span>
          <input className="ofs-input" type="password" autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} required />
        </label>
        <button className="ofs-btn ofs-btn--primary" type="submit" disabled={busy}>{busy ? "Resetting…" : "Reset password"}</button>
      </form>
    </AuthShell>
  );
}
