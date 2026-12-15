import { describe, it, expect } from "vitest";
import {
  evaluate,
  BASELINE_POLICIES,
  attr,
  all,
  type AbacPolicy,
  type AccessRequest,
  type Subject,
} from "../src/abac.js";

const subject: Subject = {
  userId: "usr_1",
  orgId: "org_a",
  roles: ["analyst"],
  attributes: { clearance: "confidential", workspaces: ["ws_1"] },
};

function req(over: Partial<AccessRequest> = {}): AccessRequest {
  return {
    subject,
    action: "read",
    resource: { type: "asset", attributes: { orgId: "org_a", classification: "internal" } },
    ...over,
  };
}

describe("ABAC evaluation", () => {
  it("default-denies when no policy allows", () => {
    expect(evaluate([], req()).allowed).toBe(false);
    expect(evaluate([], req()).by).toBe("default-deny");
  });

  it("allows when an allow policy matches and nothing denies", () => {
    const allow: AbacPolicy = { id: "a", effect: "allow", when: () => true };
    expect(evaluate([allow], req()).allowed).toBe(true);
  });

  it("deny overrides allow", () => {
    const allow: AbacPolicy = { id: "a", effect: "allow", when: () => true };
    const deny: AbacPolicy = { id: "d", effect: "deny", when: () => true, reason: "nope" };
    const d = evaluate([allow, deny], req());
    expect(d.allowed).toBe(false);
    expect(d.by).toBe("d");
  });

  it("baseline denies cross-tenant resources", () => {
    const allow: AbacPolicy = { id: "a", effect: "allow", when: () => true };
    const d = evaluate(
      [...BASELINE_POLICIES, allow],
      req({ resource: { type: "asset", attributes: { orgId: "org_b" } } }),
    );
    expect(d.allowed).toBe(false);
    expect(d.by).toBe("deny-cross-tenant");
  });

  it("baseline denies reading above clearance", () => {
    const allow: AbacPolicy = { id: "a", effect: "allow", when: () => true };
    const d = evaluate(
      [...BASELINE_POLICIES, allow],
      req({ resource: { type: "asset", attributes: { orgId: "org_a", classification: "restricted" } } }),
    );
    expect(d.allowed).toBe(false);
    expect(d.by).toBe("deny-above-clearance");
  });

  it("allows at-or-below clearance within tenant", () => {
    const allow: AbacPolicy = { id: "a", effect: "allow", when: () => true };
    const d = evaluate(
      [...BASELINE_POLICIES, allow],
      req({ resource: { type: "asset", attributes: { orgId: "org_a", classification: "confidential" } } }),
    );
    expect(d.allowed).toBe(true);
  });

  it("condition helpers compose", () => {
    const policy: AbacPolicy = {
      id: "ws-scope",
      effect: "allow",
      when: all(attr.action("read"), attr.resourceType("asset")),
    };
    expect(evaluate([policy], req()).allowed).toBe(true);
    expect(evaluate([policy], req({ action: "delete" })).allowed).toBe(false);
  });

  it("a throwing predicate is treated as no-match, not a crash", () => {
    const bad: AbacPolicy = {
      id: "bad",
      effect: "allow",
      when: () => {
        throw new Error("boom");
      },
    };
    expect(() => evaluate([bad], req())).not.toThrow();
    expect(evaluate([bad], req()).allowed).toBe(false);
  });
});
