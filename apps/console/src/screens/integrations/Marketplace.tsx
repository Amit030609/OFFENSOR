import { useState } from "react";
import { api, type ConnectionView, type IntegrationsOverview } from "../../api.js";
import { useAsync } from "../../hooks.js";
import { PageHead, Card, Tile, Badge, Field, Loading, ErrorNote, Drawer, useToast } from "../../components/ui.js";
import { relTime, titleCase } from "../../format.js";

const STATUS_BADGE: Record<string, string> = {
  connected: "ok", awaiting_credentials: "running", not_connected: "neutral", error: "failed", disabled: "neutral",
};
const STATUS_LABEL: Record<string, string> = {
  connected: "Connected", awaiting_credentials: "Awaiting credentials", not_connected: "Not connected", error: "Error", disabled: "Disabled",
};

type Run = (key: string, fn: () => Promise<unknown>, ok: string) => Promise<void>;

/**
 * The integration marketplace — one governed place to connect Offensor to the
 * rest of the security stack. Connecting a real connector records it as
 * "awaiting credentials"; it only becomes operational once credentials are
 * provisioned out-of-band. The gateway refuses to run a non-operational
 * connector, so nothing here fabricates an integration. The simulated demo
 * connector is the only source operational without credentials, and everything
 * it produces is clearly labelled.
 */
export function Marketplace() {
  const overview = useAsync(() => api.integrationsOverview(), []);
  const toast = useToast();
  const [busy, setBusy] = useState<string | null>(null);
  const [provisionKey, setProvisionKey] = useState<string | null>(null);

  const run: Run = async (key, fn, ok) => {
    setBusy(key);
    try { await fn(); toast.push("ok", ok); overview.reload(); }
    catch (e) { toast.push("error", e instanceof Error ? e.message : "failed"); }
    finally { setBusy(null); }
  };

  return (
    <>
      <PageHead
        eyebrow="Integrations · Marketplace"
        title="Integration marketplace"
        sub="Connect Offensor to your SIEM, ticketing, cloud-security, scanner, identity and messaging tools through one registry, gateway and orchestrator. Findings flow in; alerts and tickets flow out — all with one permission model and one audit trail."
      />

      {overview.loading ? <Loading /> : overview.error ? <ErrorNote message={overview.error} /> : overview.data ? (
        <MarketplaceBody data={overview.data.overview} busy={busy} run={run} onProvision={setProvisionKey} />
      ) : null}

      {provisionKey ? (
        <ProvisionDrawer
          connectorKey={provisionKey}
          onClose={() => setProvisionKey(null)}
          busy={busy}
          run={run}
        />
      ) : null}
    </>
  );
}

function MarketplaceBody({ data, busy, run, onProvision }: {
  data: IntegrationsOverview; busy: string | null; run: Run; onProvision: (k: string) => void;
}) {
  const t = data.totals;
  return (
    <>
      <div className="cx-grid cx-grid--4" style={{ marginBottom: "var(--ofs-sp-5)" }}>
        <Tile label="Connectors" value={t.connectors} meta="in the catalogue" />
        <Tile label="Operational" value={t.operational} meta="running real or demo data" />
        <Tile label="Awaiting credentials" value={t.awaitingCredentials} meta="connected, not yet live" />
        <Tile label="Ingested findings" value={data.findings.total} meta={data.findings.simulatedOnly ? "demonstration only" : "normalised & de-duplicated"} />
      </div>

      {data.groups.map((g) => (
        <Card key={g.category} title={g.label} actions={<span className="cx-hint">{g.connectors.length} connector{g.connectors.length === 1 ? "" : "s"}</span>} pad0>
          <table className="cx-table">
            <thead><tr><th>Connector</th><th>Does</th><th>Status</th><th /></tr></thead>
            <tbody>
              {g.connectors.map((c) => <ConnectorRow key={c.connectorKey} c={c} busy={busy} run={run} onProvision={onProvision} />)}
            </tbody>
          </table>
        </Card>
      ))}

      <p className="cx-hint" style={{ padding: "10px 2px", margin: 0, maxWidth: "80ch" }}>
        Real connectors require credentials and, where relevant, a commercial agreement. Connecting one records it as <strong>awaiting credentials</strong>; it is operational only once an operator provisions credentials for this organisation, and the gateway refuses to run a connector that is not operational. The <em>simulated demo</em> connector exists only to demonstrate the workflow with clearly-labelled data. No secret material is stored in Offensor — only an opaque reference to your secret manager.
      </p>
    </>
  );
}

function ConnectorRow({ c, busy, run, onProvision }: {
  c: ConnectionView; busy: string | null; run: Run; onProvision: (k: string) => void;
}) {
  const isSim = c.connectorKey === "simulated";
  const b = `c:${c.connectorKey}`;
  const canIngest = c.directions.includes("ingest");
  const canDispatch = c.directions.includes("dispatch");
  return (
    <tr>
      <td>
        {c.name}{isSim ? <Badge kind="draft">demo</Badge> : null}
        <div className="cx-hint">{c.summary}</div>
      </td>
      <td className="cx-muted" style={{ fontSize: 12 }}>
        {c.directions.map((d) => titleCase(d)).join(" · ")}
      </td>
      <td>
        <Badge kind={STATUS_BADGE[c.status] ?? "neutral"}>{STATUS_LABEL[c.status] ?? c.status}</Badge>
        {c.operational ? <div className="cx-hint" style={{ color: "var(--ofs-success)" }}>operational</div> : null}
        {c.lastJobAt ? <div className="cx-hint">last run {relTime(c.lastJobAt)}</div> : null}
      </td>
      <td>
        <div className="cx-row" style={{ gap: 6, flexWrap: "wrap", justifyContent: "flex-end" }}>
          {c.status === "not_connected" || c.status === "disabled" ? (
            <button className="ofs-btn ofs-btn--ghost ofs-btn--sm" disabled={busy === b}
              onClick={() => void run(b, () => api.connectConnector(c.connectorKey), isSim ? "Demo connector connected" : "Recorded — awaiting credentials")}>Connect</button>
          ) : (
            <>
              {!isSim && !c.credentialsProvisioned ? (
                <button className="ofs-btn ofs-btn--ghost ofs-btn--sm" disabled={busy === b}
                  onClick={() => onProvision(c.connectorKey)}>Provision credentials</button>
              ) : null}
              {c.operational && canIngest ? (
                <button className="ofs-btn ofs-btn--primary ofs-btn--sm" disabled={busy === b}
                  onClick={() => void run(b, async () => {
                    const { job } = await api.runIngest(c.connectorKey);
                    if (job.status !== "succeeded") throw new Error(`ingest ${job.status}${job.error ? `: ${job.error}` : ""}`);
                  }, "Ingest complete")}>Ingest</button>
              ) : null}
              {c.operational && canDispatch ? (
                <button className="ofs-btn ofs-btn--ghost ofs-btn--sm" disabled={busy === b}
                  onClick={() => void run(b, async () => {
                    const { job } = await api.runDispatch(c.connectorKey, [
                      { ref: "demo-1", title: "Public storage bucket", severity: "critical" },
                      { ref: "demo-2", title: "Repeated failed admin logins", severity: "high" },
                    ]);
                    if (job.status !== "succeeded") throw new Error(`dispatch ${job.status}${job.error ? `: ${job.error}` : ""}`);
                  }, "Dispatch complete")}>Dispatch</button>
              ) : null}
              <button className="ofs-btn ofs-btn--ghost ofs-btn--sm" disabled={busy === b}
                onClick={() => void run(b, () => api.disconnectConnector(c.connectorKey), "Disconnected")}>Disconnect</button>
            </>
          )}
        </div>
      </td>
    </tr>
  );
}

function ProvisionDrawer({ connectorKey, onClose, busy, run }: {
  connectorKey: string; onClose: () => void; busy: string | null; run: Run;
}) {
  const [ref, setRef] = useState("");
  const b = `c:${connectorKey}`;
  return (
    <Drawer title={`Provision credentials — ${connectorKey}`} onClose={onClose}>
      <div style={{ padding: "var(--ofs-sp-4) var(--ofs-sp-5)" }}>
        <p className="cx-muted" style={{ marginTop: 0 }}>
          Offensor never stores a secret itself. Provide an opaque reference to the credential in your secret
          manager (for example <code>secretmanager://offensor/{connectorKey}#v1</code>). Recording it marks the
          connector operational so the gateway may run it.
        </p>
        <Field label="Credential reference" hint="A handle only — not the secret value.">
          <input className="ofs-input" value={ref} onChange={(e) => setRef(e.target.value)}
            placeholder={`secretmanager://offensor/${connectorKey}#v1`} />
        </Field>
        <div className="cx-row" style={{ marginTop: 12 }}>
          <button className="ofs-btn ofs-btn--primary" disabled={busy === b || !ref.trim()}
            onClick={() => void run(b, () => api.provisionConnector(connectorKey, ref.trim()), "Credentials recorded").then(onClose)}>
            {busy === b ? "Saving…" : "Save reference"}
          </button>
          <button className="ofs-btn ofs-btn--ghost" onClick={onClose}>Cancel</button>
        </div>
      </div>
    </Drawer>
  );
}
