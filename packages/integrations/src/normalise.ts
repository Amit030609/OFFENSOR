/**
 * Results normalisation and findings de-duplication.
 *
 * A connector returns findings in the canonical `NormalizedFindingInput` shape;
 * this module turns each into a stable FINGERPRINT and upserts it into
 * `integration_findings`. The same underlying finding — re-observed on a later
 * ingest, or reported by the same tool twice — collapses onto one row whose
 * `last_seen_at` and `seen_count` advance, rather than piling up duplicates.
 * Nothing is invented: counts reflect exactly what the connector returned.
 */
import { createHash } from "node:crypto";
import type { TenantSession } from "@offensor/data";
import type {
  NormalizedFindingInput, Severity, FindingStatus,
} from "./types.js";
import { SEVERITIES } from "./types.js";
import { IntegrationFindingId } from "./ids.js";

const FINDING_STATUSES: FindingStatus[] = ["open", "in_progress", "resolved", "suppressed"];

function cleanSeverity(s: Severity | undefined): Severity {
  return s && SEVERITIES.includes(s) ? s : "info";
}
function cleanStatus(s: FindingStatus | undefined): FindingStatus {
  return s && FINDING_STATUSES.includes(s) ? s : "open";
}

/**
 * A stable dedup key for a finding. Prefers the connector's own id; otherwise
 * derives one from the stable, human-meaningful fields so the same real finding
 * fingerprints identically on every ingest.
 */
export function fingerprintFor(connectorKey: string, input: NormalizedFindingInput): string {
  const basis = input.externalId
    ? `id:${input.externalId}`
    : `t:${input.title.trim().toLowerCase()}|a:${(input.assetRef ?? "").trim().toLowerCase()}`;
  return createHash("sha256").update(`${connectorKey}\u0000${basis}`).digest("hex").slice(0, 32);
}

export interface NormaliseStats {
  found: number;
  new: number;
  updated: number;
  duplicates: number;
}

/**
 * Normalise and store a batch of findings within an existing tenant transaction.
 * De-duplicates in-batch (same fingerprint twice counts once as a duplicate)
 * and across history (ON CONFLICT bumps last_seen/seen_count).
 */
export async function normaliseAndStore(
  db: TenantSession,
  connectorKey: string,
  jobId: string,
  findings: NormalizedFindingInput[],
  simulated: boolean,
): Promise<NormaliseStats> {
  const stats: NormaliseStats = { found: findings.length, new: 0, updated: 0, duplicates: 0 };
  const seenInBatch = new Set<string>();

  for (const f of findings) {
    const fingerprint = fingerprintFor(connectorKey, f);
    if (seenInBatch.has(fingerprint)) {
      stats.duplicates += 1;
      continue;
    }
    seenInBatch.add(fingerprint);

    const row = await db.one<{ inserted: boolean }>(
      `INSERT INTO integration_findings
         (id, org_id, connector_key, external_id, fingerprint, title, severity, category,
          status, asset_ref, source_job_id, simulated, raw)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13::jsonb)
       ON CONFLICT (org_id, fingerprint) DO UPDATE
         SET last_seen_at = now(),
             seen_count = integration_findings.seen_count + 1,
             severity = EXCLUDED.severity,
             status = EXCLUDED.status,
             title = EXCLUDED.title,
             source_job_id = EXCLUDED.source_job_id
       RETURNING (xmax = 0) AS inserted`,
      [
        IntegrationFindingId.generate(), db.orgId, connectorKey,
        f.externalId ?? null, fingerprint, f.title.trim(),
        cleanSeverity(f.severity), (f.category ?? "other").trim(),
        cleanStatus(f.status), f.assetRef ?? null, jobId, simulated,
        JSON.stringify(f.raw ?? {}),
      ],
    );
    if (row.inserted) stats.new += 1;
    else stats.updated += 1;
  }
  return stats;
}
