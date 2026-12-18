import { useEffect, useState } from "react";
import { useAuth } from "../auth.js";
import { api, ApiError, type InvitationPreview } from "../api.js";
import { navigate, hashParam } from "../router.js";

/**
 * Invitation acceptance / first-time account activation. The invitee arrives via
 * an invitation link (#/accept?token=…) or pastes the token. They set their OWN
 * password; on success we sign them straight in and send them to onboarding.
 */
export function AcceptInvite() {
  const { login } = useAuth();
  const [token, setToken] = useState(() => hashParam("token") ?? "");
  const [preview, setPreview] = useState<InvitationPreview | null>(null);
  const [checking, setChecking] = useState(false);
  const [displayName, setDisplayName] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function check(t: string) {
    setError(null);
    setPreview(null);
    if (!t.trim()) return;
    setChecking(true);
    try {
      const r = await api.previewInvitation(t.trim());
      setPreview(r.invitation);
      setDisplayName(r.invitation.displayName);
      if (!r.invitation.valid) setError(r.invitation.reason ?? "This invitation is no longer valid.");
    } catch (e) {
      setError(e instanceof ApiError && e.status === 404 ? "No invitation matches that link." : "Could not load the invitation.");
    } finally {
      setChecking(false);
    }
  }

  // Auto-check a token supplied in the link.
  useEffect(() => {
    const t = hashParam("token");
    if (t) void check(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function submit() {
    setError(null);
    if (password.length < 10) { setError("Choose a password of at least 10 characters."); return; }
    if (password !== confirm) { setError("Passwords do not match."); return; }
    setBusy(true);
    try {
      const email = preview?.email;
      await api.acceptInvitation({ token: token.trim(), password, displayName: displayName.trim() });
      // Provisioned — sign straight in and go to onboarding.
      if (email) {
        const r = await login(email, password);
        if (r.kind === "authenticated") { navigate("#/welcome"); return; }
        // If MFA somehow applies on a brand-new account, fall through to sign-in.
      }
      navigate("#/login");
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Activation failed.");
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
        <div className="cx-login__tag">Welcome to Offensor. Let's get your account set up.</div>
        <ul className="cx-login__pts">
          <li>Set your own password — only you ever know it</li>
          <li>Add multi-factor authentication once you're in</li>
          <li>Your organisation's data is isolated and yours alone</li>
        </ul>
      </div>
      <div className="cx-login__formside">
        <div className="cx-login__card">
          <h1 className="cx-h1" style={{ marginBottom: 6 }}>Activate your account</h1>
          <p className="cx-sub" style={{ marginTop: 0 }}>
            {preview?.valid
              ? <>You've been invited to <strong>{preview.orgName}</strong> as <strong>{preview.role}</strong>.</>
              : "Enter your invitation token to begin."}
          </p>

          {error ? <div className="cx-error" role="alert" style={{ marginBottom: 14 }}>{error}</div> : null}

          <form onSubmit={(e) => { e.preventDefault(); void submit(); }} className="cx-stack">
            {!hashParam("token") ? (
              <label className="ofs-field">
                <span className="ofs-label">Invitation token</span>
                <input className="ofs-input" type="password" autoComplete="off" value={token}
                  onChange={(e) => setToken(e.target.value)} onBlur={() => void check(token)} required />
                <span className="cx-hint">{checking ? "Checking…" : "Paste the token from your invitation."}</span>
              </label>
            ) : null}

            {preview?.valid ? (
              <>
                <label className="ofs-field">
                  <span className="ofs-label">Email</span>
                  <input className="ofs-input" value={preview.email} readOnly disabled />
                </label>
                <label className="ofs-field">
                  <span className="ofs-label">Your name</span>
                  <input className="ofs-input" value={displayName} onChange={(e) => setDisplayName(e.target.value)} required />
                </label>
                <label className="ofs-field">
                  <span className="ofs-label">Create a password</span>
                  <input className="ofs-input" type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
                  <span className="cx-hint">Minimum 10 characters.</span>
                </label>
                <label className="ofs-field">
                  <span className="ofs-label">Confirm password</span>
                  <input className="ofs-input" type="password" autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} required />
                </label>
                <button className="ofs-btn ofs-btn--primary" type="submit" disabled={busy}>
                  {busy ? "Activating…" : "Activate & sign in"}
                </button>
              </>
            ) : (
              !hashParam("token")
                ? <button className="ofs-btn ofs-btn--ghost" type="button" onClick={() => void check(token)} disabled={checking || !token}>Check invitation</button>
                : null
            )}
            <p className="cx-hint" style={{ margin: 0 }}>Already have an account? <a href="#/login">Sign in</a></p>
          </form>
        </div>
      </div>
    </div>
  );
}
