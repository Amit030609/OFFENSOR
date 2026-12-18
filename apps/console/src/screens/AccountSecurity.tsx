import { useState } from "react";
import { PageHead, Card, Badge, Loading, ErrorNote, useToast } from "../components/ui.js";
import { useAsync } from "../hooks.js";
import { api, ApiError, type MfaEnrolment } from "../api.js";

/**
 * Self-service account security for the signed-in customer: enrol, confirm and
 * disable their own TOTP multi-factor authentication. Personal — it affects only
 * the current user, never other members.
 */
export function AccountSecurity() {
  const toast = useToast();
  const status = useAsync(() => api.mfaStatus(), []);
  const [enrolment, setEnrolment] = useState<MfaEnrolment | null>(null);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function begin() {
    setError(null);
    setBusy(true);
    try {
      const r = await api.mfaBegin();
      setEnrolment(r.enrolment);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Could not start MFA enrolment.");
    } finally {
      setBusy(false);
    }
  }

  async function confirm() {
    setError(null);
    setBusy(true);
    try {
      await api.mfaConfirm(code.trim());
      setEnrolment(null);
      setCode("");
      toast.push("ok", "Multi-factor authentication enabled");
      status.reload();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "That code was not accepted.");
    } finally {
      setBusy(false);
    }
  }

  async function disable() {
    setBusy(true);
    try {
      await api.mfaDisable();
      toast.push("ok", "Multi-factor authentication disabled");
      status.reload();
    } catch (e) {
      toast.push("error", e instanceof ApiError ? e.message : "Could not disable MFA.");
    } finally {
      setBusy(false);
    }
  }

  const enabled = status.data?.mfa.enabled ?? false;

  return (
    <div>
      <PageHead
        eyebrow="Account"
        title="Security"
        sub="Protect your account with multi-factor authentication. This applies to you alone; your administrator manages organisation-wide access separately."
      />

      {status.error ? <ErrorNote message={status.error} /> : null}
      {status.loading && !status.data ? <Loading /> : null}

      {status.data ? (
        <div className="cx-grid cx-grid--2">
          <Card title="Multi-factor authentication" actions={<Badge kind={enabled ? "ok" : "neutral"}>{enabled ? "Enabled" : "Not enabled"}</Badge>}>
            {error ? <ErrorNote message={error} /> : null}

            {enabled ? (
              <>
                <p className="cx-muted" style={{ marginTop: 0 }}>
                  Your account requires a one-time code from your authenticator app at sign-in.
                </p>
                <button className="ofs-btn ofs-btn--danger ofs-btn--sm" onClick={() => void disable()} disabled={busy}>
                  Disable MFA
                </button>
              </>
            ) : enrolment ? (
              <div className="cx-stack">
                <p className="cx-muted" style={{ margin: 0 }}>
                  Add this secret to your authenticator app (e.g. 1Password, Google Authenticator), then enter the current code to confirm.
                </p>
                <div className="ofs-field">
                  <span className="ofs-label">Setup key</span>
                  <code style={{ wordBreak: "break-all", fontSize: 13 }}>{enrolment.secret}</code>
                </div>
                <label className="ofs-field">
                  <span className="ofs-label">Authentication code</span>
                  <input className="ofs-input" inputMode="numeric" autoComplete="one-time-code" placeholder="6-digit code"
                    value={code} onChange={(e) => setCode(e.target.value)} />
                </label>
                <div className="cx-row" style={{ gap: 8 }}>
                  <button className="ofs-btn ofs-btn--primary ofs-btn--sm" onClick={() => void confirm()} disabled={busy || !code}>Confirm & enable</button>
                  <button className="ofs-btn ofs-btn--ghost ofs-btn--sm" onClick={() => { setEnrolment(null); setCode(""); }} disabled={busy}>Cancel</button>
                </div>
              </div>
            ) : (
              <>
                <p className="cx-muted" style={{ marginTop: 0 }}>
                  Require a time-based one-time code in addition to your password. Strongly recommended for every account.
                </p>
                <button className="ofs-btn ofs-btn--primary ofs-btn--sm" onClick={() => void begin()} disabled={busy}>Set up MFA</button>
              </>
            )}
          </Card>

          <Card title="Password">
            <p className="cx-muted" style={{ marginTop: 0 }}>
              To change your password, sign out and use <a href="#/recover">Recover access</a> with a token from your administrator. Direct password change arrives with the account-settings update.
            </p>
          </Card>
        </div>
      ) : null}
    </div>
  );
}
