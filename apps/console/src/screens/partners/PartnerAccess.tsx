import { useState } from "react";
import {
  api,
  ALL_PORTFOLIO_SCOPES,
  type PartnerLink,
  type PortfolioScope,
  type Delegation,
  type DelegationAction,
} from "../../api.js";
import { useAsync } from "../../hooks.js";
import { PageHead, Card, Badge, Field, Loading, ErrorNote, Empty, useToast } from "../../components/ui.js";
import { relTime, shortId, titleCase } from "../../format.js";

const LINK_BADGE: Record<string, string> = { active: "active", pending: "running", revoked: "revoked", rejected: "failed" };
const ACTIONS: DelegationAction[] = ["read", "export", "write", "manage"];
const PRODUCTS = ["proof", "engine", "arena", "forecast", "compliance", "trust", "elite", "darkwatch", "*"];
const SCOPE_HINT: Record<PortfolioScope, string> = {
  identity: "Organisation name & identity",
  status: "Account status",
  products: "Provisioned products",
  deployment: "Deployment model & region",
  posture: "Aggregate posture summary",
  commercial: "Commercial / account information",
};

export function PartnerAccess() {
  const incoming = useAsync(() => api.incomingPartners(), []);
  const granted = useAsync(() => api.grantedDelegations(), []);
  const history = useAsync(() => api.partnerAccessHistory(), []);
  const toast = useToast();
  const [busy, setBusy] = useState<string | null>(null);

  function reloadAll() { incoming.reload(); granted.reload(); history.reload(); }
  async function run(key: string, fn: () => Promise<unknown>, ok: string) {
    setBusy(key);
    try { await fn(); toast.push("ok", ok); reloadAll(); }
    catch (e) { toast.push("error", e instanceof Error ? e.message : "failed"); }
    finally { setBusy(null); }
  }

  const links = incoming.data?.links ?? [];
  const active = links.filter((l) => l.status === "active");

  return (
    <>
      <PageHead
        eyebrow="Partners"
        title="Partner access management"
        sub="You are in control. Partners see only the portfolio categories you approve, and they cannot read your findings, evidence, reports or inventories without an explicit delegation you grant here. Every delegation is revocable immediately, and every cross-tenant access is recorded in your audit log."
      />

      {incoming.loading ? <Loading /> : incoming.error ? <ErrorNote message={incoming.error} /> : links.length === 0 ? (
        <Card title="Partner links"><Empty title="No partners have requested access" hint="When a partner requests to link your organisation, their request appears here for your approval. Nothing is shared until you approve." /></Card>
      ) : (
        <Card title="Partner links" pad0>
          <table className="cx-table">
            <thead><tr><th>Partner</th><th>Status</th><th>Shared categories</th><th>Decided</th><th /></tr></thead>
            <tbody>
              {links.map((l) => <LinkRow key={l.id} link={l} busy={busy} run={run} />)}
            </tbody>
          </table>
        </Card>
      )}

      <GrantSection activeLinks={active} busy={busy} run={run} />

      {granted.loading ? <Card title="Granted delegations"><Loading /></Card> : granted.error ? <Card title="Granted delegations"><ErrorNote message={granted.error} /></Card> : (
        <Card title="Granted delegations" pad0>
          {(granted.data?.delegations ?? []).length === 0 ? (
            <p className="cx-muted" style={{ padding: "var(--ofs-sp-4) var(--ofs-sp-5)", margin: 0 }}>No delegations granted. Partners have no access to your tenant data until you grant one.</p>
          ) : (
            <table className="cx-table">
              <thead><tr><th>Partner</th><th>Product</th><th>Actions</th><th>Scope</th><th>Expires</th><th>Status</th><th /></tr></thead>
              <tbody>
                {(granted.data?.delegations ?? []).map((d) => <DelegationRow key={d.id} d={d} busy={busy} run={run} />)}
              </tbody>
            </table>
          )}
        </Card>
      )}

      <Card title="Cross-tenant access history" actions={<span className="cx-hint">Immutable audit — partner activity in your tenant</span>} pad0>
        {history.loading ? <div style={{ padding: 16 }}><Loading /></div> : history.error ? <div style={{ padding: 16 }}><ErrorNote message={history.error} /></div> : (history.data?.history ?? []).length === 0 ? (
          <p className="cx-muted" style={{ padding: "var(--ofs-sp-4) var(--ofs-sp-5)", margin: 0 }}>No partner access activity recorded yet.</p>
        ) : (
          <table className="cx-table">
            <thead><tr><th>When</th><th>Actor</th><th>Action</th><th>Outcome</th></tr></thead>
            <tbody>
              {(history.data?.history ?? []).map((h) => (
                <tr key={h.id}>
                  <td className="cx-muted">{relTime(h.at)}</td>
                  <td>{h.actorLabel || "—"}</td>
                  <td className="cx-mono">{h.action}</td>
                  <td><Badge kind={h.outcome === "deny" || h.outcome === "failure" ? "failed" : "ok"}>{titleCase(h.outcome)}</Badge></td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>
    </>
  );
}

type Run = (k: string, fn: () => Promise<unknown>, ok: string) => Promise<void>;

function LinkRow({ link, busy, run }: { link: PartnerLink; busy: string | null; run: Run }) {
  const [editing, setEditing] = useState(false);
  const [scopes, setScopes] = useState<Set<PortfolioScope>>(new Set(link.portfolioScopes));

  function toggle(s: PortfolioScope) {
    setScopes((prev) => { const next = new Set(prev); if (next.has(s)) next.delete(s); else next.add(s); return next; });
  }

  return (
    <>
      <tr>
        <td className="cx-mono">{shortId(link.partnerOrgId)}</td>
        <td><Badge kind={LINK_BADGE[link.status] ?? "neutral"}>{titleCase(link.status)}</Badge></td>
        <td>
          {link.status === "active"
            ? <div className="cx-row" style={{ gap: 4, flexWrap: "wrap" }}>{link.portfolioScopes.map((s) => <Badge key={s} kind="neutral">{titleCase(s)}</Badge>)}</div>
            : <span className="cx-muted">—</span>}
        </td>
        <td className="cx-muted">{link.decidedAt ? relTime(link.decidedAt) : "—"}</td>
        <td>
          <div className="cx-row" style={{ gap: 6 }}>
            {link.status === "pending" ? (
              <>
                <button className="ofs-btn ofs-btn--primary ofs-btn--sm" disabled={busy === `a:${link.id}`} onClick={() => void run(`a:${link.id}`, () => api.approvePartner(link.id, [...scopes]), "Partner link approved")}>Approve</button>
                <button className="ofs-btn ofs-btn--ghost ofs-btn--sm" disabled={busy === `r:${link.id}`} onClick={() => void run(`r:${link.id}`, () => api.revokePartner(link.id), "Request rejected")}>Reject</button>
              </>
            ) : link.status === "active" ? (
              <>
                <button className="ofs-btn ofs-btn--ghost ofs-btn--sm" onClick={() => setEditing((v) => !v)}>{editing ? "Cancel" : "Edit sharing"}</button>
                <button className="ofs-btn ofs-btn--ghost ofs-btn--sm" disabled={busy === `r:${link.id}`} onClick={() => void run(`r:${link.id}`, () => api.revokePartner(link.id), "Partner link revoked")}>Revoke</button>
              </>
            ) : <span className="cx-muted">—</span>}
          </div>
        </td>
      </tr>
      {(link.status === "pending" || (link.status === "active" && editing)) ? (
        <tr>
          <td colSpan={5} style={{ background: "var(--ofs-surface-2, #f6f6f4)" }}>
            <div style={{ padding: "4px 2px" }}>
              <div className="cx-tile__label" style={{ marginBottom: 8 }}>Choose which portfolio categories this partner may see</div>
              <div className="cx-row" style={{ gap: 14, flexWrap: "wrap" }}>
                {ALL_PORTFOLIO_SCOPES.map((s) => (
                  <label key={s} className="cx-row" style={{ gap: 6, alignItems: "center", fontSize: 13 }}>
                    <input type="checkbox" checked={scopes.has(s)} onChange={() => toggle(s)} /> {SCOPE_HINT[s]}
                  </label>
                ))}
              </div>
              {link.status === "active" ? (
                <div className="cx-row" style={{ marginTop: 10 }}>
                  <button className="ofs-btn ofs-btn--primary ofs-btn--sm" disabled={busy === `s:${link.id}`} onClick={() => { void run(`s:${link.id}`, () => api.setPartnerScopes(link.id, [...scopes]), "Sharing updated"); setEditing(false); }}>Save sharing</button>
                </div>
              ) : <p className="cx-hint" style={{ marginBottom: 0 }}>These categories apply when you approve. Posture and deployment detail are automatically withheld for separately-governed sovereign environments.</p>}
            </div>
          </td>
        </tr>
      ) : null}
    </>
  );
}

function GrantSection({ activeLinks, busy, run }: { activeLinks: PartnerLink[]; busy: string | null; run: Run }) {
  const [partnerOrgId, setPartnerOrgId] = useState("");
  const [product, setProduct] = useState("proof");
  const [actions, setActions] = useState<Set<DelegationAction>>(new Set<DelegationAction>(["read"]));
  const [resourceId, setResourceId] = useState("");
  const [partnerUserId, setPartnerUserId] = useState("");
  const [expiresAt, setExpiresAt] = useState("");

  function toggle(a: DelegationAction) {
    setActions((prev) => { const next = new Set(prev); if (next.has(a)) next.delete(a); else next.add(a); return next; });
  }

  const canGrant = partnerOrgId && actions.size > 0;

  return (
    <Card title="Grant a delegation" actions={<Badge kind="gated">High-impact · requires admin</Badge>}>
      {activeLinks.length === 0 ? (
        <p className="cx-muted" style={{ margin: 0 }}>You can only delegate to partners with an active link. Approve a partner above first.</p>
      ) : (
        <>
          <div className="cx-grid cx-grid--2">
            <Field label="Partner" hint="Only partners you have actively linked can receive a delegation.">
              <select className="ofs-select" value={partnerOrgId} onChange={(e) => setPartnerOrgId(e.target.value)}>
                <option value="">Select partner…</option>
                {activeLinks.map((l) => <option key={l.id} value={l.partnerOrgId}>{shortId(l.partnerOrgId)}</option>)}
              </select>
            </Field>
            <Field label="Product / module">
              <select className="ofs-select" value={product} onChange={(e) => setProduct(e.target.value)}>
                {PRODUCTS.map((p) => <option key={p} value={p}>{p === "*" ? "All products (*)" : titleCase(p)}</option>)}
              </select>
            </Field>
            <Field label="Resource ID (optional)" hint="Scope the delegation to a single resource. Leave blank for the whole product.">
              <input className="ofs-input" placeholder="any resource" value={resourceId} onChange={(e) => setResourceId(e.target.value)} />
            </Field>
            <Field label="Partner user ID (optional)" hint="Limit to a single partner user. Leave blank for the whole partner org.">
              <input className="ofs-input" placeholder="any user in partner org" value={partnerUserId} onChange={(e) => setPartnerUserId(e.target.value)} />
            </Field>
            <Field label="Expires at (optional)" hint="After this time the delegation is denied automatically.">
              <input className="ofs-input" type="datetime-local" value={expiresAt} onChange={(e) => setExpiresAt(e.target.value)} />
            </Field>
            <Field label="Actions" hint="Read and export are read-only. Write and manage are elevated and should be granted sparingly.">
              <div className="cx-row" style={{ gap: 12, flexWrap: "wrap", paddingTop: 6 }}>
                {ACTIONS.map((a) => (
                  <label key={a} className="cx-row" style={{ gap: 6, alignItems: "center", fontSize: 13 }}>
                    <input type="checkbox" checked={actions.has(a)} onChange={() => toggle(a)} /> {titleCase(a)}
                  </label>
                ))}
              </div>
            </Field>
          </div>
          <div className="cx-row" style={{ marginTop: 12 }}>
            <button
              className="ofs-btn ofs-btn--primary"
              disabled={busy === "grant" || !canGrant}
              onClick={() => {
                void run("grant", () => api.grantDelegation({
                  partnerOrgId,
                  product,
                  actions: [...actions],
                  ...(resourceId.trim() ? { resourceId: resourceId.trim() } : {}),
                  ...(partnerUserId.trim() ? { partnerUserId: partnerUserId.trim() } : {}),
                  ...(expiresAt ? { expiresAt: new Date(expiresAt).toISOString() } : {}),
                }), "Delegation granted");
                setResourceId(""); setPartnerUserId(""); setExpiresAt("");
              }}
            >{busy === "grant" ? "Granting…" : "Grant delegation"}</button>
          </div>
        </>
      )}
    </Card>
  );
}

function DelegationRow({ d, busy, run }: { d: Delegation; busy: string | null; run: Run }) {
  const expired = d.expiresAt ? new Date(d.expiresAt).getTime() < Date.now() : false;
  return (
    <tr>
      <td className="cx-mono">{shortId(d.partnerOrgId)}{d.partnerUserId ? <div className="cx-hint">user {shortId(d.partnerUserId)}</div> : null}</td>
      <td>{d.product === "*" ? "All" : titleCase(d.product)}{d.resourceId ? <div className="cx-hint">{shortId(d.resourceId)}</div> : null}</td>
      <td><div className="cx-row" style={{ gap: 4, flexWrap: "wrap" }}>{d.actions.map((a) => <Badge key={a} kind={a === "read" || a === "export" ? "neutral" : "running"}>{titleCase(a)}</Badge>)}</div></td>
      <td className="cx-muted">{d.resourceId ? "Resource" : "Product"}</td>
      <td className="cx-muted">{d.expiresAt ? (expired ? <Badge kind="expired">Expired</Badge> : relTime(d.expiresAt)) : "No expiry"}</td>
      <td><Badge kind={d.status === "active" ? "active" : "revoked"}>{titleCase(d.status)}</Badge></td>
      <td>
        {d.status === "active" ? (
          <button className="ofs-btn ofs-btn--ghost ofs-btn--sm" disabled={busy === `d:${d.id}`} onClick={() => void run(`d:${d.id}`, () => api.revokeDelegation(d.id), "Delegation revoked")}>Revoke</button>
        ) : <span className="cx-muted">—</span>}
      </td>
    </tr>
  );
}
