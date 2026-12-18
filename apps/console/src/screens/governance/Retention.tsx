import { useState } from "react";
import { api, type RetentionCategoryView, type RetentionPolicyView } from "../../api.js";
import { useAsync } from "../../hooks.js";
import { useAuth } from "../../auth.js";
import { PageHead, Card, Tile, Badge, Loading, ErrorNote, useToast } from "../../components/ui.js";

const CAN_MANAGE: Record<string, boolean> = { owner: true, admin: true };

/**
 * Retention is enforced, not merely declared. A policy sets a window per data
 * category; "Run enforcement" actually deletes rows past their window from the
 * real tables, scoped to this tenant. Immutable categories can never be aged
 * out and are not offered here.
 */
export function Retention() {
  const { session } = useAuth();
  const canManage = CAN_MANAGE[session?.role ?? ""] ?? false;
  const data = useAsync(() => api.retentionPolicies(), []);
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [lastRun, setLastRun] = useState<string | null>(null);

  const policies = data.data?.policies ?? [];
  const catalogue = data.data?.catalogue ?? [];
  const byCategory = new Map(policies.map((p) => [p.category, p]));

  const save = async (category: string, retentionDays: number, enabled: boolean) => {
    setBusy(true);
    try {
      await api.setRetentionPolicy({ category, retentionDays, enabled });
      toast.push("ok", "Retention policy saved");
      data.reload();
    } catch (e) { toast.push("error", e instanceof Error ? e.message : "failed"); }
    finally { setBusy(false); }
  };

  const enforce = async (dryRun: boolean) => {
    setBusy(true);
    try {
      const { run } = await api.enforceRetention(dryRun);
      setLastRun(
        `${dryRun ? "Preview" : "Enforced"} at ${new Date(run.ranAt).toLocaleString()} — ${run.totalRows} row(s) ${dryRun ? "would be removed" : "removed"} across ${run.categories.filter((c) => c.rows > 0).length} categor${run.categories.filter((c) => c.rows > 0).length === 1 ? "y" : "ies"}.`,
      );
      toast.push("ok", dryRun ? "Preview complete" : "Enforcement complete");
      data.reload();
    } catch (e) { toast.push("error", e instanceof Error ? e.message : "failed"); }
    finally { setBusy(false); }
  };

  const enabledCount = policies.filter((p) => p.enabled).length;

  return (
    <>
      <PageHead
        eyebrow="Governance · Retention"
        title="Data retention"
        sub="Configure how long each category of data is kept, then enforce it. Enforcement deletes rows past their window from live storage, scoped to your organisation and recorded in the audit log. Immutable categories cannot be aged out and are not listed."
        actions={canManage ? (
          <div className="cx-row" style={{ gap: 8 }}>
            <button className="ofs-btn ofs-btn--ghost" disabled={busy} onClick={() => void enforce(true)}>Preview</button>
            <button className="ofs-btn ofs-btn--primary" disabled={busy} onClick={() => void enforce(false)}>Run enforcement</button>
          </div>
        ) : undefined}
      />

      {data.loading ? <Loading /> : data.error ? <ErrorNote message={data.error} /> : (
        <>
          <div className="cx-grid cx-grid--3" style={{ marginBottom: "var(--ofs-sp-5)" }}>
            <Tile label="Eligible categories" value={catalogue.length} meta="can carry a policy" />
            <Tile label="Policies configured" value={policies.length} meta={`${enabledCount} enabled`} />
            <Tile label="Enforcement" value={canManage ? "Available" : "View only"} meta={canManage ? "owner / admin" : "requires admin"} />
          </div>

          {lastRun ? (
            <Card title="Last enforcement run"><p style={{ margin: 0 }}>{lastRun}</p></Card>
          ) : null}

          <Card title="Policies" pad0>
            <table className="cx-table">
              <thead><tr><th>Category</th><th>Classification</th><th>Window (days)</th><th>Status</th>{canManage ? <th /> : null}</tr></thead>
              <tbody>
                {catalogue.map((c) => (
                  <PolicyRow key={c.category} cat={c} policy={byCategory.get(c.category)} canManage={canManage} busy={busy} onSave={save} />
                ))}
              </tbody>
            </table>
          </Card>

          <p className="cx-hint" style={{ padding: "10px 2px", margin: 0, maxWidth: "88ch" }}>
            Enforcement acts on live primary storage only. Database backups and point-in-time snapshots are governed
            separately by the backup retention window documented in the Data Governance policy; residual copies there
            age out on that schedule. A preview counts what would be removed without deleting anything.
          </p>
        </>
      )}
    </>
  );
}

function PolicyRow({ cat, policy, canManage, busy, onSave }: {
  cat: RetentionCategoryView;
  policy: RetentionPolicyView | undefined;
  canManage: boolean;
  busy: boolean;
  onSave: (category: string, retentionDays: number, enabled: boolean) => Promise<void>;
}) {
  const [days, setDays] = useState<string>(policy ? String(policy.retentionDays) : "");
  const [enabled, setEnabled] = useState<boolean>(policy?.enabled ?? true);

  return (
    <tr>
      <td>
        {cat.label}
        <div className="cx-hint" style={{ maxWidth: "44ch" }}>{cat.description}</div>
      </td>
      <td><Badge kind={cat.classification === "restricted" ? "failed" : cat.classification === "confidential" ? "running" : "neutral"}>{cat.classification}</Badge></td>
      <td>
        {canManage ? (
          <input className="ofs-input" style={{ width: 90 }} type="number" min={1} value={days}
            placeholder="—" onChange={(e) => setDays(e.target.value)} />
        ) : (policy ? policy.retentionDays : <span className="cx-muted">not set</span>)}
      </td>
      <td>
        {policy
          ? <Badge kind={policy.enabled ? "ok" : "neutral"}>{policy.enabled ? "enabled" : "disabled"}</Badge>
          : <span className="cx-muted">no policy</span>}
      </td>
      {canManage ? (
        <td>
          <div className="cx-row" style={{ gap: 6, justifyContent: "flex-end", alignItems: "center" }}>
            <label className="cx-row" style={{ gap: 4, alignItems: "center", fontSize: 12 }}>
              <input type="checkbox" checked={enabled} onChange={(e) => setEnabled(e.target.checked)} /> enabled
            </label>
            <button className="ofs-btn ofs-btn--ghost ofs-btn--sm" disabled={busy || !days || Number(days) < 1}
              onClick={() => void onSave(cat.category, Number(days), enabled)}>Save</button>
          </div>
        </td>
      ) : null}
    </tr>
  );
}
