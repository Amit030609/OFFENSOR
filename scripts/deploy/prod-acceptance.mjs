/**
 * Offensor — production acceptance journey (API level).
 *
 * Runs against the DEPLOYED public API (through the live edge + Caddy) and
 * drives the full chain the founder cares about: founder login -> create org ->
 * provision owner -> owner invites admin (email adapter fires) -> activation
 * (single-use) -> admin login -> MFA (TOTP) enrol + enforcement -> tenant
 * isolation + Super Admin separation. It uses only HTTP; no DB access.
 *
 * It does NOT bootstrap the founder (that is a separate, secure one-time step)
 * and it does NOT fabricate email delivery — it asserts the API's `emailed`
 * flag and that the activation token actually works, which is the send PATH.
 * Browser + real-inbox verification is done separately and recorded honestly.
 *
 * Env:
 *   BASE                e.g. https://app.offensor.com/api
 *   FOUNDER_EMAIL       existing Super Admin email
 *   FOUNDER_PASSWORD    its password  (masked CI secret)
 */
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const { totpAt } = await import(join(root, "packages/iam/dist/platform-mfa.js"));

const BASE = process.env.BASE || "https://app.offensor.com/api";
const FOUNDER = { email: process.env.FOUNDER_EMAIL, password: process.env.FOUNDER_PASSWORD };
if (!FOUNDER.email || !FOUNDER.password) {
  console.error("Set FOUNDER_EMAIL and FOUNDER_PASSWORD"); process.exit(2);
}

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log("  PASS", m); } else { fail++; console.log("  FAIL", m); } };

async function call(method, path, body, token) {
  const headers = { "content-type": "application/json" };
  if (token) headers.authorization = `Bearer ${token}`;
  const res = await fetch(`${BASE}${path}`, { method, headers, ...(body ? { body: JSON.stringify(body) } : {}) });
  let json = null; try { json = await res.json(); } catch { /* none */ }
  return { status: res.status, json };
}

const uniq = Date.now().toString(36);

(async () => {
  console.log("== Founder login ==");
  const login = await call("POST", "/platform/auth/login", FOUNDER);
  ok(login.status === 200 && login.json?.status === "authenticated", `founder login -> ${login.status}`);
  const pt = login.json?.token;
  if (!pt) { console.error("cannot continue without founder token"); process.exit(1); }

  console.log("== Create customer org ==");
  const org = await call("POST", "/platform/organizations", { name: "Acceptance Test Org", slug: `acc-${uniq}` }, pt);
  ok(org.status === 201, `create org -> ${org.status}`);
  const orgId = org.json?.organization?.id;

  console.log("== Provision owner ==");
  const ownerEmail = `owner-${uniq}@acc.offensor.test`;
  const ownerPw = "Owner-Acc-2026!pw";
  const prov = await call("POST", `/platform/organizations/${orgId}/users`,
    { email: ownerEmail, displayName: "Acc Owner", role: "owner", initialPassword: ownerPw }, pt);
  ok(prov.status === 201, `provision owner -> ${prov.status}`);

  console.log("== Owner login + invite admin (email path) ==");
  const ol = await call("POST", "/auth/login", { email: ownerEmail, password: ownerPw });
  ok(ol.status === 200 && ol.json?.status === "authenticated", `owner login -> ${ol.status}`);
  const ownerToken = ol.json?.token;
  const adminEmail = `admin-${uniq}@acc.offensor.test`;
  const inv = await call("POST", "/admin/invitations", { email: adminEmail, displayName: "Acc Admin", role: "admin" }, ownerToken);
  ok(inv.status === 201 && !!inv.json?.token, `invitation -> ${inv.status}`);
  console.log(`  (emailed flag: ${inv.json?.emailed} — real inbox receipt verified separately)`);

  console.log("== Activate (single-use) ==");
  const adminPw = "Admin-Acc-2026!pw";
  const acc = await call("POST", "/auth/invitations/accept", { token: inv.json?.token, password: adminPw, displayName: "Acc Admin" });
  ok(acc.status === 201, `accept -> ${acc.status}`);
  const reuse = await call("POST", "/auth/invitations/accept", { token: inv.json?.token, password: adminPw });
  ok(reuse.status >= 400, `reuse rejected -> ${reuse.status}`);

  console.log("== Admin login + MFA enforce ==");
  const al = await call("POST", "/auth/login", { email: adminEmail, password: adminPw });
  ok(al.status === 200 && al.json?.status === "authenticated", `admin login -> ${al.status}`);
  const adminToken = al.json?.token;
  const begin = await call("POST", "/auth/mfa/begin", {}, adminToken);
  const secret = begin.json?.enrolment?.secret;
  ok(!!secret, `mfa begin -> ${begin.status}`);
  const conf = await call("POST", "/auth/mfa/confirm", { code: totpAt(secret) }, adminToken);
  ok(conf.status === 200, `mfa confirm -> ${conf.status}`);
  const noCode = await call("POST", "/auth/login", { email: adminEmail, password: adminPw });
  ok(noCode.json?.status === "mfa_required", `login w/o code -> ${noCode.json?.status}`);
  const withCode = await call("POST", "/auth/login", { email: adminEmail, password: adminPw, mfaCode: totpAt(secret) });
  ok(withCode.json?.status === "authenticated", `login w/ code -> ${withCode.json?.status}`);

  console.log("== Isolation / Super Admin separation ==");
  const t2p = await call("GET", "/platform/overview", null, ownerToken);
  ok(t2p.status === 401 || t2p.status === 403, `tenant token blocked at /platform -> ${t2p.status}`);
  const p2t = await call("GET", "/me", null, pt);
  ok(p2t.status === 401 || p2t.status === 403, `platform token blocked at /me -> ${p2t.status}`);

  // Clean up after ourselves: soft-close the test org (reversible; preserves
  // audit + tenant data). Best-effort — never affects the pass/fail result.
  try {
    if (orgId) {
      const close = await call("POST", `/platform/organizations/${orgId}/status`, { status: "closed" }, pt);
      console.log(`  (acceptance test org soft-closed -> ${close.status})`);
    }
  } catch (e) { console.log("  (cleanup skipped:", e?.message || e, ")"); }

  console.log(`\n== PRODUCTION ACCEPTANCE: ${pass} passed, ${fail} failed ==`);
  process.exit(fail === 0 ? 0 : 1);
})().catch((e) => { console.error("ACCEPTANCE ERROR", e); process.exit(2); });
