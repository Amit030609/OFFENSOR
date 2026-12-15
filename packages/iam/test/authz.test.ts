import { describe, it, expect } from "vitest";
import { PermissionDeniedError } from "@offensor/platform-core";
import { check, authorize } from "../src/authz.js";
import type { Subject, Resource, AbacPolicy } from "../src/abac.js";

const analyst: Subject = {
  userId: "usr_1",
  orgId: "org_a",
  roles: ["analyst"],
  attributes: { clearance: "internal" },
};

const asset = (over: Record<string, unknown> = {}): Resource => ({
  type: "asset",
  attributes: { orgId: "org_a", ...over },
});

describe("authorize (RBAC ∧ ABAC)", () => {
  it("allows a permitted action that passes ABAC", () => {
    expect(check(analyst, "read", asset()).allowed).toBe(true);
  });

  it("blocks at RBAC when the role lacks the permission", () => {
    const r = check(analyst, "delete", asset());
    expect(r.allowed).toBe(false);
    expect(r.by).toBe("rbac");
  });

  it("blocks at ABAC even when RBAC allows (cross-tenant)", () => {
    const r = check(analyst, "read", asset({ orgId: "org_b" }));
    expect(r.allowed).toBe(false);
    expect(r.by).toBe("deny-cross-tenant");
  });

  it("blocks reading above clearance though RBAC allows read", () => {
    const r = check(analyst, "read", asset({ classification: "restricted" }));
    expect(r.allowed).toBe(false);
    expect(r.by).toBe("deny-above-clearance");
  });

  it("honours an extra deny policy (deny-overrides)", () => {
    const denyLegalHold: AbacPolicy = {
      id: "legal-hold",
      effect: "deny",
      reason: "asset under legal hold",
      when: (req) => req.resource.attributes.legalHold === true,
    };
    const r = check(analyst, "read", asset({ legalHold: true }), [denyLegalHold]);
    expect(r.allowed).toBe(false);
    expect(r.by).toBe("legal-hold");
  });

  it("authorize() throws PermissionDeniedError when denied", () => {
    expect(() => authorize(analyst, "delete", asset())).toThrow(PermissionDeniedError);
    expect(() => authorize(analyst, "read", asset())).not.toThrow();
  });

  it("owner passes RBAC for anything but still bound by tenant baseline", () => {
    const owner: Subject = { userId: "u", orgId: "org_a", roles: ["owner"], attributes: {} };
    expect(check(owner, "delete", asset()).allowed).toBe(true);
    expect(check(owner, "delete", asset({ orgId: "org_b" })).allowed).toBe(false);
  });
});
