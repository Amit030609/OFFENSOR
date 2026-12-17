/**
 * Offensor unified console — visual review capture.
 *
 * Logs in through the real UI against the running API, then screenshots every
 * primary screen at desktop and mobile widths. Output: screenshots/console/.
 *
 *   node scripts/console-capture.cjs
 */
const { chromium } = require("playwright");
const path = require("node:path");
const fs = require("node:fs");

const BASE = process.env.E2E_BASE || "http://127.0.0.1:4174";
const EMAIL = "security.lead@meridian-demo.offensor.com";
const PASSWORD = "proof-demo-password-2026";
const OUT = path.join(__dirname, "..", "screenshots", "console");

async function firstEvidenceId(page) {
  // Pull one evidence id from the API so we can deep-link the detail screen.
  const id = await page.evaluate(async () => {
    const s = JSON.parse(localStorage.getItem("offensor.console.session") || "null");
    if (!s) return null;
    const r = await fetch("/api/proof/evidence?limit=1", { headers: { authorization: `Bearer ${s.token}` } });
    const j = await r.json();
    return j.evidence && j.evidence[0] ? j.evidence[0].id : null;
  });
  return id;
}
async function firstRunId(page) {
  return page.evaluate(async () => {
    const s = JSON.parse(localStorage.getItem("offensor.console.session") || "null");
    if (!s) return null;
    const r = await fetch("/api/engine/runs", { headers: { authorization: `Bearer ${s.token}` } });
    const j = await r.json();
    return j.runs && j.runs[0] ? j.runs[0].id : null;
  });
}

async function shoot(page, hash, name) {
  await page.goto(`${BASE}/${hash}`, { waitUntil: "networkidle" });
  await page.waitForTimeout(650);
  await page.screenshot({ path: path.join(OUT, name), fullPage: true });
  console.log(`[capture] ${name}`);
}

async function run(device, suffix, size) {
  const browser = await chromium.launch({ args: ["--no-sandbox"] });
  const context = await browser.newContext({ viewport: size, deviceScaleFactor: 2 });
  const page = await context.newPage();

  // Login screen (logged out).
  await page.goto(`${BASE}/#/login`, { waitUntil: "networkidle" });
  await page.waitForTimeout(400);
  await page.screenshot({ path: path.join(OUT, `01-login-${suffix}.png`), fullPage: true });
  console.log(`[capture] 01-login-${suffix}.png`);

  // Sign in through the form.
  await page.fill('input[type="email"]', EMAIL);
  await page.fill('input[type="password"]', PASSWORD);
  await page.click('button[type="submit"]');
  await page.waitForFunction(() => !!localStorage.getItem("offensor.console.session"), null, { timeout: 10000 });
  await page.waitForTimeout(600);

  const evId = await firstEvidenceId(page);
  const runId = await firstRunId(page);

  // The landing route (#/) is the Command Centre overview — captured as 25 below.
  await shoot(page, "#/engine/runs", `03-engine-runs-${suffix}.png`);
  if (runId) await shoot(page, `#/engine/runs/${runId}`, `04-engine-run-detail-${suffix}.png`);
  await shoot(page, "#/engine/scopes", `05-engine-scopes-${suffix}.png`);
  await shoot(page, "#/arena/posture", `06-arena-posture-${suffix}.png`);
  await shoot(page, "#/arena/campaigns", `07-arena-campaigns-${suffix}.png`);
  await shoot(page, "#/forecast", `08-forecast-${suffix}.png`);
  await shoot(page, "#/proof/evidence", `09-proof-evidence-${suffix}.png`);
  if (evId) {
    await page.goto(`${BASE}/#/proof/evidence/${evId}`, { waitUntil: "networkidle" });
    await page.waitForTimeout(400);
    await page.click("text=Verify signature").catch(() => {});
    await page.waitForTimeout(800);
    await page.screenshot({ path: path.join(OUT, `10-proof-evidence-detail-${suffix}.png`), fullPage: true });
    console.log(`[capture] 10-proof-evidence-detail-${suffix}.png`);
  }
  await shoot(page, "#/proof/score", `11-proof-score-${suffix}.png`);
  await shoot(page, "#/compliance/frameworks", `12-compliance-${suffix}.png`);
  await shoot(page, "#/trust/centre", `13-trust-${suffix}.png`);
  await shoot(page, "#/elite/engagements", `14-elite-engagements-${suffix}.png`);
  const engId = await page.evaluate(async () => {
    const s = JSON.parse(localStorage.getItem("offensor.console.session") || "null");
    if (!s) return null;
    const r = await fetch("/api/elite/engagements", { headers: { authorization: `Bearer ${s.token}` } });
    const j = await r.json();
    return j.engagements && j.engagements[0] ? j.engagements[0].id : null;
  });
  if (engId) await shoot(page, `#/elite/engagements/${engId}`, `15-elite-engagement-detail-${suffix}.png`);
  await shoot(page, "#/labs/advisories", `16-labs-advisories-${suffix}.png`);
  const advId = await page.evaluate(async () => {
    const s = JSON.parse(localStorage.getItem("offensor.console.session") || "null");
    if (!s) return null;
    const r = await fetch("/api/labs/advisories", { headers: { authorization: `Bearer ${s.token}` } });
    const j = await r.json();
    return j.advisories && j.advisories[0] ? j.advisories[0].id : null;
  });
  if (advId) await shoot(page, `#/labs/advisories/${advId}`, `17-labs-advisory-detail-${suffix}.png`);
  await shoot(page, "#/sovereign", `18-sovereign-${suffix}.png`);
  // Partner access management — viewed as the CUSTOMER (Meridian): incoming
  // partner links, granted delegations and the cross-tenant access history.
  await shoot(page, "#/partners/access", `19-partners-access-${suffix}.png`);

  // DarkWatch — external exposure & threat intelligence (simulated demo data).
  await shoot(page, "#/darkwatch", `21-darkwatch-dashboard-${suffix}.png`);
  await shoot(page, "#/darkwatch/monitoring", `22-darkwatch-monitoring-${suffix}.png`);
  await shoot(page, "#/darkwatch/intel", `23-darkwatch-intel-${suffix}.png`);
  await shoot(page, "#/darkwatch/cases", `24-darkwatch-cases-${suffix}.png`);

  // Command Centre — the unified, cross-product security experience (M9).
  await shoot(page, "#/", `25-command-overview-${suffix}.png`);
  await shoot(page, "#/command/findings", `26-command-findings-${suffix}.png`);
  await shoot(page, "#/command/risk", `27-command-risk-${suffix}.png`);
  await shoot(page, "#/command/search", `28-command-search-${suffix}.png`);
  await shoot(page, "#/command/remediation", `29-command-remediation-${suffix}.png`);
  await shoot(page, "#/command/alerts", `30-command-alerts-${suffix}.png`);

  await browser.close();
}

// The partner portfolio is viewed as the PARTNER org (Aegis MSSP), which sees
// only the customer's consented portfolio categories — never raw tenant data.
async function runPartner(suffix, size) {
  const browser = await chromium.launch({ args: ["--no-sandbox"] });
  const context = await browser.newContext({ viewport: size, deviceScaleFactor: 2 });
  const page = await context.newPage();
  await page.goto(`${BASE}/#/login`, { waitUntil: "networkidle" });
  await page.waitForTimeout(300);
  await page.fill('input[type="email"]', "partner.lead@aegis-mssp-demo.offensor.com");
  await page.fill('input[type="password"]', "partner-demo-password-2026");
  await page.click('button[type="submit"]');
  await page.waitForFunction(() => !!localStorage.getItem("offensor.console.session"), null, { timeout: 10000 });
  await page.waitForTimeout(600);
  await shoot(page, "#/partners", `20-partners-portfolio-${suffix}.png`);
  await browser.close();
}

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  console.log("[capture] desktop…");
  await run("desktop", "desktop", { width: 1440, height: 900 });
  console.log("[capture] mobile…");
  await run("mobile", "mobile", { width: 390, height: 844 });
  console.log("[capture] partner portfolio (desktop + mobile)…");
  await runPartner("desktop", { width: 1440, height: 900 });
  await runPartner("mobile", { width: 390, height: 844 });
  console.log("[capture] done →", OUT);
})().catch((e) => { console.error(e); process.exit(1); });
