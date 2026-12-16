/**
 * Framework / control mapping.
 *
 * The catalogue (frameworks + framework_controls) is global reference data. This
 * module reads it and maps the tenant's CURRENT evidence onto it: which controls
 * have supporting evidence, how many findings touch each, and whether any are
 * open-and-proven. Controls an evidence record references that are not in the
 * catalogue are surfaced separately rather than silently dropped.
 *
 * Honesty: a mapping from a finding to a control is an aid to interpretation, not
 * an assertion of compliance or certification. The catalogue is explicitly a
 * representative, non-exhaustive seed (see migration 0004).
 */

import type { TenantContext } from "@offensor/platform-core";
import { withTenant } from "@offensor/data";
import type { EvidenceRecord, Severity } from "@offensor/evidence-schema";

export interface Framework {
  id: string;
  name: string;
  authority: string;
  version: string;
}

export interface FrameworkControl {
  id: string;
  frameworkId: string;
  ref: string;
  title: string;
}

function emptySeverities(): Record<Severity, number> {
  return { critical: 0, high: 0, medium: 0, low: 0, info: 0 };
}

export async function listFrameworks(ctx: TenantContext): Promise<Framework[]> {
  return withTenant(ctx, async (db) => {
    const rows = await db.query<Framework>(
      `SELECT id, name, authority, version FROM frameworks ORDER BY name ASC`,
    );
    return rows;
  });
}

export async function listControls(ctx: TenantContext, frameworkId: string): Promise<FrameworkControl[]> {
  return withTenant(ctx, async (db) => {
    const rows = await db.query<{ id: string; framework_id: string; ref: string; title: string }>(
      `SELECT id, framework_id, ref, title FROM framework_controls
       WHERE framework_id = $1 ORDER BY ref ASC`,
      [frameworkId],
    );
    return rows.map((r) => ({ id: r.id, frameworkId: r.framework_id, ref: r.ref, title: r.title }));
  });
}

export interface ControlCoverage {
  id: string;
  ref: string;
  title: string;
  findingCount: number;
  bySeverity: Record<Severity, number>;
  hasOpenProven: boolean;
}

export interface FrameworkCoverage {
  framework: Framework;
  totalControls: number;
  coveredControls: number;
  controls: ControlCoverage[];
}

export interface UnmappedControl {
  framework: string;
  ref: string;
  findingCount: number;
}

export interface ControlMapping {
  frameworks: FrameworkCoverage[];
  /** Controls referenced by evidence that are not in the catalogue. */
  unmapped: UnmappedControl[];
  generatedAt: string;
}

/**
 * Map the tenant's current evidence onto the framework catalogue and return
 * per-framework coverage plus any controls referenced but not catalogued.
 */
export async function controlMapping(ctx: TenantContext): Promise<ControlMapping> {
  return withTenant(ctx, async (db) => {
    // Sequential: these share one transaction client (one query at a time).
    const frameworks = await db.query<Framework>(
      `SELECT id, name, authority, version FROM frameworks ORDER BY name ASC`,
    );
    const controls = await db.query<{ id: string; framework_id: string; ref: string; title: string }>(
      `SELECT id, framework_id, ref, title FROM framework_controls`,
    );
    const evidence = await db.query<{
      severity: Severity;
      proven: boolean;
      status: string;
      record: EvidenceRecord;
    }>(
      `SELECT severity, proven, status, record FROM evidence_records
       WHERE org_id = $1 AND is_current = true`,
      [ctx.orgId],
    );

    // Aggregate evidence by control key "framework:ref".
    interface Agg {
      framework: string;
      ref: string;
      findingCount: number;
      bySeverity: Record<Severity, number>;
      hasOpenProven: boolean;
    }
    const agg = new Map<string, Agg>();
    const bump = (framework: string, ref: string, severity: Severity, openProven: boolean) => {
      const key = `${framework}:${ref}`;
      let a = agg.get(key);
      if (!a) {
        a = { framework, ref, findingCount: 0, bySeverity: emptySeverities(), hasOpenProven: false };
        agg.set(key, a);
      }
      a.findingCount += 1;
      a.bySeverity[severity] += 1;
      if (openProven) a.hasOpenProven = true;
    };

    for (const e of evidence) {
      const openProven = e.status === "open" && e.proven;
      for (const c of e.record.controls ?? []) {
        bump(c.framework, c.ref, e.severity, openProven);
      }
    }

    const catalogueKeys = new Set(controls.map((c) => `${c.framework_id}:${c.ref}`));

    const byFramework = new Map<string, FrameworkControl[]>();
    for (const c of controls) {
      const list = byFramework.get(c.framework_id) ?? [];
      list.push({ id: c.id, frameworkId: c.framework_id, ref: c.ref, title: c.title });
      byFramework.set(c.framework_id, list);
    }

    const frameworkCoverage: FrameworkCoverage[] = frameworks.map((fw) => {
      const fwControls = (byFramework.get(fw.id) ?? []).sort((a, b) => a.ref.localeCompare(b.ref));
      const covered: ControlCoverage[] = fwControls.map((c) => {
        const a = agg.get(`${fw.id}:${c.ref}`);
        return {
          id: c.id,
          ref: c.ref,
          title: c.title,
          findingCount: a?.findingCount ?? 0,
          bySeverity: a?.bySeverity ?? emptySeverities(),
          hasOpenProven: a?.hasOpenProven ?? false,
        };
      });
      return {
        framework: fw,
        totalControls: fwControls.length,
        coveredControls: covered.filter((c) => c.findingCount > 0).length,
        controls: covered,
      };
    });

    const unmapped: UnmappedControl[] = [];
    for (const [key, a] of agg) {
      if (!catalogueKeys.has(key)) {
        unmapped.push({ framework: a.framework, ref: a.ref, findingCount: a.findingCount });
      }
    }

    return { frameworks: frameworkCoverage, unmapped, generatedAt: new Date().toISOString() };
  });
}
