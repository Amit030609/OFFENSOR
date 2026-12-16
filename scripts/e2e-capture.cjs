/**
 * Offensor Proof — end-to-end customer journey capture.
 *
 * Drives the real web console against the real API + database and captures
 * screenshots of each step of the customer journey, plus a responsive view.
 * Fails (exit 1) on any uncaught page error or failed verification.
 *
 * Expects the web preview on BASE (default :4173) proxying /api -> API.
 */

const { chromium } = require("playwright");
const path = require("path");
const fs = require("fs");

const BASE = process.env.E2E_BASE || "http://127.0.0.1:4173";
const OUT = path.join(__dirname, "..", "docs", "screenshots");
fs.mkdirSync(OUT, { recursive: true });

const shot = async (page, name) => {
  await page.screenshot({ path: path.join(OUT, name), fullPage: false });
  console.log("  captured", name);
};

async function main() {
  const browser = await chromium.launch();
  const errors = [];
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 });
  const page = await context.newPage();
  page.on("pageerror", (e) => errors.push(`pageerror: ${e.message}`));
  page.on("console", (m) => { if (m.type() === "error") errors.push(`console.error: ${m.text()}`); });

  console.log("[e2e] 1. login");
  await page.goto(BASE, { waitUntil: "networkidle" });
  await page.waitForSelector("text=Sign in");
  await shot(page, "01-login.png");

  await page.click('button:has-text("Continue")');
  await page.waitForSelector("text=Evidence overview", { timeout: 15000 });
  await page.waitForTimeout(400);
  console.log("[e2e] 2. overview");
  await shot(page, "02-overview.png");

  console.log("[e2e] 3. repository");
  await page.click('a.ofs-nav__link:has-text("Repository")');
  await page.waitForSelector("table.ofs-table tbody tr");
  await page.waitForTimeout(300);
  await shot(page, "03-repository.png");

  console.log("[e2e] 4. evidence detail + verify");
  // open the critical Payments API finding
  await page.click('tr:has-text("Authentication bypass")');
  await page.waitForSelector('[data-testid="verify-banner"]');
  await page.waitForFunction(() => {
    const el = document.querySelector('[data-testid="verify-banner"]');
    return el && /Verified & trusted|not trusted|failed/i.test(el.textContent || "");
  }, { timeout: 15000 });
  const verdict = await page.textContent('[data-testid="verify-banner"]');
  if (!/Verified & trusted/i.test(verdict || "")) {
    throw new Error("expected a trusted verification on the demo record, got: " + (verdict || "").slice(0, 80));
  }
  await page.waitForTimeout(300);
  await shot(page, "04-evidence-verify.png");

  // scroll to retest + version history
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight * 0.55));
  await page.waitForTimeout(250);
  await shot(page, "05-evidence-history.png");

  console.log("[e2e] 5. control mapping");
  await page.goto(BASE + "/#/mapping", { waitUntil: "networkidle" });
  await page.waitForSelector("text=Control mapping");
  await page.waitForTimeout(400);
  await shot(page, "06-mapping.png");

  console.log("[e2e] 6. score");
  await page.goto(BASE + "/#/score", { waitUntil: "networkidle" });
  await page.waitForSelector("text=How the score is built");
  await page.waitForTimeout(400);
  await shot(page, "07-score.png");

  console.log("[e2e] 7. export centre");
  await page.goto(BASE + "/#/exports", { waitUntil: "networkidle" });
  await page.waitForSelector('button:has-text("Build & download package")');
  await page.click('button:has-text("Build & download package")');
  await page.waitForSelector("text=Package built", { timeout: 15000 });
  await page.waitForTimeout(300);
  await shot(page, "08-exports.png");

  console.log("[e2e] 8. signing keys");
  await page.goto(BASE + "/#/keys", { waitUntil: "networkidle" });
  await page.waitForSelector("text=Signing keys");
  await page.waitForTimeout(400);
  await shot(page, "09-keys.png");

  console.log("[e2e] 9. responsive (mobile)");
  const mobile = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const mpage = await mobile.newPage();
  mpage.on("pageerror", (e) => errors.push(`pageerror(mobile): ${e.message}`));
  await mpage.goto(BASE, { waitUntil: "networkidle" });
  await mpage.click('button:has-text("Continue")');
  await mpage.waitForSelector("text=Evidence overview", { timeout: 15000 });
  await mpage.waitForTimeout(400);
  await mpage.screenshot({ path: path.join(OUT, "10-overview-mobile.png"), fullPage: false });
  console.log("  captured 10-overview-mobile.png");

  await browser.close();

  if (errors.length) {
    console.error("\n[e2e] page errors detected:");
    for (const e of errors) console.error("  -", e);
    process.exit(1);
  }
  console.log("\n[e2e] journey complete — no page errors.");
}

main().catch((e) => { console.error("[e2e] FAILED:", e); process.exit(1); });
