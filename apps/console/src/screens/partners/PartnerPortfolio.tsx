import { useState } from "react";
import {
  api,
  type PortfolioEntry,
  type PartnerEvidenceView,
} from "../../api.js";
import { useAsync } from "../../hooks.js";
import { PageHead, Card, Tile, Badge, Field, Loading, ErrorNote, Empty, Drawer, SeverityBar, useToast } from "../../components/ui.js";
import { relTime, shortId, titleCase } from "../../format.js";

const LINK_BADGE: Record<string, string> = { active: "active", pending: "running", revoked: "revoked", rejected: "failed" };
const SEV_BADGE: Record<string, string> = { critical: "failed", high: "failed", medium: "running", low: "neutral", info: "neutral" };

export function PartnerPortfolio() {
  const portfolio = useAsync(() => api.partnerPortfolio(), []);
  const customers = useAsync(() => api.partnerCustomers(), []);
  const benchmark = useAsync(() => api.partnerBenchmark(), []);
  const toast = useToast();
  const [busy, setBusy] = useState<string | null>(null);
  const [newCustomer, setNewCustomer] = useState("");
  const [drill, setDrill] = useState<PortfolioEntry | null>(null);

  function reloadAll() { portfolio.reload(); customers.reload(); benchmark.reload(); }
  async function run(key: string, fn: () => Promise<unknown>, ok: string) {
    setBusy(key);
    try { await fn(); toast.push("ok", ok); reloadAll(); }
    catch (e) { toast.push("error", e instanceof Error ? e.message : "failed"); }
    finally { setBusy(null); }
  }

  const entries = portfolio.data?.portfolio ?? [];
  const links = customers.data?.links ?? [];
  const pending = links.filter((l) => l.status === "pending");
  const bench = benchmark.data?.benchmark;

  return (
    <>
      <PageHead
        eyebrow="Partners"
        title="Customer portfolio"
        sub="Portfolio-level visibility across the customers who have explicitly linked your organisation. You see only the categories each customer has consented to share. Findings, evidence, reports and other tenant data require an explicit, customer-authorised delegation — they are never auto-inherited."
      />

      {bench ? (
        <Card title="Portfolio benchmark" actions={<span className="cx-hint">Anonymised · min cohort {bench.minCohort}</span>}>
          {bench.sufficient ? (
            <>
              <div className="cx-grid cx-grid--3" style={{ marginBottom: 12 }}>
                <Tile label="Customers in cohort" value={String(bench.cohortSize)} meta="posture-consented" />
                <Tile label="Open findings (total)" value={String(bench.totalCurrentFindings ?? 0)} meta="across cohort" />
                <Tile label="Avg per customer" value={String(bench.averageFindingsPerCustomer ?? 0)} meta="findings" />
              </div>
              {bench.bySeverity ? <SeverityBar counts={bench.bySeverity} /> : null}
              <p className="cx-hint" style={{ marginBottom: 0 }}>{bench.note}</p>
            </>
          ) : (
            <Empty title="Not enough customers to benchmark" hint={bench.note} />
          )}
        </Card>
      ) : null}

      <Card title="Request a customer link" actions={<span className="cx-hint">The customer must approve before any portfolio data appears.</span>}>
        <div className="cx-row" style={{ gap: 8, alignItems: "flex-end" }}>
          <Field label="Customer organisation ID" hint="Ask the customer for their Offensor organisation ID. They approve the link and choose what to share.">
            <input className="ofs-input" style={{ minWidth: 300 }} placeholder="org_…" value={newCustomer} onChange={(e) => setNewCustomer(e.target.value)} />
          </Field>
          <button
            className="ofs-btn ofs-btn--primary"
            disabled={busy === "req" || !newCustomer.trim()}
            onClick={() => { void run("req", () => api.requestPartnerLink(newCustomer.trim()), "Link request sent — awaiting customer approval"); setNewCustomer(""); }}
          >{busy === "req" ? "Requesting…" : "Request link"}</button>
        </div>
      </Card>

      {pending.length > 0 ? (
        <Card title="Pending link requests" pad0>
          <table className="cx-table">
            <thead><tr><th>Customer</th><th>Status</th><th>Requested</th><th /></tr></thead>
            <tbody>
              {pending.map((l) => (
                <tr key={l.id}>
                  <td className="cx-mono">{shortId(l.customerOrgId)}</td>
                  <td><Badge kind={LINK_BADGE[l.status] ?? "neutral"}>{titleCase(l.status)}</Badge></td>
                  <td className="cx-muted">{relTime(l.createdAt)}</td>
                  <td>
                    <button className="ofs-btn ofs-btn--ghost ofs-btn--sm" disabled={busy === `w:${l.id}`} onClick={() => void run(`w:${l.id}`, () => api.withdrawPartnerLink(l.id), "Request withdrawn")}>Withdraw</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      ) : null}

      {portfolio.loading ? <Loading /> : portfolio.error ? <ErrorNote message={portfolio.error} /> : entries.length === 0 ? (
        <Empty
          title="No linked customers yet"
          hint="When a customer approves your link request, their consented portfolio summary appears here. Nothing is shared until they explicitly approve and choose the categories."
        />
      ) : (
        <div className="cx-grid cx-grid--2">
          {entries.map((e) => <PortfolioCard key={e.linkId} entry={e} onDrill={() => setDrill(e)} />)}
        </div>
      )}

      {drill ? <EvidenceDrawer entry={drill} onClose={() => setDrill(null)} /> : null}
    </>
  );
}

function Consent({ on, label }: { on: boolean; label: string }) {
  return <span className="cx-row" style={{ gap: 6, alignItems: "center", fontSize: 12 }}><span className={`cx-dot-sev ${on ? "sev-low" : ""}`} style={{ background: on ? "var(--ofs-success)" : "var(--ofs-line)" }} /> {label}</span>;
}

function PortfolioCard({ entry, onDrill }: { entry: PortfolioEntry; onDrill: () => void }) {
  const scopes = new Set(entry.portfolioScopes);
  const name = entry.identity?.name ?? shortId(entry.customerOrgId);
  const gov = entry.deployment?.separatelyGoverned;
  return (
    <Card
      title={name}
      actions={entry.accountStatus ? <Badge kind={entry.accountStatus === "active" ? "active" : "neutral"}>{titleCase(entry.accountStatus)}</Badge> : null}
    >
      <div className="cx-row" style={{ gap: 12, flexWrap: "wrap", marginBottom: 10 }}>
        <Consent on={scopes.has("identity")} label="Identity" />
        <Consent on={scopes.has("status")} label="Status" />
        <Consent on={scopes.has("products")} label="Products" />
        <Consent on={scopes.has("deployment")} label="Deployment" />
        <Consent on={scopes.has("posture")} label="Posture" />
        <Consent on={scopes.has("commercial")} label="Commercial" />
      </div>

      {entry.products && entry.products.length > 0 ? (
        <div className="cx-row" style={{ gap: 6, flexWrap: "wrap", marginBottom: 10 }}>
          {entry.products.map((p) => <Badge key={p} kind="neutral">{titleCase(p)}</Badge>)}
        </div>
      ) : null}

      {entry.deployment ? (
        <p className="cx-hint" style={{ marginTop: 0 }}>
          Deployment: <strong>{titleCase(entry.deployment.model)}</strong>{entry.deployment.region ? ` · ${entry.deployment.region}` : ""}
          {gov ? <> · <Badge kind="gated">Separately governed</Badge></> : null}
        </p>
      ) : null}

      {entry.posture ? (
        <div style={{ marginBottom: 8 }}>
          <div className="cx-tile__label" style={{ marginBottom: 6 }}>Authorised posture summary — {entry.posture.currentFindings} open findings</div>
          <SeverityBar counts={entry.posture.bySeverity} />
        </div>
      ) : gov ? (
        <p className="cx-hint">Posture withheld — this customer runs a separately-governed sovereign environment.</p>
      ) : null}

      {entry.commercial ? <p className="cx-hint" style={{ marginBottom: 0 }}>{entry.commercial.note}</p> : null}

      <div className="cx-row" style={{ marginTop: 10 }}>
        <button className="ofs-btn ofs-btn--ghost ofs-btn--sm" onClick={onDrill}>View delegated evidence →</button>
      </div>
    </Card>
  );
}

function EvidenceDrawer({ entry, onClose }: { entry: PortfolioEntry; onClose: () => void }) {
  const name = entry.identity?.name ?? shortId(entry.customerOrgId);
  const ev = useAsync(() => api.partnerCustomerEvidence(entry.customerOrgId), [entry.customerOrgId]);
  const items: PartnerEvidenceView[] = ev.data?.result.items ?? [];

  return (
    <Drawer title={`Delegated evidence — ${name}`} onClose={onClose}>
      <p className="cx-hint" style={{ marginTop: 0 }}>
        This data is accessible only because the customer granted your organisation an explicit, active delegation for Proof evidence. Signing keys, signatures and Merkle roots are never exposed to partners. Every access is recorded in the customer's audit log.
      </p>
      {ev.loading ? <Loading /> : ev.error ? (
        <ErrorNote message={ev.error} />
      ) : items.length === 0 ? (
        <Empty title="No evidence returned" hint="Either there is no evidence in scope, or your delegation does not cover it." />
      ) : (
        <table className="cx-table">
          <thead><tr><th>Finding</th><th>Severity</th><th>Status</th><th>Issued</th></tr></thead>
          <tbody>
            {items.map((i) => (
              <tr key={i.id}>
                <td>{i.finding || shortId(i.findingId)}<div className="cx-hint">{i.classification}</div></td>
                <td><Badge kind={SEV_BADGE[i.severity] ?? "neutral"}>{titleCase(i.severity)}</Badge></td>
                <td><Badge kind={i.status === "fixed" ? "ok" : i.proven ? "running" : "neutral"}>{titleCase(i.status)}</Badge></td>
                <td className="cx-muted">{relTime(i.issued ?? i.createdAt)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </Drawer>
  );
}
