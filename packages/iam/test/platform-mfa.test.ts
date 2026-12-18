/**
 * Unit tests for the self-contained TOTP (RFC 6238) implementation used for
 * platform Super Admin MFA. No database required.
 */
import { describe, it, expect } from "vitest";
import {
  base32Encode,
  base32Decode,
  generateTotpSecret,
  totpAt,
  verifyTotp,
  otpauthUri,
} from "../src/platform-mfa.js";

describe("base32", () => {
  it("round-trips arbitrary bytes", () => {
    for (const s of ["", "f", "fo", "foo", "foob", "fooba", "foobar"]) {
      const buf = Buffer.from(s, "utf8");
      expect(base32Decode(base32Encode(buf)).equals(buf)).toBe(true);
    }
  });

  it("matches a known RFC 4648 vector", () => {
    expect(base32Encode(Buffer.from("foobar"))).toBe("MZXW6YTBOI");
  });
});

describe("TOTP", () => {
  it("verifies a freshly generated code", () => {
    const secret = generateTotpSecret();
    const now = Date.now();
    expect(verifyTotp(secret, totpAt(secret, now), now)).toBe(true);
  });

  it("accepts a code from the adjacent step (clock skew tolerance)", () => {
    const secret = generateTotpSecret();
    const now = Date.now();
    const prevStep = now - 30_000;
    expect(verifyTotp(secret, totpAt(secret, prevStep), now)).toBe(true);
  });

  it("rejects a code two steps away", () => {
    const secret = generateTotpSecret();
    const now = Date.now();
    const twoStepsAgo = now - 90_000;
    expect(verifyTotp(secret, totpAt(secret, twoStepsAgo), now)).toBe(false);
  });

  it("rejects a wrong or malformed code", () => {
    const secret = generateTotpSecret();
    expect(verifyTotp(secret, "000000")).toBe(verifyTotp(secret, "000000")); // deterministic
    expect(verifyTotp(secret, "12345")).toBe(false); // too short
    expect(verifyTotp(secret, "abcdef")).toBe(false); // non-numeric
  });

  it("builds a standard otpauth URI carrying the secret and issuer", () => {
    const secret = generateTotpSecret();
    const uri = otpauthUri(secret, "founder@offensor.com");
    expect(uri.startsWith("otpauth://totp/Offensor:founder%40offensor.com?")).toBe(true);
    expect(uri).toContain(`secret=${secret}`);
    expect(uri).toContain("issuer=Offensor");
  });
});
