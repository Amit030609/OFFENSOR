import { describe, it, expect } from "vitest";
import { hashPassword, verifyPassword, WeakPasswordError } from "../src/password.js";

describe("password hashing (scrypt)", () => {
  it("round-trips a correct password", async () => {
    const hash = await hashPassword("correct horse battery");
    expect(hash.startsWith("scrypt$")).toBe(true);
    expect(await verifyPassword("correct horse battery", hash)).toBe(true);
  });

  it("rejects a wrong password", async () => {
    const hash = await hashPassword("correct horse battery");
    expect(await verifyPassword("wrong horse battery", hash)).toBe(false);
  });

  it("uses a fresh salt so identical passwords hash differently", async () => {
    const a = await hashPassword("correct horse battery");
    const b = await hashPassword("correct horse battery");
    expect(a).not.toBe(b);
    expect(await verifyPassword("correct horse battery", a)).toBe(true);
    expect(await verifyPassword("correct horse battery", b)).toBe(true);
  });

  it("rejects weak passwords at hashing time", async () => {
    await expect(hashPassword("short")).rejects.toBeInstanceOf(WeakPasswordError);
  });

  it("returns false (not throw) on a malformed stored hash", async () => {
    expect(await verifyPassword("whatever", "not-a-valid-hash")).toBe(false);
    expect(await verifyPassword("whatever", "scrypt$bad")).toBe(false);
  });
});
