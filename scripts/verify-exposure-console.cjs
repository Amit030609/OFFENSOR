/**
 * M10.5 — CTEM/EASM console visual verification.
 *
 * Logs in through the real UI against the running API and screenshots the four
 * exposure screens (overview + AI panel, scopes & sources, surface inventory,
 * exposures) plus one exposure detail drawer with its score breakdown.
 *
 *   node scripts/verify-exposure-console.cjs
 */
const { chromium } = require("/opt/node-tools/node_modules/playwright");
const path = require("node:path");
const fs = require("node:fs");

const BASE = process.env.E2E_BASE || "http://127.0.0.1:4174";
const EMAIL = "security.lead@meridian-demo.offensor.com";
const PASSWORD = "proof-demo-password-2026";
const OUT = path.join(__dirname, "..", "screenshots", "exposure");
fs.mkdirSync(OUT, { recursive: true });

async function shoot(page, hash, name) {
  await page.goto(`${BASE}/${hash}`, { waitUntil: "networkidle" });
  await page.waitForTimeout(700);
  await page.screenshot({ path: path.join(OUT, name), fullPage: true });
  console.log(`[capture] ${name}`);
}

(async () => {
  const browser = await chromium.launch({ args: ["--no-sandbox"] });
  const context = await browser.newContext({ viewport: { width: 1440, height: 1024 }, deviceScaleFactor: 2 });
  const page = await context.newPage();
  const errors = [];
  page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });

  await page.goto(`${BASE}/#/login`, { waitUntil: "networkidle" });
  await page.fill('input[type="email"]', EMAIL);
  await page.fill('input[type="password"]', PASSWORD);
  await page.click('button[type="submit"]');
  await page.waitForFunction(() => !!localStorage.getItem("offensor.console.session"), null, { timeout: 10000 });
  await page.waitForTimeout(600);

  await shoot(page, "#/exposure", "01-exposure-overview.png");
  await shoot(page, "#/exposure/scopes", "02-exposure-scopes.png");
  await shoot(page, "#/exposure/surface", "03-exposure-surface.png");
  await shoot(page, "#/exposure/exposures", "04-exposure-exposures.png");

  // Open the top exposure's detail drawer (score breakdown + lifecycle actions).
  await page.goto(`${BASE}/#/exposure/exposures`, { waitUntil: "networkidle" });
  await page.waitForTimeout(500);
  const row = await page.$("table.cx-table tbody tr");
  if (row) {
    await row.click();
    await page.waitForTimeout(700);
    await page.screenshot({ path: path.join(OUT, "05-exposure-detail.png"), fullPage: true });
    console.log("[capture] 05-exposure-detail.png");
  }

  // Assert the AI panel and a grounded insight actually rendered.
  await page.goto(`${BASE}/#/exposure`, { waitUntil: "networkidle" });
  await page.waitForTimeout(700);
  const body = await page.evaluate(() => document.body.innerText);
  const checks = {
    aiLabelled: /AI-assisted/i.test(body),
    hasNarrative: /open exposure/i.test(body),
    hasCitations: /Cites:/i.test(body),
    hasSafeguards: /Safeguards/i.test(body),
    noConsoleErrors: errors.length === 0,
  };
  console.log("[verify]", JSON.stringify(checks));
  await browser.close();
  const ok = Object.values(checks).every(Boolean);
  if (!ok) { console.error("[verify] FAILED", errors.slice(0, 5)); process.exit(1); }
  console.log("[verify] all checks passed");
})().catch((e) => { console.error(e); process.exit(1); });
