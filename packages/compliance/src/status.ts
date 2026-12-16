/**
 * Compliance status & gap analysis.
 *
 * This is the integration point with Proof: it takes the evidence→control
 * coverage that Proof already computes (`controlMapping`) and overlays the
 * tenant's adoptions and control ownership to produce, per adopted framework, a
 * governance view — which controls are satisfied by evidence, which need
 * attention (covered but with an open, proven finding), and which are gaps (no
 * evidence at all), plus who owns each.
 *
 * Honesty: "satisfied" means "has supporting signed evidence in Offensor", NOT
 * "certified compliant". The catalogue is a representative seed, not an
 * exhaustive or authoritative control set.
 */
import { type TenantContext } from "@offensor/platform-core";
import { controlMapping, type FrameworkCoverage } from "@offensor/proof";
import { type Severity } from "@offensor/evidence-schema";
import { listAdoptions, type FrameworkAdoption } from "./adoptions.js";
import { listAssignments, type ControlAssignment } from "./assignments.js";

export type ControlState = "satisfied" | "attention" | "gap";

export interface ControlStatus {
  ref: string;
  title: string;
  state: ControlState;
  findingCount: number;
  hasOpenProven: boolean;
  bySeverity: Record<Severity, number>;
  ownerUserId?: string;
}

export interface FrameworkStatus {
  frameworkId: string;
  name: string;
  authority: string;
  version: string;
  adopted: boolean;
  adoptionStatus?: "active" | "archived";
  totalControls: number;
  satisfied: number;
  attention: number;
  gaps: number;
  coverageRatio: number; // satisfied / total, 0..1
  controls: ControlStatus[];
}

export interface ComplianceStatus {
  frameworks: FrameworkStatus[];
  totals: { adoptedFrameworks: number; totalControls: number; satisfied: number; attention: number; gaps: number };
  generatedAt: string;
}

function stateFor(findingCount: number, hasOpenProven: boolean): ControlState {
  if (findingCount === 0) return "gap";
  if (hasOpenProven) return "attention";
  return "satisfied";
}

/**
 * Build the per-control status for one framework's coverage, overlaying owners.
 * Exported so `captureAssessment` can snapshot a single framework consistently.
 */
export function frameworkStatusFrom(
  cov: FrameworkCoverage,
  adoption: FrameworkAdoption | undefined,
  assignments: ControlAssignment[],
): FrameworkStatus {
  const owners = new Map(assignments.map((a) => [a.controlRef, a.ownerUserId]));
  const controls: ControlStatus[] = cov.controls.map((c) => {
    const state = stateFor(c.findingCount, c.hasOpenProven);
    const owner = owners.get(c.ref);
    return {
      ref: c.ref,
      title: c.title,
      state,
      findingCount: c.findingCount,
      hasOpenProven: c.hasOpenProven,
      bySeverity: c.bySeverity,
      ...(owner ? { ownerUserId: owner } : {}),
    };
  });
  const satisfied = controls.filter((c) => c.state === "satisfied").length;
  const attention = controls.filter((c) => c.state === "attention").length;
  const gaps = controls.filter((c) => c.state === "gap").length;
  return {
    frameworkId: cov.framework.id,
    name: cov.framework.name,
    authority: cov.framework.authority,
    version: cov.framework.version,
    adopted: !!adoption && adoption.status === "active",
    ...(adoption ? { adoptionStatus: adoption.status } : {}),
    totalControls: cov.totalControls,
    satisfied,
    attention,
    gaps,
    coverageRatio: cov.totalControls === 0 ? 0 : satisfied / cov.totalControls,
    controls,
  };
}

/**
 * Full compliance status across adopted frameworks (optionally include all
 * catalogued frameworks, adopted or not, when `includeAll` is set).
 */
export async function computeComplianceStatus(
  ctx: TenantContext,
  opts: { includeAll?: boolean } = {},
): Promise<ComplianceStatus> {
  const [mapping, adoptions, assignments] = await Promise.all([
    controlMapping(ctx),
    listAdoptions(ctx),
    listAssignments(ctx),
  ]);
  const adoptionByFw = new Map(adoptions.map((a) => [a.frameworkId, a]));
  const assignmentsByFw = new Map<string, ControlAssignment[]>();
  for (const a of assignments) {
    const list = assignmentsByFw.get(a.frameworkId) ?? [];
    list.push(a);
    assignmentsByFw.set(a.frameworkId, list);
  }

  const frameworks: FrameworkStatus[] = [];
  for (const cov of mapping.frameworks) {
    const adoption = adoptionByFw.get(cov.framework.id);
    const isAdopted = !!adoption && adoption.status === "active";
    if (!isAdopted && !opts.includeAll) continue;
    frameworks.push(frameworkStatusFrom(cov, adoption, assignmentsByFw.get(cov.framework.id) ?? []));
  }

  const totals = frameworks.reduce(
    (t, f) => {
      if (f.adopted) {
        t.adoptedFrameworks += 1;
        t.totalControls += f.totalControls;
        t.satisfied += f.satisfied;
        t.attention += f.attention;
        t.gaps += f.gaps;
      }
      return t;
    },
    { adoptedFrameworks: 0, totalControls: 0, satisfied: 0, attention: 0, gaps: 0 },
  );

  return { frameworks, totals, generatedAt: new Date().toISOString() };
}
