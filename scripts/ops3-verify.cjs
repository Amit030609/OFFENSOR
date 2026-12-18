/* OPS-3 — Complete customer lifecycle browser verification (real interaction).
 *
 * Exercises the end-to-end customer journey against a dedicated, isolated test
 * tenant (seeded by scripts/ops3-seed.mjs):
 *
 *   owner signs in → invites a new admin by activation link →
 *   invitee activates (sets own password) → auto-signs-in → guided onboarding →
 *   enrols MFA → signs out → signs back in WITH MFA →
 *   tenant/super-admin separation (customer token cannot reach /platform/*) →
 *   session expiry (tampered token → expired notice) →
 *   password recovery (operator token → reset → MFA cleared → sign in).
 *
 * Verifies desktop and mobile. Fails the process if any check fails or any
 * unexpected console/page error is seen.
 */
const pw = require("/opt/node-tools/node_modules/playwright");
const { chromium } = pw;
const fs = require("node:fs");
const { execFileSync } = require("node:child_process");
const path = require("node:path");

const ROOT = path.join(__dirname, "..");
const API = "http://127.0.0.1:8080";
const CONSOLE = "http://127.0.0.1:4174";
const OUT = path.join(ROOT, "apps/console/screenshots/ops3-verify");
fs.mkdirSync(OUT, { recursive: true });

const OWNER = { email: "owner@northwind-ops3.offensor.test", password: "ops3-owner-password-2026" };
const INVITEE = { email: "newadmin@northwind-ops3.offensor.test", name: "New Admin (Test)", role: "admin" };
const INVITEE_PASSWORD = "invitee-strong-password-2026";
const RECOVERED_PASSWORD = "recovered-strong-password-2026";

const results = [];
function check(name, pass, detail = "") {
  results.push({ name, pass: !!pass, detail });
  console.log(`${pass ? "PASS" : "FAIL"}  ${name}${detail ? "  — " + detail : ""}`);
}

function trackErrors(page, bucket) {
  page.on("console", (m) => {
    if (m.type() !== "error") return;
    const t = m.text();
    // Handled auth failures (wrong password / expired / MFA required) surface as
    // 401/403 network logs in the browser; these are expected, not defects.
    if (/401|403|Unauthorized|Forbidden|mfa_required/i.test(t)) return;
    bucket.push(t);
  });
  page.on("pageerror", (e) => bucket.push("pageerror: " + e.message));
  page.on("requestfailed", (r) => {
    const u = r.url();
    if (!/favicon|analytics|gtag|\/__/.test(u)) bucket.push("requestfailed: " + u + " " + (r.failure()?.errorText || ""));
  });
}

// Compute a TOTP code from the displayed base32 secret, using the real iam code.
async function totpFor(secret) {
  const mfa = await import(path.join(ROOT, "packages/iam/dist/platform-mfa.js"));
  return mfa.totpAt(secret, Date.now());
}

function issueRecoveryToken(email) {
  const out = execFileSync("node", [path.join(ROOT, "scripts/customer-recovery-init.mjs"), email], {
    cwd: ROOT, encoding: "utf8",
  });
  const m = out.match(/RECOVERY TOKEN:\s*\n\s*\n\s*(\S+)/);
  if (!m) throw new Error("could not parse recovery token from CLI output:\n" + out);
  return m[1];
}

async function signIn(page, email, password, { mfaSecret } = {}) {
  await page.goto(CONSOLE + "/#/login", { waitUntil: "networkidle" });
  // A goto to the same hash URL does not reload the document, which would leave
  // stale React state (e.g. a lingering MFA step). Force a clean mount.
  await page.reload({ waitUntil: "networkidle" });
  await page.waitForSelector('input[type="email"]:not([disabled])', { timeout: 15000 });
  await page.fill('input[type="email"]', email);
  await page.fill('input[type="password"]', password);
  await page.click('button[type="submit"]');
  // Either we land in the console, or an MFA code field appears.
  await page.waitForFunction(() => {
    const code = document.querySelector('input[autocomplete="one-time-code"]');
    const pw = document.querySelector('input[type="password"]');
    return !!code || !pw;
  }, { timeout: 20000 }).catch(() => {});
  const needsCode = await page.locator('input[autocomplete="one-time-code"]').isVisible().catch(() => false);
  if (needsCode) {
    if (!mfaSecret) return { mfaPrompted: true, signedIn: false };
    await page.fill('input[autocomplete="one-time-code"]', await totpFor(mfaSecret));
    await page.click('button[type="submit"]');
    await page.waitForFunction(() => !document.querySelector('input[type="password"]'), { timeout: 20000 }).catch(() => {});
  }
  const signedIn = !(await page.locator('input[type="password"]').isVisible().catch(() => false));
  return { mfaPrompted: needsCode, signedIn };
}

async function run() {
  const browser = await chromium.launch({ args: ["--no-sandbox"] });
  let activationLink = null;
  let mfaSecret = null;

  // ============ DESKTOP ============
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 });

  // ---- 1. Owner signs in ----
  {
    const page = await ctx.newPage();
    const errs = []; trackErrors(page, errs);
    const r = await signIn(page, OWNER.email, OWNER.password);
    check("owner can sign in", r.signedIn, page.url());
    await page.screenshot({ path: `${OUT}/01-owner-dashboard.png` });

    // ---- 2. Owner invites a new admin by activation link ----
    await page.goto(CONSOLE + "/#/admin", { waitUntil: "networkidle" });
    await page.waitForSelector('button:has-text("Invite member")', { timeout: 15000 });
    await page.click('button:has-text("Invite member")');
    await page.waitForSelector('.ofs-input[type="email"]', { timeout: 10000 });
    await page.fill('.ofs-input[type="email"]', INVITEE.email);
    // Full name field is the text input in the drawer.
    await page.fill('input.ofs-input:not([type="email"]):not([type="password"])', INVITEE.name);
    await page.selectOption('select.ofs-input', INVITEE.role);
    await page.click('button:has-text("Create invitation")');
    // The drawer flips to "Invitation created" with a readonly activation link.
    await page.waitForSelector('text=Invitation created', { timeout: 15000 });
    activationLink = await page.locator('input.ofs-input[readonly]').inputValue();
    check("owner creates an activation link", /#\/accept\?token=/.test(activationLink || ""), activationLink || "(none)");
    await page.screenshot({ path: `${OUT}/02-activation-link.png` });
    await page.click('button:has-text("Done")');

    // The invitation now shows in the list as pending.
    await page.goto(CONSOLE + "/#/admin", { waitUntil: "networkidle" });
    await page.waitForSelector('text=Invitations', { timeout: 10000 });
    const pendingShown = await page.locator(`tr:has-text("${INVITEE.email}")`).first().isVisible().catch(() => false);
    check("pending invitation appears in the admin list", pendingShown);
    check("owner journey free of unexpected errors", errs.length === 0, errs.slice(0, 3).join(" | "));
    await page.close();
  }

  // ---- 3. Invitee activates via the link in a FRESH context (no owner session) ----
  const inviteeCtx = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 });
  {
    const page = await inviteeCtx.newPage();
    const errs = []; trackErrors(page, errs);
    // activationLink is an absolute URL already (built against console origin).
    await page.goto(activationLink, { waitUntil: "networkidle" });
    await page.waitForSelector('h1:has-text("Activate your account")', { timeout: 15000 });
    const previewsOrg = await page.locator('text=Northwind Grid (OPS-3 Test)').isVisible().catch(() => false);
    check("activation page previews the invitation (org + role)", previewsOrg);
    await page.screenshot({ path: `${OUT}/03-activate.png` });

    const pwFields = page.locator('input[type="password"]');
    await pwFields.nth(0).fill(INVITEE_PASSWORD);
    await pwFields.nth(1).fill(INVITEE_PASSWORD);
    await page.click('button:has-text("Activate & sign in")');
    // Should auto-sign-in and land on onboarding.
    await page.waitForFunction(() => location.hash.startsWith("#/welcome"), { timeout: 20000 }).catch(() => {});
    check("invitee is signed in and sent to onboarding", page.url().includes("#/welcome"), page.url());
    await page.waitForSelector("text=/onboarding|get (your|set)|welcome/i", { timeout: 10000 }).catch(() => {});
    const onboardingVisible = await page.locator("text=/complete/i").first().isVisible().catch(() => false);
    check("guided onboarding renders for the new customer", onboardingVisible);
    await page.screenshot({ path: `${OUT}/04-onboarding.png` });

    // ---- 4. New user enrols MFA from Account security ----
    await page.goto(CONSOLE + "/#/account/security", { waitUntil: "networkidle" });
    await page.waitForSelector('button:has-text("Set up MFA")', { timeout: 15000 });
    await page.click('button:has-text("Set up MFA")');
    await page.waitForSelector("text=Setup key", { timeout: 10000 });
    mfaSecret = (await page.locator(".ofs-field code").innerText()).trim();
    check("MFA enrolment reveals a setup secret", /^[A-Z2-7]{16,}$/.test(mfaSecret), mfaSecret);
    await page.fill('input[autocomplete="one-time-code"]', await totpFor(mfaSecret));
    await page.click('button:has-text("Confirm & enable")');
    await page.waitForSelector("text=Enabled", { timeout: 10000 }).catch(() => {});
    const enabled = await page.locator('text=Enabled').first().isVisible().catch(() => false);
    check("MFA is enabled after confirming a valid code", enabled);
    await page.screenshot({ path: `${OUT}/05-mfa-enabled.png` });

    // ---- 6. Separation: a customer token must NOT reach the platform control plane ----
    const sep = await page.evaluate(async () => {
      // Go through the console's own /api proxy (same origin), exactly as the app
      // would, using the customer's own bearer token.
      const raw = localStorage.getItem("offensor.console.session");
      const token = raw ? JSON.parse(raw).token : null;
      const res = await fetch("/api/platform/overview", { headers: token ? { authorization: "Bearer " + token } : {} });
      return res.status;
    });
    check("customer token is rejected by the Super Admin control plane", sep === 401 || sep === 403, "HTTP " + sep);

    // ---- 5. Sign out, then sign back in WITH MFA ----
    await page.click('button:has-text("Sign out")');
    await page.waitForFunction(() => location.hash.includes("/login"), { timeout: 10000 }).catch(() => {});
    const noMfaResult = await signIn(page, INVITEE.email, INVITEE_PASSWORD);
    check("sign-in now challenges for an MFA code", noMfaResult.mfaPrompted && !noMfaResult.signedIn);
    const mfaResult = await signIn(page, INVITEE.email, INVITEE_PASSWORD, { mfaSecret });
    check("invitee signs in with a valid MFA code", mfaResult.signedIn, page.url());
    await page.screenshot({ path: `${OUT}/06-mfa-login.png` });

    // ---- 7. Session expiry: a tampered/old token is rejected and shows the expired notice ----
    await page.evaluate(() => {
      const raw = localStorage.getItem("offensor.console.session");
      if (raw) {
        const s = JSON.parse(raw);
        s.token = s.token.slice(0, -6) + "xxxxxx"; // corrupt the signature
        localStorage.setItem("offensor.console.session", JSON.stringify(s));
      }
    });
    await page.goto(CONSOLE + "/#/admin", { waitUntil: "networkidle" });
    await page.waitForFunction(() => location.hash.includes("/login"), { timeout: 15000 }).catch(() => {});
    const expiredNotice = await page.locator("text=/session expired/i").isVisible().catch(() => false);
    check("an invalid session is bounced to sign-in with an expiry notice", expiredNotice, page.url());
    await page.screenshot({ path: `${OUT}/07-session-expired.png` });

    check("invitee journey free of unexpected errors", errs.length === 0, errs.slice(0, 3).join(" | "));
    await page.close();
  }

  // ---- 8. Recovery: operator token → reset → MFA cleared → sign in (no MFA prompt) ----
  {
    const token = issueRecoveryToken(INVITEE.email);
    const page = await inviteeCtx.newPage();
    const errs = []; trackErrors(page, errs);
    await page.goto(CONSOLE + `/#/recover?token=${encodeURIComponent(token)}`, { waitUntil: "networkidle" });
    await page.waitForSelector('h1:has-text("Recover access")', { timeout: 15000 });
    const pwFields = page.locator('input[type="password"]');
    await pwFields.nth(1).fill(RECOVERED_PASSWORD); // new password (0 is the token field)
    await pwFields.nth(2).fill(RECOVERED_PASSWORD); // confirm
    await page.click('button:has-text("Reset password")');
    await page.waitForSelector("text=Password reset", { timeout: 15000 });
    check("recovery resets the password", true);
    await page.screenshot({ path: `${OUT}/08-recovery-done.png` });

    // After recovery MFA is cleared: sign in with the new password should NOT be challenged.
    const r = await signIn(page, INVITEE.email, RECOVERED_PASSWORD);
    check("after recovery, sign-in succeeds with the new password and MFA is cleared", r.signedIn && !r.mfaPrompted, page.url());
    check("recovery journey free of unexpected errors", errs.length === 0, errs.slice(0, 3).join(" | "));
    await page.close();
  }

  await ctx.close();
  await inviteeCtx.close();

  // ============ MOBILE (responsive) ============
  {
    const m = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
    const page = await m.newPage();
    const errs = []; trackErrors(page, errs);
    await page.goto(CONSOLE + "/#/login", { waitUntil: "networkidle" });
    await page.waitForSelector('input[type="email"]', { timeout: 15000 });
    const emailBox = await page.locator('input[type="email"]').boundingBox();
    check("mobile: sign-in form fits the viewport width", !!emailBox && emailBox.width <= 390, emailBox ? `w=${Math.round(emailBox.width)}` : "");
    const hasActivate = await page.locator('a:has-text("Activate your account")').isVisible().catch(() => false);
    const hasRecover = await page.locator('a:has-text("Forgot password")').isVisible().catch(() => false);
    check("mobile: activate + recover links are present on sign-in", hasActivate && hasRecover);
    await page.screenshot({ path: `${OUT}/09-mobile-login.png` });

    // Mobile sign-in + onboarding render.
    const r = await signIn(page, OWNER.email, OWNER.password);
    check("mobile: owner can sign in", r.signedIn, page.url());
    await page.goto(CONSOLE + "/#/welcome", { waitUntil: "networkidle" });
    await page.waitForSelector("text=/complete/i", { timeout: 10000 }).catch(() => {});
    const onboard = await page.locator("text=/complete/i").first().isVisible().catch(() => false);
    check("mobile: onboarding renders responsively", onboard);
    await page.screenshot({ path: `${OUT}/10-mobile-onboarding.png` });
    check("mobile: journey free of unexpected errors", errs.length === 0, errs.slice(0, 3).join(" | "));
    await m.close();
  }

  await browser.close();

  const passed = results.filter((r) => r.pass).length;
  console.log(`\n==== ${passed}/${results.length} checks passed ====`);
  fs.writeFileSync(`${OUT}/results.json`, JSON.stringify(results, null, 2));
  if (passed !== results.length) process.exit(1);
}

run().catch((e) => { console.error(e); process.exit(1); });
