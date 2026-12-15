import { describe, it, expect } from "vitest";
import { ulid, ulidTime, isUlid, uuid, OrgId, UserId, idType } from "../src/ids.js";

describe("ulid", () => {
  it("produces 26-char Crockford base32 strings", () => {
    const id = ulid();
    expect(id).toHaveLength(26);
    expect(isUlid(id)).toBe(true);
  });

  it("encodes the timestamp recoverably", () => {
    const t = 1_700_000_000_000;
    expect(ulidTime(ulid(t))).toBe(t);
  });

  it("is monotonic and sortable within the same millisecond", () => {
    const t = 1_700_000_000_000;
    const ids = Array.from({ length: 1000 }, () => ulid(t));
    const sorted = [...ids].sort();
    expect(ids).toEqual(sorted);
    // all distinct
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("orders across increasing timestamps", () => {
    const a = ulid(1_700_000_000_000);
    const b = ulid(1_700_000_000_001);
    expect(a < b).toBe(true);
  });
});

describe("uuid", () => {
  it("produces distinct v4 uuids", () => {
    const a = uuid();
    const b = uuid();
    expect(a).not.toBe(b);
    expect(a).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  });
});

describe("typed ids", () => {
  it("generates prefixed ids and validates them", () => {
    const org = OrgId.generate();
    expect(org.startsWith("org_")).toBe(true);
    expect(OrgId.is(org)).toBe(true);
    expect(OrgId.from(org)).toBe(org);
  });

  it("rejects a wrong-prefix id", () => {
    const user = UserId.generate();
    expect(OrgId.is(user)).toBe(false);
    expect(() => OrgId.from(user)).toThrow(/invalid org id/);
  });

  it("rejects malformed ids", () => {
    const Custom = idType("cust");
    expect(() => Custom.from("cust_short")).toThrow(/invalid cust id/);
    expect(Custom.is(Custom.generate())).toBe(true);
    expect(UserId.is("usr_not-a-ulid")).toBe(false);
  });
});
