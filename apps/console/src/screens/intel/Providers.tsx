import { useState } from "react";
import { api, type ModelProviderView } from "../../api.js";
import { useAsync } from "../../hooks.js";
import { PageHead, Card, Tile, Badge, Field, Loading, ErrorNote, Drawer, useToast } from "../../components/ui.js";

const STATUS_BADGE: Record<string, string> = {
  configured: "ok", awaiting_credentials: "running", not_configured: "neutral", error: "failed", disabled: "neutral",
};
const STATUS_LABEL: Record<string, string> = {
  configured: "Configured", awaiting_credentials: "Awaiting credentials", not_configured: "Not configured", error: "Error", disabled: "Disabled",
};

type Run = (key: string, fn: () => Promise<unknown>, ok: string) => Promise<void>;

/**
 * Optional model-provider backends. The analysis engine is deterministic and
 * needs no model; a provider is purely an enhancement used to re-narrate a
 * brief. A real provider is "not configured" until an operator connects it
 * (→ awaiting credentials) and provisions an opaque credential handle
 * (→ configured). No secret is ever stored — only a reference.
 */
export function Providers() {
  const providers = useAsync(() => api.intelProviders(), []);
  const toast = useToast();
  const [busy, setBusy] = useState<string | null>(null);
  const [provisionKey, setProvisionKey] = useState<string | null>(null);

  const run: Run = async (key, fn, ok) => {
    setBusy(key);
    try { await fn(); toast.push("ok", ok); providers.reload(); }
    catch (e) { toast.push("error", e instanceof Error ? e.message : "failed"); }
    finally { setBusy(null); }
  };

  const list = providers.data?.providers ?? [];
  const configured = list.filter((p) => p.status === "configured").length;
  const awaiting = list.filter((p) => p.status === "awaiting_credentials").length;

  return (
    <>
      <PageHead
        eyebrow="Intel · Model providers"
        title="Model providers"
        sub="Connect an optional large-language-model provider to rephrase brief narratives. This never changes a brief's findings, which are produced deterministically from your real records. A provider is awaiting-credentials until an operator provisions an opaque handle to your secret manager."
      />

      <div className="cx-grid cx-grid--3" style={{ marginBottom: "var(--ofs-sp-5)" }}>
        <Tile label="Providers" value={list.length} meta="in the catalogue" />
        <Tile label="Configured" value={configured} meta="available to rephrase" />
        <Tile label="Awaiting credentials" value={awaiting} meta="connected, not yet live" />
      </div>

      {providers.loading ? <Loading /> : providers.error ? <ErrorNote message={providers.error} /> : (
        <Card pad0>
          <table className="cx-table">
            <thead><tr><th>Provider</th><th>Role</th><th>Status</th><th /></tr></thead>
            <tbody>
              {list.map((p) => <ProviderRow key={p.providerKey} p={p} busy={busy} run={run} onProvision={setProvisionKey} />)}
            </tbody>
          </table>
        </Card>
      )}

      <p className="cx-hint" style={{ padding: "10px 2px", margin: 0, maxWidth: "80ch" }}>
        Offensor never stores a provider secret — only an opaque reference to your secret manager. A configured
        provider is used solely to rephrase the narrative of a brief; it cannot add, remove or alter a finding, a
        citation or an ATT&amp;CK mapping. With no provider configured, briefs are produced entirely by the
        deterministic engine.
      </p>

      {provisionKey ? (
        <ProvisionDrawer providerKey={provisionKey} onClose={() => setProvisionKey(null)} busy={busy} run={run} />
      ) : null}
    </>
  );
}

function ProviderRow({ p, busy, run, onProvision }: {
  p: ModelProviderView; busy: string | null; run: Run; onProvision: (k: string) => void;
}) {
  const b = `p:${p.providerKey}`;
  return (
    <tr>
      <td>
        {p.name}
        <div className="cx-hint">{p.summary}</div>
      </td>
      <td className="cx-muted" style={{ fontSize: 12, maxWidth: 280 }}>{p.note}</td>
      <td>
        <Badge kind={STATUS_BADGE[p.status] ?? "neutral"}>{STATUS_LABEL[p.status] ?? p.status}</Badge>
        {p.available ? <div className="cx-hint" style={{ color: "var(--ofs-success)" }}>available</div> : null}
      </td>
      <td>
        <div className="cx-row" style={{ gap: 6, flexWrap: "wrap", justifyContent: "flex-end" }}>
          {p.status === "not_configured" || p.status === "disabled" ? (
            <button className="ofs-btn ofs-btn--ghost ofs-btn--sm" disabled={busy === b}
              onClick={() => void run(b, () => api.configureIntelProvider(p.providerKey), "Recorded — awaiting credentials")}>Connect</button>
          ) : (
            <>
              {!p.credentialsProvisioned ? (
                <button className="ofs-btn ofs-btn--ghost ofs-btn--sm" disabled={busy === b}
                  onClick={() => onProvision(p.providerKey)}>Provision credentials</button>
              ) : null}
              <button className="ofs-btn ofs-btn--ghost ofs-btn--sm" disabled={busy === b}
                onClick={() => void run(b, () => api.disableIntelProvider(p.providerKey), "Disabled")}>Disable</button>
            </>
          )}
        </div>
      </td>
    </tr>
  );
}

function ProvisionDrawer({ providerKey, onClose, busy, run }: {
  providerKey: string; onClose: () => void; busy: string | null; run: Run;
}) {
  const [ref, setRef] = useState("");
  const b = `p:${providerKey}`;
  return (
    <Drawer title={`Provision credentials — ${providerKey}`} onClose={onClose}>
      <div style={{ padding: "var(--ofs-sp-4) var(--ofs-sp-5)" }}>
        <p className="cx-muted" style={{ marginTop: 0 }}>
          Offensor never stores the model key itself. Provide an opaque reference to the credential in your secret
          manager (for example <code>secretmanager://offensor/{providerKey}#v1</code>). Recording it marks the
          provider configured so briefs may be re-narrated.
        </p>
        <Field label="Credential reference" hint="A handle only — not the secret value.">
          <input className="ofs-input" value={ref} onChange={(e) => setRef(e.target.value)}
            placeholder={`secretmanager://offensor/${providerKey}#v1`} />
        </Field>
        <div className="cx-row" style={{ marginTop: 12 }}>
          <button className="ofs-btn ofs-btn--primary" disabled={busy === b || !ref.trim()}
            onClick={() => void run(b, () => api.provisionIntelProvider(providerKey, ref.trim()), "Credentials recorded").then(onClose)}>
            {busy === b ? "Saving…" : "Save reference"}
          </button>
          <button className="ofs-btn ofs-btn--ghost" onClick={onClose}>Cancel</button>
        </div>
      </div>
    </Drawer>
  );
}
