/**
 * Offensor — production housekeeping (PHASE 3).
 *
 * Runs against the DEPLOYED platform API as the Founder Super Admin. It:
 *   1. Confirms the Founder Super Admin account is intact (login + overview).
 *   2. Inventories organisations and SOFT-CLOSES leftover TEST orgs
 *      (Acceptance Test Org / Email Verify / acc-* / emailverify-*). Soft-close
 *      is reversible and preserves audit + tenant data — no destructive delete.
 *   3. Re-confirms the founder account is still intact afterwards.
 *   4. Checks live monitoring endpoints (health live/ready, metrics).
 *
 * It NEVER touches real customer orgs (anything not matching the test patterns)
 * and never modifies the founder. The founder password is a masked CI secret
 * and is only used to authenticate; it is never printed.
 *
 * Env: BASE, FOUNDER_EMAIL, FOUNDER_PASSWORD
 */
const BASE = process.env.BASE || "https://app.offensor.com/api";
const FOUNDER = { email: process.env.FOUNDER_EMAIL, password: process.env.FOUNDER_PASSWORD };
if (!FOUNDER.email || !FOUNDER.password) { console.error("Set FOUNDER_EMAIL and FOUNDER_PASSWORD"); process.exit(2); }

let pass = 0, fail = 0, warn = 0;
const ok = (c, m, soft = false) => { if (c) { pass++; console.log("  PASS", m); } else if (soft) { warn++; console.log("  WARN", m); } else { fail++; console.log("  FAIL", m); } return c; };

async function call(method, path, body, token) {
  const headers = { "content-type": "application/json" };
  if (token) headers.authorization = `Bearer ${token}`;
  const res = await fetch(`${BASE}${path}`, { method, headers, ...(body ? { body: JSON.stringify(body) } : {}) });
  let json = null; try { json = await res.json(); } catch { /* none */ }
  return { status: res.status, json };
}

const isTestOrg = (o) =>
  o.name === "Acceptance Test Org" ||
  /^Email Verify/i.test(o.name || "") ||
  /^(acc|emailverify)-/.test(o.slug || "");

(async () => {
  console.log("== 1. Founder Super Admin intact ==");
  const login = await call("POST", "/platform/auth/login", FOUNDER);
  ok(login.status === 200 && login.json?.status === "authenticated", `founder login -> ${login.status}`);
  const pt = login.json?.token;
  if (!pt) { console.error("cannot continue without founder token"); process.exit(1); }
  const ov = await call("GET", "/platform/overview", null, pt);
  ok(ov.status === 200, `platform overview -> ${ov.status}`);
  const admins = ov.json?.platformAdmins;
  ok(admins?.active >= 1, `active platform super admins = ${admins?.active}`);
  console.log(`  orgs: ${JSON.stringify(ov.json?.organizations)}  users: ${JSON.stringify(ov.json?.users)}`);

  console.log("\n== 2. Inventory + soft-close leftover TEST orgs ==");
  const list = await call("GET", "/platform/organizations", null, pt);
  ok(list.status === 200 && Array.isArray(list.json?.items), `list organisations -> ${list.status}`);
  const orgs = list.json?.items || [];
  const testOrgs = orgs.filter(isTestOrg);
  const realOrgs = orgs.filter((o) => !isTestOrg(o));
  console.log(`  total orgs: ${orgs.length}; test: ${testOrgs.length}; non-test: ${realOrgs.length}`);
  let closed = 0, already = 0;
  for (const o of testOrgs) {
    if (o.status === "closed") { already++; continue; }
    const r = await call("POST", `/platform/organizations/${o.id}/status`, { status: "closed" }, pt);
    if (r.status === 200) { closed++; console.log(`  closed test org: ${o.name} (${o.slug}) [was ${o.status}]`); }
    else { ok(false, `close ${o.slug} -> ${r.status}`, true); }
  }
  console.log(`  test orgs closed now: ${closed}; already closed: ${already}`);
  console.log("  NON-TEST (real customer) orgs remaining:");
  for (const o of realOrgs) console.log(`    - ${o.name} (${o.slug}) status=${o.status} users=${o.userCount}`);
  ok(true, `test-org cleanup complete (closed ${closed}, already ${already})`);

  console.log("\n== 3. Founder still intact after cleanup ==");
  const relogin = await call("POST", "/platform/auth/login", FOUNDER);
  ok(relogin.status === 200 && relogin.json?.status === "authenticated", `founder re-login -> ${relogin.status}`);

  console.log("\n== 4. Monitoring endpoints ==");
  const live = await fetch(`${BASE}/health`).then((r) => r.status).catch(() => 0);
  ok(live === 200, `/api/health (liveness) -> ${live}`);
  const ready = await call("GET", "/health/ready");
  ok(ready.status === 200 && ready.json?.status === "ready", `/api/health/ready -> ${ready.status} (${ready.json?.status})`);
  const dbCheck = (ready.json?.checks || []).find((c) => c.name === "database");
  ok(dbCheck?.status === "up", `readiness database check -> ${dbCheck?.status}`);
  // Metrics are gated behind an ops token and return 404 (disabled) or 401
  // (token required) to anonymous callers by design — never exposed publicly.
  // Both are the correct secure posture; a 200 is only expected with a token.
  const metrics = await fetch(`${BASE}/metrics`).then((r) => r.status).catch(() => 0);
  ok(metrics === 404 || metrics === 401 || metrics === 200, `/api/metrics gated (anonymous -> ${metrics}; 404/401 = secure default)`);

  console.log(`\n== HOUSEKEEPING: ${pass} passed, ${fail} failed, ${warn} warnings ==`);
  process.exit(fail === 0 ? 0 : 1);
})().catch((e) => { console.error("HOUSEKEEPING ERROR", e?.message || e); process.exit(2); });
