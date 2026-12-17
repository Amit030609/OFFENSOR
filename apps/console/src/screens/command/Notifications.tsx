import { api } from "../../api.js";
import { useAuth } from "../../auth.js";
import { useAsync } from "../../hooks.js";
import { PageHead, Card, Badge, Loading, ErrorNote, Empty, useToast } from "../../components/ui.js";
import { relTime, titleCase } from "../../format.js";
import { navigate } from "../../router.js";

const SEV_BADGE: Record<string, string> = { critical: "failed", high: "declining", medium: "running", low: "neutral", info: "neutral" };
const KIND_LABEL: Record<string, string> = {
  new_finding: "New finding", new_case: "New case", posture_decline: "Posture decline",
  authorization_expiring: "Authorisation expiring", remediation_overdue: "Remediation overdue",
};

/**
 * Alerts centre. Every alert is raised from a real cross-product event — a new
 * high/critical finding, a new DarkWatch case, a declining posture, an overdue
 * remediation — and links back to the record that produced it. Nothing here is
 * fabricated; syncing simply reconciles alerts with current state.
 */
export function Notifications() {
  const { session } = useAuth();
  const canWrite = session?.role !== "viewer" && session?.role !== "analyst";
  const notifs = useAsync(() => api.commandNotifications(), []);
  const toast = useToast();
  const n = notifs.data?.notifications;

  async function sync() {
    try {
      const r = await api.syncNotifications();
      toast.push("ok", r.synced.created > 0 ? `${r.synced.created} new alert${r.synced.created === 1 ? "" : "s"}` : "Up to date");
      notifs.reload();
    } catch (e) { toast.push("error", e instanceof Error ? e.message : "sync failed"); }
  }
  async function markRead(id: string) {
    try { await api.markNotificationRead(id); notifs.reload(); }
    catch (e) { toast.push("error", e instanceof Error ? e.message : "failed"); }
  }
  async function markAll() {
    try { const r = await api.markAllNotificationsRead(); toast.push("ok", `${r.result.updated} marked read`); notifs.reload(); }
    catch (e) { toast.push("error", e instanceof Error ? e.message : "failed"); }
  }

  return (
    <>
      <PageHead
        eyebrow="Command Centre"
        title="Alerts"
        sub="Notifications raised from real events across your products, each linked to its source. Alerts are in-platform; external delivery (email, webhook, SIEM) is a later milestone."
        actions={canWrite ? (
          <div style={{ display: "flex", gap: 8 }}>
            <button className="ofs-btn ofs-btn--ghost" onClick={markAll}>Mark all read</button>
            <button className="ofs-btn ofs-btn--primary" onClick={sync}>Sync now</button>
          </div>
        ) : undefined}
      />

      {notifs.loading ? <Loading /> : notifs.error ? <ErrorNote message={notifs.error} /> : n ? (
        n.total === 0 ? (
          <Empty title="No alerts" hint={canWrite ? "Click Sync now to reconcile alerts with current findings and cases." : "No alerts have been raised."} />
        ) : (
          <>
            <div style={{ margin: "0 0 12px" }}><span className="cx-hint">{n.total} alerts · <strong>{n.unread}</strong> unread</span></div>
            <Card pad0>
              <ul style={{ listStyle: "none", margin: 0, padding: 0 }}>
                {n.items.map((it) => (
                  <li key={it.id} className={it.readAt ? undefined : "cx-unread"} style={{ padding: "12px 18px", borderTop: "1px solid var(--ofs-border,#eee)" }}>
                    <div style={{ display: "flex", justifyContent: "space-between", gap: 10, alignItems: "baseline" }}>
                      <div>
                        <Badge kind={SEV_BADGE[it.severity] ?? "neutral"}>{titleCase(it.severity)}</Badge>{" "}
                        <strong>{it.title}</strong>
                        <div className="cx-hint">{KIND_LABEL[it.kind] ?? it.kind} · {titleCase(it.sourceProduct)} · {relTime(it.createdAt)}{it.readAt ? " · read" : ""}</div>
                        {it.body ? <div style={{ fontSize: 13, marginTop: 4 }}>{it.body}</div> : null}
                      </div>
                      <div style={{ display: "flex", gap: 6, flexShrink: 0 }}>
                        {it.link ? <button className="ofs-btn ofs-btn--ghost ofs-btn--sm" onClick={() => navigate(it.link!)}>View</button> : null}
                        {canWrite && !it.readAt ? <button className="ofs-btn ofs-btn--ghost ofs-btn--sm" onClick={() => markRead(it.id)}>Mark read</button> : null}
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
            </Card>
          </>
        )
      ) : <Empty title="No data" hint="Could not load alerts." />}
    </>
  );
}
