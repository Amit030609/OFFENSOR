/**
 * Command Centre notifications.
 *
 * Notifications are NEVER invented. `syncNotifications` derives them from real,
 * current cross-product state — open high/critical findings, open DarkWatch
 * cases, a declining Arena posture, overdue remediation items — and upserts
 * them idempotently (dedup on kind + source), so re-running raises nothing new
 * and never duplicates or un-reads. `listNotifications` / `markRead` read and
 * acknowledge them. Every row carries `sourceProduct` + `sourceRef` pointing at
 * the real record it was raised from.
 */
import { type Principal, type TenantContext } from "@offensor/platform-core";
import { withTenant } from "@offensor/data";
import { listCases } from "@offensor/darkwatch";
import { postureTrend } from "@offensor/arena";
import { NotificationId } from "./ids.js";
import { consolidatedFindings } from "./findings.js";
import type { CommandNotification, NotificationKind, NotificationsResult, Severity } from "./types.js";

type Ctx = TenantContext & { principal?: Principal };

interface Row {
  id: string; kind: NotificationKind; severity: Severity; source_product: string; source_ref: string;
  title: string; body: string | null; link: string | null; read_at: string | null; created_at: string;
}
const COLS = `id, kind, severity, source_product, source_ref, title, body, link, read_at, created_at`;

function toNotification(r: Row): CommandNotification {
  return {
    id: r.id, kind: r.kind, severity: r.severity,
    sourceProduct: r.source_product as CommandNotification["sourceProduct"], sourceRef: r.source_ref,
    title: r.title,
    ...(r.body ? { body: r.body } : {}),
    ...(r.link ? { link: r.link } : {}),
    ...(r.read_at ? { readAt: r.read_at } : {}),
    createdAt: r.created_at,
  };
}

interface Candidate {
  kind: NotificationKind; severity: Severity; sourceProduct: string; sourceRef: string;
  title: string; body?: string; link?: string;
}

/**
 * Reconcile notifications with current real state. Returns the number of NEW
 * notifications created. Idempotent: an already-raised (kind, source) is left
 * untouched, preserving its read state.
 */
export async function syncNotifications(ctx: Ctx): Promise<{ created: number }> {
  // Gather candidates from real product read models.
  const [findings, cases, trend] = await Promise.all([
    consolidatedFindings(ctx, { includeSimulated: true }),
    listCases(ctx),
    postureTrend(ctx),
  ]);

  const candidates: Candidate[] = [];

  // New high/critical findings (open or in progress) — the things that need action.
  for (const f of findings.items) {
    if ((f.severity === "critical" || f.severity === "high") && (f.status === "open" || f.status === "in_progress")) {
      candidates.push({
        kind: "new_finding", severity: f.severity, sourceProduct: f.product, sourceRef: f.sourceId,
        title: `${f.severity === "critical" ? "Critical" : "High"} finding: ${f.title}`,
        ...(f.simulated ? { body: "Demonstration (simulated) data." } : {}),
        link: f.to,
      });
    }
  }

  // Open DarkWatch cases.
  for (const c of cases) {
    if (c.status === "open" || c.status === "investigating") {
      candidates.push({
        kind: "new_case", severity: c.severity, sourceProduct: "darkwatch", sourceRef: c.id,
        title: `DarkWatch case ${c.status}: ${c.title}`, link: "#/cases",
      });
    }
  }

  // Declining posture.
  if (trend.direction === "declining") {
    candidates.push({
      kind: "posture_decline", severity: "high", sourceProduct: "arena", sourceRef: "posture-trend",
      title: "Security posture is declining", link: "#/arena/posture",
    });
  }

  return withTenant(ctx, async (db) => {
    // Overdue remediation items (real rows we own).
    const overdue = await db.query<{ id: string; title: string; severity: Severity }>(
      `SELECT id, title, severity FROM remediation_items
        WHERE due_at IS NOT NULL AND due_at < now() AND status NOT IN ('resolved','accepted')`,
    );
    for (const o of overdue) {
      candidates.push({
        kind: "remediation_overdue", severity: o.severity, sourceProduct: "proof", sourceRef: o.id,
        title: `Remediation overdue: ${o.title}`, link: "#/command/remediation",
      });
    }

    let created = 0;
    for (const c of candidates) {
      const res = await db.query<{ id: string }>(
        `INSERT INTO command_notifications (id, org_id, kind, severity, source_product, source_ref, title, body, link)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)
         ON CONFLICT (org_id, kind, source_product, source_ref) DO NOTHING
         RETURNING id`,
        [NotificationId.generate(), ctx.orgId, c.kind, c.severity, c.sourceProduct, c.sourceRef,
          c.title, c.body ?? null, c.link ?? null],
      );
      if (res.length > 0) created += 1;
    }
    return { created };
  });
}

export interface ListNotificationsOptions { unreadOnly?: boolean; limit?: number }

export async function listNotifications(ctx: Ctx, opts: ListNotificationsOptions = {}): Promise<NotificationsResult> {
  const limit = Math.min(Math.max(opts.limit ?? 100, 1), 500);
  return withTenant(ctx, async (db) => {
    const where = opts.unreadOnly ? "WHERE read_at IS NULL" : "";
    const rows = await db.query<Row>(
      `SELECT ${COLS} FROM command_notifications ${where} ORDER BY created_at DESC LIMIT ${limit}`,
    );
    const counts = await db.one<{ total: string; unread: string }>(
      `SELECT count(*) AS total, count(*) FILTER (WHERE read_at IS NULL) AS unread FROM command_notifications`,
    );
    return {
      items: rows.map(toNotification),
      total: Number(counts.total),
      unread: Number(counts.unread),
    };
  });
}

/** Mark one notification read (idempotent; no-op if already read or not found). */
export async function markNotificationRead(ctx: Ctx, id: string): Promise<void> {
  await withTenant(ctx, async (db) => {
    await db.query(`UPDATE command_notifications SET read_at = now() WHERE id = $1 AND read_at IS NULL`, [id]);
  });
}

/** Mark every unread notification read. Returns how many were updated. */
export async function markAllNotificationsRead(ctx: Ctx): Promise<{ updated: number }> {
  return withTenant(ctx, async (db) => {
    const rows = await db.query<{ id: string }>(
      `UPDATE command_notifications SET read_at = now() WHERE read_at IS NULL RETURNING id`,
    );
    return { updated: rows.length };
  });
}
