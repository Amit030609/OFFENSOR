import { useState } from "react";
import { PageHead, Card, Badge, Field, ErrorNote, useToast } from "../../components/ui.js";
import { usePlatformAuth } from "../platformAuth.js";
import { platformApi, PlatformApiError } from "../platformClient.js";

export function PlatformSecurity() {
  const { session, refresh } = usePlatformAuth();
  const toast = useToast();
  const [enrolment, setEnrolment] = useState<{ secret: string; otpauthUri: string } | null>(null);
  const [code, setCode] = useState("");
  const [disableCode, setDisableCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const mfaEnabled = session?.mfaEnabled ?? false;

  async function begin() {
    setErr(null); setBusy(true);
    try { setEnrolment(await platformApi.mfaBegin()); }
    catch (e) { setErr(e instanceof Error ? e.message : "could not start enrolment"); }
    finally { setBusy(false); }
  }
  async function confirm() {
    setErr(null); setBusy(true);
    try {
      await platformApi.mfaConfirm(code.trim());
      toast.push("ok", "MFA enabled");
      setEnrolment(null); setCode("");
      await refresh();
    } catch (e) {
      setErr(e instanceof PlatformApiError ? e.message : "could not confirm code");
    } finally { setBusy(false); }
  }
  async function disable() {
    setErr(null); setBusy(true);
    try {
      await platformApi.mfaDisable(disableCode.trim());
      toast.push("ok", "MFA disabled");
      setDisableCode("");
      await refresh();
    } catch (e) {
      setErr(e instanceof PlatformApiError ? e.message : "could not disable MFA");
    } finally { setBusy(false); }
  }

  return (
    <div>
      <PageHead
        eyebrow="Security"
        title="Account security"
        sub="Protect your Founder Super Admin account with multi-factor authentication."
      />
      <div className="cx-grid cx-grid--2">
        <Card title="Signed in as">
          <div style={{ fontWeight: 600 }}>{session?.displayName}</div>
          <div className="cx-muted">{session?.email}</div>
          <div style={{ marginTop: 8 }} className="cx-row">
            {session?.isFounder ? <Badge kind="ok">Founder</Badge> : null}
            <Badge kind={mfaEnabled ? "ok" : "declining"}>{mfaEnabled ? "MFA enabled" : "MFA not enabled"}</Badge>
          </div>
        </Card>

        <Card title="Multi-factor authentication">
          {err ? <ErrorNote message={err} /> : null}
          {!mfaEnabled ? (
            !enrolment ? (
              <>
                <p className="cx-muted" style={{ marginTop: 0 }}>Add a time-based one-time passcode (TOTP) using an authenticator app.</p>
                <button className="ofs-btn ofs-btn--primary" onClick={() => void begin()} disabled={busy}>Set up MFA</button>
              </>
            ) : (
              <div className="cx-stack">
                <p className="cx-muted" style={{ marginTop: 0 }}>
                  Add this account to your authenticator app (Google Authenticator, 1Password, Authy…), then enter the 6-digit code.
                </p>
                <Field label="Secret key (manual entry)">
                  <input className="ofs-input" readOnly value={enrolment.secret} onFocus={(e) => e.currentTarget.select()} />
                </Field>
                <Field label="Or add via this otpauth URI">
                  <input className="ofs-input" readOnly value={enrolment.otpauthUri} onFocus={(e) => e.currentTarget.select()} />
                </Field>
                <Field label="Authentication code">
                  <input className="ofs-input" inputMode="numeric" placeholder="6-digit code" value={code} onChange={(e) => setCode(e.target.value)} />
                </Field>
                <button className="ofs-btn ofs-btn--primary" onClick={() => void confirm()} disabled={busy}>Confirm &amp; enable</button>
              </div>
            )
          ) : (
            <div className="cx-stack">
              <p className="cx-muted" style={{ marginTop: 0 }}>MFA is active. To disable it, confirm a current code.</p>
              <Field label="Authentication code">
                <input className="ofs-input" inputMode="numeric" placeholder="6-digit code" value={disableCode} onChange={(e) => setDisableCode(e.target.value)} />
              </Field>
              <button className="ofs-btn ofs-btn--danger" onClick={() => void disable()} disabled={busy}>Disable MFA</button>
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}
