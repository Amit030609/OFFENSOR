import { useState } from "react";
import {
  api, type MonitorKind, type IntelCategory, type DwProvider, type MonitorStatus,
  MONITOR_KINDS, PERSONAL_MONITOR_KINDS, INTEL_CATEGORIES,
} from "../../api.js";
import { useAsync } from "../../hooks.js";
import { PageHead, Card, Badge, Field, Loading, ErrorNote, useToast } from "../../components/ui.js";
import { relTime, titleCase } from "../../format.js";

const PROVIDER_BADGE: Record<string, string> = {
  connected: "ok", awaiting_credentials: "running", not_connected: "neutral", error: "failed", disabled: "neutral",
};
const PROVIDER_LABEL: Record<string, string> = {
  connected: "Connected", awaiting_credentials: "Awaiting credentials", not_connected: "Not connected", error: "Error", disabled: "Disabled",
};
const MON_BADGE: Record<string, string> = { active: "active", paused: "neutral" };

type Run = (k: string, fn: () => Promise<unknown>, ok: string) => Promise<void>;

/**
 * Monitoring configuration — what the organisation watches, and which lawful
 * intelligence sources feed it. Monitoring a named person (executive/employee)
 * requires an explicit recorded consent acknowledgement. Connecting a real
 * provider records it as "awaiting credentials" — it is never shown operational
 * until licensed credentials and a commercial agreement exist. Only the
 * built-in simulated demo source produces (clearly-labelled) data today.
 */
export function Monitoring() {
  const monitors = useAsync(() => api.darkwatchMonitors(), []);
  const providers = useAsync(() => api.darkwatchProviders(), []);
  const toast = useToast();
  const [busy, setBusy] = useState<string | null>(null);

  const run: Run = async (key, fn, ok) => {
    setBusy(key);
    try { await fn(); toast.push("ok", ok); monitors.reload(); providers.reload(); }
    catch (e) { toast.push("error", e instanceof Error ? e.message : "failed"); }
    finally { setBusy(null); }
  };

  const connected = (providers.data?.providers ?? []).filter((p) => p.status === "connected").length;

  return (
    <>
      <PageHead
        eyebrow="DarkWatch · Monitoring"
        title="Monitoring configuration"
        sub="Tell DarkWatch what to watch for your organisation, then connect the lawful intelligence sources that feed it. A collection run queries only connected sources for the categories each supports — unconnected sources are skipped, never faked."
        actions={
          <button
            className="ofs-btn ofs-btn--primary"
            disabled={busy === "collect" || connected === 0}
            title={connected === 0 ? "Connect a source first" : "Run a collection across connected sources"}
            onClick={() => void run("collect", () => api.runCollection(), "Collection complete")}
          >{busy === "collect" ? "Collecting…" : "Run collection"}</button>
        }
      />

      <AddMonitor busy={busy} run={run} />

      <Card title="Monitors" actions={<span className="cx-hint">{monitors.data?.monitors.length ?? 0} configured</span>} pad0>
        {monitors.loading ? <div style={{ padding: 16 }}><Loading /></div> : monitors.error ? <div style={{ padding: 16 }}><ErrorNote message={monitors.error} /></div> : (monitors.data?.monitors.length ?? 0) === 0 ? (
          <p className="cx-muted" style={{ padding: "var(--ofs-sp-4) var(--ofs-sp-5)", margin: 0 }}>No monitors yet. Add your organisation name, primary domains and brands above to begin.</p>
        ) : (
          <table className="cx-table">
            <thead><tr><th>Watched entity</th><th>Type</th><th>Categories</th><th>Status</th><th /></tr></thead>
            <tbody>
              {monitors.data!.monitors.map((m) => (
                <tr key={m.id}>
                  <td>{m.label ?? m.value}{m.label ? <div className="cx-hint">{m.value}</div> : null}</td>
                  <td className="cx-muted">{titleCase(m.kind.replace(/_/g, " "))}{PERSONAL_MONITOR_KINDS.includes(m.kind) ? <Badge kind="draft">consent</Badge> : null}</td>
                  <td className="cx-muted" style={{ fontSize: 12 }}>{m.categories.map((c) => titleCase(c.replace(/_/g, " "))).join(", ") || "—"}</td>
                  <td><Badge kind={MON_BADGE[m.status] ?? "neutral"}>{titleCase(m.status)}</Badge></td>
                  <td>
                    <div className="cx-row" style={{ gap: 6 }}>
                      <button className="ofs-btn ofs-btn--ghost ofs-btn--sm" disabled={busy === `m:${m.id}`} onClick={() => void run(`m:${m.id}`, () => api.setMonitorStatus(m.id, (m.status === "active" ? "paused" : "active") as MonitorStatus), "Monitor updated")}>{m.status === "active" ? "Pause" : "Resume"}</button>
                      <button className="ofs-btn ofs-btn--ghost ofs-btn--sm" disabled={busy === `m:${m.id}`} onClick={() => void run(`m:${m.id}`, () => api.deleteMonitor(m.id), "Monitor removed")}>Remove</button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>

      <Card title="Intelligence sources" actions={<span className="cx-hint">{connected} connected · {providers.data?.providers.length ?? 0} available</span>} pad0>
        {providers.loading ? <div style={{ padding: 16 }}><Loading /></div> : providers.error ? <div style={{ padding: 16 }}><ErrorNote message={providers.error} /></div> : (
          <table className="cx-table">
            <thead><tr><th>Provider</th><th>Coverage</th><th>Status</th><th /></tr></thead>
            <tbody>
              {(providers.data?.providers ?? []).map((p) => <ProviderRow key={p.providerKey} p={p} busy={busy} run={run} />)}
            </tbody>
          </table>
        )}
        <p className="cx-hint" style={{ padding: "10px 14px", margin: 0 }}>
          Real providers require licensed credentials and a commercial agreement. Connecting one here records the integration as <strong>awaiting credentials</strong> — it will not collect until those are supplied, and DarkWatch never presents a provider claim as a verified breach. The <em>simulated demo</em> source exists only to demonstrate the workflow with clearly-labelled sample data.
        </p>
      </Card>
    </>
  );
}

function ProviderRow({ p, busy, run }: { p: DwProvider; busy: string | null; run: Run }) {
  const isSim = p.providerKey === "simulated_demo";
  return (
    <tr>
      <td>
        {p.name}{isSim ? <Badge kind="draft">demo</Badge> : null}
        <div className="cx-hint">{p.summary}</div>
      </td>
      <td className="cx-muted" style={{ fontSize: 12 }}>{p.categories.map((c) => titleCase(c.replace(/_/g, " "))).join(", ")}</td>
      <td>
        <Badge kind={PROVIDER_BADGE[p.status] ?? "neutral"}>{PROVIDER_LABEL[p.status] ?? p.status}</Badge>
        {p.lastCollectionAt ? <div className="cx-hint">last {relTime(p.lastCollectionAt)}</div> : null}
      </td>
      <td>
        {p.status === "not_connected" ? (
          <button className="ofs-btn ofs-btn--ghost ofs-btn--sm" disabled={busy === `p:${p.providerKey}`} onClick={() => void run(`p:${p.providerKey}`, () => api.connectProvider(p.providerKey), isSim ? "Demo source connected" : "Integration recorded — awaiting credentials")}>Connect</button>
        ) : (
          <button className="ofs-btn ofs-btn--ghost ofs-btn--sm" disabled={busy === `p:${p.providerKey}`} onClick={() => void run(`p:${p.providerKey}`, () => api.disconnectProvider(p.providerKey), "Disconnected")}>Disconnect</button>
        )}
      </td>
    </tr>
  );
}

function AddMonitor({ busy, run }: { busy: string | null; run: Run }) {
  const [kind, setKind] = useState<MonitorKind>("domain");
  const [value, setValue] = useState("");
  const [label, setLabel] = useState("");
  const [cats, setCats] = useState<IntelCategory[]>(["dark_web_exposure", "credential_exposure"]);
  const [consent, setConsent] = useState(false);
  const isPersonal = PERSONAL_MONITOR_KINDS.includes(kind);

  function toggleCat(c: IntelCategory) {
    setCats((prev) => prev.includes(c) ? prev.filter((x) => x !== c) : [...prev, c]);
  }

  return (
    <Card title="Add a monitor">
      <div className="cx-grid cx-grid--2">
        <Field label="What to watch" hint="Your organisation name, a domain, a brand, an email domain, a supplier, an IP range, or a keyword.">
          <select className="ofs-select" value={kind} onChange={(e) => setKind(e.target.value as MonitorKind)}>
            {MONITOR_KINDS.map((k) => <option key={k} value={k}>{titleCase(k.replace(/_/g, " "))}</option>)}
          </select>
        </Field>
        <Field label="Value">
          <input className="ofs-input" value={value} onChange={(e) => setValue(e.target.value)} placeholder={kind === "domain" ? "acme.example" : kind === "executive" ? "Jane Doe" : "value to monitor"} />
        </Field>
      </div>
      <Field label="Label (optional)">
        <input className="ofs-input" value={label} onChange={(e) => setLabel(e.target.value)} placeholder="A friendly name for this monitor" />
      </Field>
      <Field label="Intelligence categories" hint="At least one. These determine which sources are queried for this monitor.">
        <div className="cx-row" style={{ flexWrap: "wrap", gap: 8 }}>
          {INTEL_CATEGORIES.map((c) => (
            <label key={c} className="cx-row" style={{ gap: 6, alignItems: "center", fontSize: 13, background: cats.includes(c) ? "var(--ofs-accent-soft,#eef1ff)" : "var(--ofs-surface-2,#f3f3f1)", padding: "4px 10px", borderRadius: 999, cursor: "pointer" }}>
              <input type="checkbox" checked={cats.includes(c)} onChange={() => toggleCat(c)} />
              {titleCase(c.replace(/_/g, " "))}
            </label>
          ))}
        </div>
      </Field>
      {isPersonal ? (
        <label className="cx-row" style={{ gap: 8, alignItems: "flex-start", marginTop: 4, background: "#fff7e6", border: "1px solid #f0c674", borderRadius: 8, padding: "10px 12px" }}>
          <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} style={{ marginTop: 3 }} />
          <span style={{ fontSize: 13 }}><strong>Consent acknowledgement required.</strong> Monitoring a named individual requires a recorded, lawful basis. I confirm this person has been notified or there is a documented authorisation for monitoring them.</span>
        </label>
      ) : null}
      <div className="cx-row" style={{ marginTop: 12 }}>
        <button
          className="ofs-btn ofs-btn--primary"
          disabled={busy === "add" || !value.trim() || cats.length === 0 || (isPersonal && !consent)}
          onClick={() => void run("add", () => api.createMonitor({
            kind, value: value.trim(), ...(label.trim() ? { label: label.trim() } : {}),
            categories: cats, ...(isPersonal ? { consentAck: consent } : {}),
          }), "Monitor added").then(() => { setValue(""); setLabel(""); setConsent(false); })}
        >{busy === "add" ? "Adding…" : "Add monitor"}</button>
      </div>
    </Card>
  );
}
