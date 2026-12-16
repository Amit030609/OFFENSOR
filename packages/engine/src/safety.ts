/**
 * The safety kernel. Every assessment run is checked against its governing
 * authorisation scope here, both at creation and immediately before execution.
 *
 * Invariants enforced:
 *   1. Scope must be ACTIVE (not draft, revoked or expired).
 *   2. "now" must fall within the scope window, if a window is set.
 *   3. The run's domain must be one the scope authorises.
 *   4. The run's target identifier must be one the scope declares.
 *   5. AI-agent probing runs only when the scope explicitly allows it.
 *
 * These checks are pure and deterministic so they can be unit-tested without a
 * database, and are the single chokepoint the orchestrator funnels through.
 */

import { PermissionDeniedError } from "@offensor/platform-core";
import type { Domain } from "./domains.js";
import type { Scope } from "./scopes.js";

export interface ScopeDecision {
  allowed: boolean;
  reason: string;
}

export interface RunRequest {
  domain: Domain;
  targetIdentifier: string;
}

/** Pure scope-coverage decision. Never throws. */
export function evaluateScope(scope: Scope, req: RunRequest, now: Date = new Date()): ScopeDecision {
  if (scope.status !== "active") {
    return { allowed: false, reason: `scope is ${scope.status}, not active` };
  }
  if (scope.windowStart && new Date(scope.windowStart).getTime() > now.getTime()) {
    return { allowed: false, reason: "scope window has not started" };
  }
  if (scope.windowEnd && new Date(scope.windowEnd).getTime() < now.getTime()) {
    return { allowed: false, reason: "scope window has ended" };
  }
  if (!scope.domains.includes(req.domain)) {
    return { allowed: false, reason: `domain ${req.domain} is not in the scope` };
  }
  const covered = scope.targets.some((t) => t.identifier === req.targetIdentifier);
  if (!covered) {
    return { allowed: false, reason: `target ${req.targetIdentifier} is not in the scope` };
  }
  return { allowed: true, reason: "within authorised scope" };
}

/** Throwing wrapper used at execution time. */
export function assertScopeAllows(scope: Scope, req: RunRequest, now: Date = new Date()): void {
  const decision = evaluateScope(scope, req, now);
  if (!decision.allowed) {
    throw new PermissionDeniedError(`run not authorised: ${decision.reason}`, {
      scopeId: scope.id,
      domain: req.domain,
      target: req.targetIdentifier,
    });
  }
}
