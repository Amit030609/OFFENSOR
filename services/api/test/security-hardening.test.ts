/**
 * Cross-cutting security hardening on the API gateway:
 *  - Every response carries baseline security headers.
 *  - Login is brute-force throttled per (remote-IP hash + email), the key
 *    resets on a successful authentication, and no client IP means no throttle.
 *
 * These prove the controls GOV-02/GOV-10 claim as Implemented.
 */
import { describe, it, expect, beforeEach, afterAll, beforeAll } from "vitest";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import { closeAllPools, loadDotenv } from "@offensor/data";
import { buildApp, resetLoginLimiter } from "../src/app.js";

loadDotenv();
if (!process.env.OFFENSOR_KMS_MASTER_KEY) {
  process.env.OFFENSOR_KMS_MASTER_KEY = Buffer.alloc(32, 7).toString("base64");
  process.env.OFFENSOR_KMS_MASTER_KEY_ID = "mk-test";
}

let server: Server;
let base: string;

beforeAll(async () => {
  const app = buildApp();
  server = app.server;
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(async () => {
  await new Promise<void>((resolve, reject) => server.close((e) => (e ? reject(e) : resolve())));
  await closeAllPools();
});
beforeEach(() => resetLoginLimiter());

async function login(body: unknown, headers: Record<string, string> = {}) {
  const res = await fetch(`${base}/auth/login`, {
    method: "POST",
    headers: { "content-type": "application/json", ...headers },
    body: JSON.stringify(body),
  });
  return { status: res.status, headers: res.headers, json: (await res.json().catch(() => null)) as any };
}

describe("security response headers", () => {
  it("sets nosniff, frame-deny and referrer policy on responses", async () => {
    const res = await fetch(`${base}/health`);
    expect(res.headers.get("x-content-type-options")).toBe("nosniff");
    expect(res.headers.get("x-frame-options")).toBe("DENY");
    expect(res.headers.get("referrer-policy")).toBe("no-referrer");
    expect(res.headers.get("x-request-id")).toBeTruthy();
  });
});

describe("login brute-force throttle", () => {
  const ip = (addr: string) => ({ "x-forwarded-for": addr });

  it("throttles after the attempt budget is exhausted for one (ip, email)", async () => {
    const creds = { email: "nobody@meridian-demo.offensor.com", password: "wrong-password" };
    // 10 attempts are allowed; each returns an auth error (not 429).
    for (let i = 0; i < 10; i++) {
      const r = await login(creds, ip("198.51.100.20"));
      expect(r.status).not.toBe(429);
    }
    // The 11th within the window is throttled.
    const blocked = await login(creds, ip("198.51.100.20"));
    expect(blocked.status).toBe(429);
    expect(blocked.json?.error?.code).toBe("rate_limited");
  });

  it("scopes the throttle per email so a different account is unaffected", async () => {
    const pw = "wrong-password";
    for (let i = 0; i < 10; i++) await login({ email: "a@example.com", password: pw }, ip("198.51.100.21"));
    const blockedA = await login({ email: "a@example.com", password: pw }, ip("198.51.100.21"));
    expect(blockedA.status).toBe(429);
    // Same IP, different email — still within its own budget.
    const otherB = await login({ email: "b@example.com", password: pw }, ip("198.51.100.21"));
    expect(otherB.status).not.toBe(429);
  });

  it("does not throttle when no client IP is present (internal callers)", async () => {
    const creds = { email: "c@example.com", password: "wrong-password" };
    for (let i = 0; i < 15; i++) {
      const r = await login(creds); // no x-forwarded-for
      expect(r.status).not.toBe(429);
    }
  });
});
