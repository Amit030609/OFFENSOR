import { useState } from "react";
import { api, type ErasureResultView } from "../../api.js";
import { useAsync } from "../../hooks.js";
import { useAuth } from "../../auth.js";
import { PageHead, Card, Tile, Badge, Field, Loading, ErrorNote, Drawer, useToast } from "../../components/ui.js";

/**
 * Verified tenant erasure. Erasure is owner-only and deletes this organisation's
 * entire data footprint — immutable records included — then proves zero residual
 * before it commits. A durable ledger entry survives the erasure as evidence
 * that it happened. Because it is irreversible, it requires an explicit typed
 * confirmation of the organisation identifier.
 */
export function Erasure() {
  const { session } = useAuth();
  const isOwner = session?.role === "owner";
  const plan = useAsync(() => api.erasurePlan(), []);
  const log = useAsync(() => api.erasureLog(), []);
  const [drawer, setDrawer] = useState(false);

  return (
    <>
      <PageHead
        eyebrow="Governance · Erasure"
        title="Tenant erasure"
        sub="Permanently remove this organisation's entire data footprint for offboarding or a right-to-erasure request. The operation deletes immutable records too, verifies that nothing remains, and records a durable ledger entry. It is irreversible and owner-only."
        actions={isOwner ? (
          <button className="ofs-btn ofs-btn--danger" onClick={() => setDrawer(true)}>Erase this organisation…</button>
        ) : undefined}
      />

      {!isOwner ? (
        <Card title="Owner-only">
          <p style={{ margin: 0 }}>
            Tenant erasure is restricted to the organisation owner. You can review what an erasure would remove and
            the history of past erasures below.
          </p>
        </Card>
      ) : null}

      {plan.loading ? <Loading /> : plan.error ? <ErrorNote message={plan.error} /> : plan.data ? (
        <Card title="What an erasure would remove" pad0>
          <div style={{ padding: "12px 16px" }}>
            <div className="cx-grid cx-grid--3" style={{ marginBottom: 12 }}>
              <Tile label="Organisation" value={plan.data.plan.orgLabel ?? "—"} meta={plan.data.plan.orgId} />
              <Tile label="Rows to remove" value={plan.data.plan.totalRows} meta="across all categories" />
              <Tile label="Categories with data" value={plan.data.plan.tables.length} meta="non-empty tables" />
            </div>
          </div>
          <table className="cx-table">
            <thead><tr><th>Table</th><th style={{ textAlign: "right" }}>Rows</th></tr></thead>
            <tbody>
              {plan.data.plan.tables.length === 0 ? (
                <tr><td colSpan={2} className="cx-muted">No tenant data is currently stored.</td></tr>
              ) : plan.data.plan.tables.map((t) => (
                <tr key={t.table}><td>{t.table}</td><td style={{ textAlign: "right" }}>{t.rows}</td></tr>
              ))}
            </tbody>
          </table>
        </Card>
      ) : null}

      <Card title="Erasure ledger" pad0>
        {log.loading ? <Loading /> : log.error ? <ErrorNote message={log.error} /> : (
          <table className="cx-table">
            <thead><tr><th>When</th><th>Requested by</th><th>Reason</th><th>Rows</th><th>Verified</th></tr></thead>
            <tbody>
              {(log.data?.entries ?? []).length === 0 ? (
                <tr><td colSpan={5} className="cx-muted">No erasures recorded.</td></tr>
              ) : log.data!.entries.map((e) => (
                <tr key={e.id}>
                  <td>{new Date(e.createdAt).toLocaleString()}</td>
                  <td className="cx-muted">{e.requestedBy ?? "—"}</td>
                  <td>{e.reason ?? "—"}</td>
                  <td>{e.rowsDeleted}</td>
                  <td><Badge kind={e.verified ? "ok" : "failed"}>{e.verified ? "verified" : "incomplete"}</Badge></td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>

      <p className="cx-hint" style={{ padding: "10px 2px", margin: 0, maxWidth: "88ch" }}>
        Erasure reaches live primary storage. Database backups and point-in-time snapshots are governed by the backup
        retention window in the Data Governance policy; residual copies there age out on that schedule. The ledger
        entry carries no erased tenant data — only the fact, the actor, the reason and the row count.
      </p>

      {drawer && session ? (
        <EraseDrawer orgId={session.orgId} onClose={() => setDrawer(false)} onDone={() => { plan.reload(); log.reload(); }} />
      ) : null}
    </>
  );
}

function EraseDrawer({ orgId, onClose, onDone }: { orgId: string; onClose: () => void; onDone: () => void }) {
  const toast = useToast();
  const [confirm, setConfirm] = useState("");
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<ErasureResultView | null>(null);

  const matches = confirm === orgId;

  const run = async () => {
    setBusy(true);
    try {
      const { result } = await api.eraseTenant(confirm, reason || undefined);
      setResult(result);
      toast.push("ok", "Erasure complete");
      onDone();
    } catch (e) { toast.push("error", e instanceof Error ? e.message : "failed"); setBusy(false); }
  };

  return (
    <Drawer title="Erase this organisation" onClose={onClose}>
      {result ? (
        <div>
          <p>Erasure complete and verified. {result.rowsDeleted} row(s) were removed across {result.tablesCleared} categories with no residual.</p>
          <p className="cx-hint">Your session for this organisation is no longer valid. Ledger entry <code>{result.id}</code>.</p>
          <button className="ofs-btn ofs-btn--ghost" onClick={onClose}>Close</button>
        </div>
      ) : (
        <>
          <p style={{ color: "var(--ofs-danger, #c0392b)" }}>
            This permanently deletes every record belonging to this organisation, including immutable audit and
            evidence history. It cannot be undone.
          </p>
          <Field label="Reason (recorded in the ledger)">
            <input className="ofs-input" value={reason} onChange={(e) => setReason(e.target.value)}
              placeholder="e.g. Customer offboarding — ticket #1234" />
          </Field>
          <Field label="Type the organisation identifier to confirm" hint={orgId}>
            <input className="ofs-input" value={confirm} onChange={(e) => setConfirm(e.target.value)} placeholder={orgId} />
          </Field>
          <div className="cx-row" style={{ gap: 8, marginTop: 12 }}>
            <button className="ofs-btn ofs-btn--danger" disabled={!matches || busy} onClick={() => void run()}>
              {busy ? "Erasing…" : "Permanently erase"}
            </button>
            <button className="ofs-btn ofs-btn--ghost" disabled={busy} onClick={onClose}>Cancel</button>
          </div>
        </>
      )}
    </Drawer>
  );
}
