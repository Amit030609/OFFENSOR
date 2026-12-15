import { describe, it, expect } from "vitest";
import { can, permissionsFor, isRole, ROLES } from "../src/rbac.js";

describe("RBAC", () => {
  it("owner can do anything", () => {
    expect(can("owner", "org:delete")).toBe(true);
    expect(can("owner", "anything:weird")).toBe(true);
  });

  it("viewer is read-only", () => {
    expect(can("viewer", "asset:read")).toBe(true);
    expect(can("viewer", "asset:update")).toBe(false);
    expect(can("viewer", "member:create")).toBe(false);
  });

  it("operator can run assessments but not manage members", () => {
    expect(can("operator", "assessment:run")).toBe(true);
    expect(can("operator", "asset:create")).toBe(true);
    expect(can("operator", "member:create")).toBe(false);
  });

  it("analyst can create evidence but not delete assets", () => {
    expect(can("analyst", "evidence:create")).toBe(true);
    expect(can("analyst", "asset:delete")).toBe(false);
  });

  it("wildcards resolve for admin resource scopes", () => {
    expect(can("admin", "asset:delete")).toBe(true);
    expect(can("admin", "workspace:create")).toBe(true);
    expect(can("admin", "org:delete")).toBe(false); // admin lacks org:delete
  });

  it("accepts multiple roles (any grant wins)", () => {
    expect(can(["viewer", "operator"], "assessment:run")).toBe(true);
  });

  it("role helpers", () => {
    expect(isRole("analyst")).toBe(true);
    expect(isRole("wizard")).toBe(false);
    expect(ROLES.length).toBe(5);
    expect(permissionsFor("viewer")).toContain("asset:read");
  });
});
