/**
 * Website visual review + live form check.
 *
 * Captures the public site at desktop (1440×900) and mobile (390×844), opens the
 * products mega-menu, and submits the real contact form end-to-end against the
 * running API (via the preview /api proxy). Screenshots land in
 * apps/website/screenshots/. Requires the preview server on :4175 and the API on
 * :8080 (the orchestrating shell script starts both).
 */
const { chromium } = require("playwright");
const { mkdirSync } = require("node:fs");
const path = require("node:path");

const BASE = process.env.SITE_BASE || "http://127.0.0.1:4175";
const OUT = path.resolve(__dirname, "../apps/website/screenshots");

const PAGES = [
  ["/", "home"],
  ["/platform", "platform"],
  ["/products/command", "product-command"],
  ["/products/proof", "product-proof"],
  ["/products/darkwatch", "product-darkwatch"],
  ["/products/partners", "product-partners"],
  ["/contact", "contact"],
];

// Scroll through the page so IntersectionObserver reveals all fire, then return
// to the top before a full-page capture.
async function triggerReveals(page) {
  await page.evaluate(async () => {
    const step = Math.max(300, Math.floor(window.innerHeight * 0.8));
    for (let y = 0; y <= document.body.scrollHeight; y += step) {
      window.scrollTo(0, y);
      await new Promise((r) => setTimeout(r, 90));
    }
    window.scrollTo(0, 0);
    await new Promise((r) => setTimeout(r, 120));
  });
}

async function shoot(page, route, name, tag) {
  await page.goto(BASE + route, { waitUntil: "networkidle" });
  await page.waitForTimeout(250);
  await triggerReveals(page);
  await page.waitForTimeout(250);
  await page.screenshot({ path: path.join(OUT, `${name}-${tag}.png`), fullPage: true });
  console.log(`  shot ${name}-${tag}`);
}

(async () => {
  mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch({ args: ["--no-sandbox"] });

  // Desktop
  const desktop = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 });
  const dp = await desktop.newPage();
  for (const [route, name] of PAGES) await shoot(dp, route, name, "desktop");

  // Mega menu open
  await dp.goto(BASE + "/", { waitUntil: "networkidle" });
  await dp.getByRole("button", { name: /Products/i }).first().click();
  await dp.waitForTimeout(300);
  await dp.screenshot({ path: path.join(OUT, "home-megamenu-desktop.png") });
  console.log("  shot home-megamenu-desktop");

  // Live contact form submission end-to-end
  const stamp = Date.now();
  const email = `review+${stamp}@example.com`;
  await dp.goto(BASE + "/contact", { waitUntil: "networkidle" });
  await dp.fill("#name", "Review Bot");
  await dp.fill("#email", email);
  await dp.fill("#company", "Playwright Review Ltd");
  await dp.fill("#role", "Verification");
  await dp.selectOption("#interest", "sovereign");
  await dp.fill("#message", "Automated end-to-end verification of the contact form.");
  await dp.getByRole("checkbox").check();
  await dp.getByRole("button", { name: /Request a demo/i }).click();
  await dp.waitForSelector("text=Thank you — your request is in.", { timeout: 8000 });
  await dp.screenshot({ path: path.join(OUT, "contact-success-desktop.png"), fullPage: true });
  console.log(`  shot contact-success-desktop (submitted ${email})`);
  console.log(`SUBMITTED_EMAIL=${email}`);

  await desktop.close();

  // Mobile
  const mobile = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
  const mp = await mobile.newPage();
  for (const [route, name] of PAGES) await shoot(mp, route, name, "mobile");
  // Mobile menu open
  await mp.goto(BASE + "/", { waitUntil: "networkidle" });
  await mp.getByRole("button", { name: /Open menu/i }).click();
  await mp.waitForTimeout(300);
  await mp.screenshot({ path: path.join(OUT, "home-menu-mobile.png") });
  console.log("  shot home-menu-mobile");
  await mobile.close();

  await browser.close();
  console.log("done");
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
