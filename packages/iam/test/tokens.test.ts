import { describe, it, expect } from "vitest";
import { FixedClock } from "@offensor/platform-core";
import { TokenService, generateTokenKeys } from "../src/tokens.js";

function svc(now = 1000) {
  return new TokenService(generateTokenKeys(), new FixedClock(now));
}

const payload = { sid: "ses_1", uid: "usr_1", oid: "org_1", exp: 10_000 };

describe("session tokens (Ed25519)", () => {
  it("signs and verifies a valid token", () => {
    const s = svc();
    const token = s.sign(payload);
    const v = s.verify(token);
    expect(v.ok).toBe(true);
    if (v.ok) expect(v.payload).toEqual(payload);
  });

  it("rejects a tampered payload", () => {
    const s = svc();
    const token = s.sign(payload);
    const [body, sig] = token.split(".");
    const forged = Buffer.from(JSON.stringify({ ...payload, oid: "org_evil" })).toString("base64url");
    const v = s.verify(`${forged}.${sig}`);
    expect(v.ok).toBe(false);
    if (!v.ok) expect(v.error).toBe("bad-signature");
    expect(body).toBeTruthy();
  });

  it("rejects a token signed by a different key", () => {
    const a = svc();
    const b = svc();
    const v = b.verify(a.sign(payload));
    expect(v.ok).toBe(false);
  });

  it("rejects an expired token against the clock", () => {
    const s = svc(20_000); // now past exp=10_000
    const v = s.verify(s.sign(payload));
    expect(v.ok).toBe(false);
    if (!v.ok) expect(v.error).toBe("expired");
  });

  it("rejects malformed tokens", () => {
    const s = svc();
    expect(s.verify("garbage").ok).toBe(false);
    expect(s.verify("only-one-part").ok).toBe(false);
    expect(s.verify(".").ok).toBe(false);
  });
});
