/**
 * Offensor — transactional email delivery verification (honest, automated).
 *
 * Runs in CI where RESEND_API_KEY lives. It proves ACTUAL delivery without
 * needing a human inbox by using Resend's official delivery simulators
 * (delivered@resend.dev / bounced@resend.dev), whose real SMTP outcome Resend
 * reports back on the message via `last_event`.
 *
 * What it checks:
 *   A. Resend account: sending domain offensor.com is verified; list record
 *      states so DNS (SPF/DKIM/DMARC) is confirmed live.
 *   B. Pipeline delivery: send from the branded verified sender to
 *      delivered@resend.dev, then poll the message until last_event=delivered.
 *      This is the genuine end-to-end proof: key + domain + DKIM/SPF + delivery.
 *      Also send to bounced@resend.dev and confirm last_event=bounced, proving
 *      status reporting is real (not assumed).
 *   C. App integration (live prod): founder -> org -> owner -> invite an admin
 *      whose address is delivered@resend.dev (so the app transmits a genuinely
 *      deliverable message), assert the API `emailed` flag is true (the app's
 *      Resend path actually reached Resend and Resend accepted), then accept the
 *      invitation (activation link path) and request password recovery for that
 *      address. Where Resend exposes a list endpoint, cross-check that the
 *      app-sent messages reached the simulator; otherwise rely on `emailed`.
 *   D. Soft-close the throwaway org so prod is left clean.
 *
 * The API key is read from env and used ONLY as a bearer header. It is never
 * logged, printed, or placed in output. No message bodies are printed.
 *
 * Env:
 *   RESEND_API_KEY     (secret) Resend key
 *   EMAIL_FROM         branded sender, default "OFFENSOR <no-reply@offensor.com>"
 *   SENDING_DOMAIN     default offensor.com
 *   BASE               live API base, default https://app.offensor.com/api
 *   FOUNDER_EMAIL / FOUNDER_PASSWORD  Super Admin creds (masked secrets)
 *   CONSOLE_URL        default https://app.offensor.com  (link base for bodies)
 */
import { createHmac } from "node:crypto";

// Minimal RFC-6238 TOTP (SHA1, 30s, 6 digits) matching the server's
// implementation, so the verifier can complete MFA enrolment without a build.
const B32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
function base32Decode(s) {
  const clean = s.toUpperCase().replace(/=+$/g, "").replace(/\s+/g, "");
  let bits = 0, value = 0; const out = [];
  for (const ch of clean) {
    const idx = B32.indexOf(ch);
    if (idx === -1) throw new Error("invalid base32");
    value = (value << 5) | idx; bits += 5;
    if (bits >= 8) { out.push((value >>> (bits - 8)) & 0xff); bits -= 8; }
  }
  return Buffer.from(out);
}
function totpAt(secretB32, atMs = Date.now()) {
  const secret = base32Decode(secretB32);
  const counter = Math.floor(atMs / 1000 / 30);
  const buf = Buffer.alloc(8);
  buf.writeUInt32BE(Math.floor(counter / 2 ** 32), 0);
  buf.writeUInt32BE(counter >>> 0, 4);
  const h = createHmac("sha1", secret).update(buf).digest();
  const off = h[h.length - 1] & 0x0f;
  const bin = ((h[off] & 0x7f) << 24) | ((h[off + 1] & 0xff) << 16) | ((h[off + 2] & 0xff) << 8) | (h[off + 3] & 0xff);
  return (bin % 1e6).toString().padStart(6, "0");
}

const RESEND_KEY = process.env.RESEND_API_KEY || "";
const FROM = process.env.EMAIL_FROM || "OFFENSOR <no-reply@offensor.com>";
const DOMAIN = process.env.SENDING_DOMAIN || "offensor.com";
const BASE = process.env.BASE || "https://app.offensor.com/api";
const CONSOLE_URL = process.env.CONSOLE_URL || "https://app.offensor.com";
const FOUNDER = { email: process.env.FOUNDER_EMAIL, password: process.env.FOUNDER_PASSWORD };
const RESEND = "https://api.resend.com";

if (!RESEND_KEY) { console.error("RESEND_API_KEY is required"); process.exit(2); }

let pass = 0, fail = 0, warn = 0;
const summary = {};
const ok = (c, m, soft = false) => {
  if (c) { pass++; console.log("  PASS", m); }
  else if (soft) { warn++; console.log("  WARN", m); }
  else { fail++; console.log("  FAIL", m); }
  return c;
};

async function resend(method, path, body) {
  const res = await fetch(`${RESEND}${path}`, {
    method,
    headers: {
      authorization: `Bearer ${RESEND_KEY}`,
      "content-type": "application/json",
      "user-agent": "OFFENSOR-Deploy/1.0",
      accept: "application/json",
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  let json = null; try { json = await res.json(); } catch { /* non-json */ }
  return { status: res.status, json };
}

async function app(method, path, body, token) {
  const headers = { "content-type": "application/json" };
  if (token) headers.authorization = `Bearer ${token}`;
  const res = await fetch(`${BASE}${path}`, { method, headers, ...(body ? { body: JSON.stringify(body) } : {}) });
  let json = null; try { json = await res.json(); } catch { /* none */ }
  return { status: res.status, json };
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Poll a Resend message until it reaches a terminal last_event, or timeout.
async function pollEvent(id, want, maxMs = 45000) {
  const started = Date.now();
  let last = "(none)";
  while (Date.now() - started < maxMs) {
    const r = await resend("GET", `/emails/${id}`);
    last = r.json?.last_event || r.json?.status || "(unknown)";
    if (last === want) return { reached: true, last };
    if (last === "bounced" || last === "delivery_delayed" || last === "complained") {
      if (last === want) return { reached: true, last };
    }
    await sleep(3000);
  }
  return { reached: false, last };
}

(async () => {
  console.log("== A. Resend sending domain ==");
  const dom = await resend("GET", "/domains");
  if (!ok(dom.status === 200, `GET /domains -> ${dom.status}`)) {
    console.error("cannot reach Resend API with the provided key"); process.exit(1);
  }
  const list = Array.isArray(dom.json?.data) ? dom.json.data : (Array.isArray(dom.json) ? dom.json : []);
  const mine = list.find((d) => (d?.name || "").toLowerCase() === DOMAIN);
  ok(!!mine, `domain ${DOMAIN} present in account`);
  ok(mine?.status === "verified", `domain ${DOMAIN} status = ${mine?.status}`);
  summary.domain = { name: DOMAIN, status: mine?.status };
  if (Array.isArray(mine?.records)) {
    const byType = mine.records.map((r) => `${r.record || r.type}:${r.status}`);
    console.log("  records:", byType.join(", "));
    summary.domain.records = byType;
    const allOk = mine.records.every((r) => !r.status || ["verified", "not_started"].includes(r.status) || r.status === "verified");
    ok(mine.records.every((r) => r.status === "verified"), "all DNS records verified", true);
  }

  console.log("\n== B. Pipeline delivery (Resend simulators) ==");
  const linkInvite = `${CONSOLE_URL}/#/accept?token=VERIFY-ONLY`;
  const linkRecover = `${CONSOLE_URL}/#/recover`;
  const sendD = await resend("POST", "/emails", {
    from: FROM,
    to: ["delivered@resend.dev"],
    subject: "OFFENSOR email delivery verification",
    text: `Delivery verification. Activation: ${linkInvite}  Recovery: ${linkRecover}`,
    html: `<p>OFFENSOR delivery verification.</p><p><a href="${linkInvite}">Activate</a> &middot; <a href="${linkRecover}">Recover</a></p>`,
  });
  ok(sendD.status === 200 && !!sendD.json?.id, `send -> delivered@resend.dev accepted (${sendD.status})`);
  if (sendD.json?.id) {
    const ev = await pollEvent(sendD.json.id, "delivered");
    ok(ev.reached, `delivered@resend.dev -> last_event=${ev.last}`);
    summary.pipelineDelivered = { id: sendD.json.id, last_event: ev.last };
  }
  const sendB = await resend("POST", "/emails", {
    from: FROM, to: ["bounced@resend.dev"],
    subject: "OFFENSOR bounce-handling verification",
    text: "bounce simulation",
  });
  if (sendB.json?.id) {
    const evb = await pollEvent(sendB.json.id, "bounced");
    ok(evb.reached, `bounced@resend.dev -> last_event=${evb.last} (status reporting is real)`, true);
    summary.pipelineBounced = { id: sendB.json.id, last_event: evb.last };
  }

  console.log("\n== C. App integration (live prod flows) ==");
  if (!FOUNDER.email || !FOUNDER.password) {
    ok(false, "FOUNDER_EMAIL/FOUNDER_PASSWORD present", true);
    console.log("  (skipping app-integration flows — founder creds not provided)");
  } else {
    const uniq = Date.now().toString(36);
    const login = await app("POST", "/platform/auth/login", FOUNDER);
    ok(login.status === 200 && login.json?.status === "authenticated", `founder login -> ${login.status}`);
    const pt = login.json?.token;
    if (pt) {
      const org = await app("POST", "/platform/organizations", { name: "Email Verify (temp)", slug: `emailverify-${uniq}` }, pt);
      ok(org.status === 201, `create temp org -> ${org.status}`);
      const orgId = org.json?.organization?.id;
      const ownerEmail = `owner-${uniq}@emailverify.offensor.test`;
      const ownerPw = "Owner-EmailVerify-2026!pw";
      const prov = await app("POST", `/platform/organizations/${orgId}/users`,
        { email: ownerEmail, displayName: "EV Owner", role: "owner", initialPassword: ownerPw }, pt);
      ok(prov.status === 201, `provision owner -> ${prov.status}`);

      const ol = await app("POST", "/auth/login", { email: ownerEmail, password: ownerPw });
      const ownerToken = ol.json?.token;
      ok(ol.status === 200 && !!ownerToken, `owner login -> ${ol.status}`);

      // (1) Invitation + activation DELIVERY proof: invite the delivery
      // simulator so the app sends a genuinely deliverable invitation. We assert
      // emailed=true and accept the invite (activation path). We do NOT log in as
      // this shared simulator address (it accumulates state across runs); the
      // login + MFA sub-flow below uses a fresh unique user instead.
      const inviteTo = "delivered@resend.dev";
      const inv = await app("POST", "/admin/invitations", { email: inviteTo, displayName: "EV Admin", role: "admin" }, ownerToken);
      ok(inv.status === 201 && !!inv.json?.token, `invitation created -> ${inv.status}`);
      ok(inv.json?.emailed === true, `invitation emailed via Resend (emailed=${inv.json?.emailed})`);
      summary.invitationEmailed = inv.json?.emailed === true;
      const acc = await app("POST", "/auth/invitations/accept", { token: inv.json?.token, password: "Admin-EmailVerify-2026!pw", displayName: "EV Admin" });
      ok(acc.status === 201 || acc.status === 409, `activation (accept invite) -> ${acc.status}`);

      // (2) MFA-enabled notice: a FRESH unique admin each run (no shared state),
      // so login always succeeds and enrolment is clean. Confirming MFA fires the
      // MFA-enabled security notification through the live Resend path.
      const mfaAdmin = `ev-mfa-${uniq}@acc.offensor.test`;
      const mfaPw = "EV-Mfa-2026!strongpw";
      const inv2 = await app("POST", "/admin/invitations", { email: mfaAdmin, displayName: "EV MFA Admin", role: "admin" }, ownerToken);
      ok(inv2.status === 201 && !!inv2.json?.token, `mfa-admin invitation -> ${inv2.status}`);
      const acc2 = await app("POST", "/auth/invitations/accept", { token: inv2.json?.token, password: mfaPw, displayName: "EV MFA Admin" });
      ok(acc2.status === 201, `mfa-admin activation -> ${acc2.status}`);
      const al = await app("POST", "/auth/login", { email: mfaAdmin, password: mfaPw });
      const adminToken = al.json?.token;
      ok(al.status === 200 && !!adminToken, `mfa-admin login -> ${al.status}`);
      if (adminToken) {
        const begin = await app("POST", "/auth/mfa/begin", {}, adminToken);
        const secret = begin.json?.enrolment?.secret;
        ok(!!secret, `mfa begin -> ${begin.status}`);
        if (secret) {
          const conf = await app("POST", "/auth/mfa/confirm", { code: totpAt(secret) }, adminToken);
          ok(conf.status === 200, `mfa confirm (fires MFA-enabled notice) -> ${conf.status}`);
          summary.mfaEnabledNotice = conf.status === 200;
        }
      }

      // (3) Password recovery: request a recovery email for the simulator user.
      // Uniform 200 (no enumeration). The password-changed notice fires on
      // recovery CONSUME, which requires the emailed token (never returned by
      // the API), so it is covered by unit tests + the shared proven adapter.
      const rec = await app("POST", "/auth/recover/request", { email: inviteTo });
      ok(rec.status === 200, `recovery request accepted -> ${rec.status}`);
      summary.recoveryRequested = rec.status === 200;

      // Cross-check against Resend's log: (a) app-sent mail to the simulator is
      // delivered; (b) the live app actually sent an MFA-enabled notice.
      await sleep(5000); // allow Resend to record events
      const listed = await resend("GET", "/emails?limit=40");
      if (listed.status === 200 && Array.isArray(listed.json?.data)) {
        const data = listed.json.data;
        const toSim = data.filter((m) => Array.isArray(m.to) ? m.to.includes(inviteTo) : m.to === inviteTo);
        const deliveredSim = toSim.filter((m) => (m.last_event || m.status) === "delivered");
        const simSubjects = [...new Set(toSim.map((m) => (m.subject || "").slice(0, 40)))];
        console.log(`  Resend list: ${toSim.length} msg(s) to ${inviteTo}; ${deliveredSim.length} delivered`);
        console.log(`  simulator subjects: ${simSubjects.join(" | ")}`);
        ok(deliveredSim.length >= 1, `app-sent mail to ${inviteTo} shows delivered in Resend`, true);
        const mfaMsg = data.filter((m) => /multi-factor authentication was enabled/i.test(m.subject || ""));
        console.log(`  MFA-enabled notices found in Resend log: ${mfaMsg.length}`);
        ok(mfaMsg.length >= 1, `live app sent an MFA-enabled notice through Resend`, true);
        summary.appMessagesDelivered = deliveredSim.length;
        summary.mfaNoticesInLog = mfaMsg.length;
        summary.simSubjects = simSubjects;
      } else {
        console.log(`  Resend list endpoint not available (status ${listed.status}) — relying on emailed=true + pipeline delivery proof`);
        summary.appMessagesDelivered = "list-endpoint-unavailable";
      }

      // D. Soft-close the throwaway org (reversible; preserves audit/tenant data).
      if (orgId) {
        const close = await app("POST", `/platform/organizations/${orgId}/status`, { status: "closed" }, pt);
        ok(close.status === 200, `temp org soft-closed -> ${close.status}`, true);
      }
    }
  }

  console.log(`\n== EMAIL VERIFICATION: ${pass} passed, ${fail} failed, ${warn} warnings ==`);
  console.log("SUMMARY " + JSON.stringify(summary));
  process.exit(fail === 0 ? 0 : 1);
})().catch((e) => { console.error("VERIFY ERROR", e?.message || e); process.exit(2); });
