/**
 * Public website lead intake (/leads) — the real backend behind the contact and
 * demo forms. These tests prove the submission is DURABLY PERSISTED, not merely
 * acknowledged: valid posts land a row in website_leads; invalid input, missing
 * consent and the honeypot are handled correctly; and the rate limiter throttles
 * abusive bursts. No tenant/auth is involved — intake is deliberately public.
 */
import { describe, it, expect, beforeEach, afterAll, beforeAll } from "vitest";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import { withAdmin, closeAllPools, loadDotenv } from "@offensor/data";
import { buildApp } from "../src/app.js";
import { resetLeadLimiter } from "../src/leads/leads.js";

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

beforeEach(async () => {
  await withAdmin((db) => db.query("DELETE FROM website_leads"));
  resetLeadLimiter();
});

async function post(body: unknown, headers: Record<string, string> = {}) {
  const res = await fetch(`${base}/leads`, {
    method: "POST",
    headers: { "content-type": "application/json", ...headers },
    body: JSON.stringify(body),
  });
  const json = res.status === 204 ? null : await res.json().catch(() => null);
  return { status: res.status, json: json as any };
}

async function countLeads(): Promise<number> {
  const rows = await withAdmin((db) => db.query<{ n: string }>("SELECT count(*)::text AS n FROM website_leads"));
  return Number(rows[0]!.n);
}

describe("POST /leads — public website intake", () => {
  it("persists a valid submission and returns 202 with an id", async () => {
    const res = await post({
      name: "Dana Okonkwo",
      email: "dana@example.com",
      company: "Example Industries",
      role: "CISO",
      interest: "sovereign",
      message: "We would like a demo for a regulated environment.",
      consent: true,
    });
    expect(res.status).toBe(202);
    expect(res.json.ok).toBe(true);
    expect(typeof res.json.id).toBe("string");

    const rows = await withAdmin((db) =>
      db.query<{ id: string; name: string; work_email: string; company: string; interest: string; consent: boolean }>(
        "SELECT id, name, work_email, company, interest, consent FROM website_leads",
      ),
    );
    expect(rows).toHaveLength(1);
    expect(rows[0]!.name).toBe("Dana Okonkwo");
    expect(rows[0]!.work_email).toBe("dana@example.com");
    expect(rows[0]!.company).toBe("Example Industries");
    expect(rows[0]!.interest).toBe("sovereign");
    expect(rows[0]!.consent).toBe(true);
  });

  it("rejects a missing name with 400 and stores nothing", async () => {
    const res = await post({ email: "x@example.com", consent: true });
    expect(res.status).toBe(400);
    expect(await countLeads()).toBe(0);
  });

  it("rejects an invalid email with 400", async () => {
    const res = await post({ name: "No Email", email: "not-an-email", consent: true });
    expect(res.status).toBe(400);
    expect(await countLeads()).toBe(0);
  });

  it("requires explicit consent", async () => {
    const res = await post({ name: "No Consent", email: "nc@example.com", consent: false });
    expect(res.status).toBe(400);
    expect(await countLeads()).toBe(0);
  });

  it("drops an unknown interest rather than storing a bad value", async () => {
    const res = await post({ name: "Odd Interest", email: "oi@example.com", interest: "spaceships", consent: true });
    expect(res.status).toBe(202);
    const rows = await withAdmin((db) => db.query<{ interest: string | null }>("SELECT interest FROM website_leads"));
    expect(rows[0]!.interest).toBeNull();
  });

  it("accepts an outcome-oriented interest value from the demo form", async () => {
    const res = await post({ name: "Outcome Buyer", email: "ob@example.com", interest: "continuous-validation", consent: true });
    expect(res.status).toBe(202);
    const rows = await withAdmin((db) => db.query<{ interest: string | null }>("SELECT interest FROM website_leads"));
    expect(rows[0]!.interest).toBe("continuous-validation");
  });

  it("silently accepts a honeypot hit without persisting", async () => {
    const res = await post({
      name: "Spam Bot",
      email: "bot@example.com",
      consent: true,
      company_url: "http://spam.example",
    });
    expect(res.status).toBe(202);
    expect(await countLeads()).toBe(0);
  });

  it("rate-limits a burst from one source and still keeps earlier rows", async () => {
    const ip = { "x-forwarded-for": "203.0.113.9" };
    for (let i = 0; i < 5; i++) {
      const ok = await post({ name: `Visitor ${i}`, email: `v${i}@example.com`, consent: true }, ip);
      expect(ok.status).toBe(202);
    }
    const sixth = await post({ name: "Visitor 6", email: "v6@example.com", consent: true }, ip);
    expect(sixth.status).toBe(429);
    expect(await countLeads()).toBe(5);
  });
});
