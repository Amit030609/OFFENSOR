/**
 * Engine-specific identifier types, built on the shared ULID id factory so they
 * sort by creation time and are branded distinctly at the type level.
 */

import { idType } from "@offensor/platform-core";

/** A time-boxed authorisation scope (the mandate a run executes under). */
export const ScopeId = idType<"ScopeId">("scp");
export type ScopeId = ReturnType<typeof ScopeId.generate>;

/** An assessment run. */
export const RunId = idType<"RunId">("run");
export type RunId = ReturnType<typeof RunId.generate>;

/** A single run step (one module execution). */
export const StepId = idType<"StepId">("stp");
export type StepId = ReturnType<typeof StepId.generate>;

/** A link from a run to the Proof evidence it produced. */
export const RunFindingId = idType<"RunFindingId">("rfd");
export type RunFindingId = ReturnType<typeof RunFindingId.generate>;
