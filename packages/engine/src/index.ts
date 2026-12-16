/**
 * @offensor/engine
 *
 * The Offensor Engine: the orchestration backbone that runs authorised, scoped,
 * logged and controlled assessments across the six Offensor domains, executing
 * SAFE REFERENCE MODULES ONLY and emitting signed evidence into Proof.
 *
 * Safety model (see safety.ts and ADR-0010):
 *   * Every run executes under an explicit, time-boxed authorisation scope.
 *   * The scope is enforced at creation and re-checked before and during
 *     execution; an emergency stop halts a run between steps.
 *   * Modules are read-only analysers of declared target metadata. Capabilities
 *     that would require live exploitation are registered but gated — never
 *     executed by this codebase.
 */

export {
  DOMAINS,
  DOMAIN_LABELS,
  PHASES,
  isDomain,
  phaseIndex,
  type Domain,
  type Phase,
} from "./domains.js";

export { ScopeId, RunId, StepId, RunFindingId } from "./ids.js";

export {
  createScope,
  approveScope,
  revokeScope,
  getScope,
  listScopes,
  type Scope,
  type ScopeStatus,
  type ScopeTarget,
  type CreateScopeInput,
} from "./scopes.js";

export {
  createRun,
  getRun,
  listRuns,
  requestStop,
  listSteps,
  listRunFindings,
  type Run,
  type RunStatus,
  type RunTarget,
  type RunSummary,
  type RunStep,
  type RunFinding,
  type CreateRunInput,
} from "./runs.js";

export { evaluateScope, assertScopeAllows, type ScopeDecision, type RunRequest } from "./safety.js";

export { executeRun, type OrchestratorResult } from "./orchestrator.js";

export {
  SAFE_MODULES,
  GATED_MODULES,
  ALL_MODULES,
  modulesForDomain,
  getModule,
} from "./modules/registry.js";
export type {
  AssessmentModule,
  ModuleFinding,
  ModuleTarget,
  ModuleContext,
  ModuleResult,
  Severity,
} from "./modules/types.js";
