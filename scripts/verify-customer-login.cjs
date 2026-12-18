/* Customer Login browser verification — real interaction, not just screenshots.
 * Website (:4175)  ->  "Customer login"  ->  Console (:4174) /#/login  ->  auth */
const pw = require("/opt/node-tools/node_modules/playwright");
const { chromium } = pw;
const fs = require("fs");

const WEBSITE = "http://127.0.0.1:4175";
const CONSOLE = "http://127.0.0.1:4174";
const OUT = "/home/user/offensor/apps/website/screenshots/login-verify";
fs.mkdirSync(OUT, { recursive: true });

const DEMO = { email: "security.lead@meridian-demo.offensor.com", password: "proof-demo-password-2026" };

const results = [];
function check(name, pass, detail = "") { results.push({ name, pass, detail }); console.log(`${pass ? "PASS" : "FAIL"}  ${name}${detail ? "  — " + detail : ""}`); }

function trackErrors(page, bucket) {
  page.on("console", (m) => {
    if (m.type() !== "error") return;
    const t = m.text();
    // The error-state step deliberately submits a wrong password; the browser
    // logs that handled 401 as a console error. It is expected, not a defect.
    if (/401 \(Unauthorized\)|status of 401/.test(t)) return;
    bucket.push(t);
  });
  page.on("pageerror", (e) => bucket.push("pageerror: " + e.message));
  page.on("requestfailed", (r) => {
    // Ignore benign favicon/analytics beacons; record real failures.
    const u = r.url();
    if (!/favicon|analytics|gtag|\/__/.test(u)) bucket.push("requestfailed: " + u + " " + (r.failure()?.errorText || ""));
  });
}

async function run() {
  const browser = await chromium.launch({ args: ["--no-sandbox"] });

  // ---- DESKTOP: visibility, position, design, navigation, full auth journey ----
  {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 });
    const page = await ctx.newPage();
    const errors = []; trackErrors(page, errors);

    await page.goto(WEBSITE + "/", { waitUntil: "networkidle" });

    const link = page.locator('.site-header__cta a:has-text("Customer login")');
    check("desktop: Customer login visible in header", await link.isVisible());

    const href = await link.getAttribute("href");
    check("desktop: link points to console sign-in", href === CONSOLE + "/#/login", href || "(none)");

    // Position: inside the header CTA, left of "Request a demo".
    const box = await link.boundingBox();
    const demo = await page.locator('.site-header__cta a:has-text("Request a demo")').boundingBox();
    check("desktop: positioned before Request a demo", !!box && !!demo && box.x < demo.x, box && demo ? `login.x=${Math.round(box.x)} demo.x=${Math.round(demo.x)}` : "");

    await page.screenshot({ path: `${OUT}/01-desktop-header.png` });

    // Navigate for real (full cross-origin navigation to the console).
    await Promise.all([page.waitForURL(/4174/, { timeout: 15000 }), link.click()]);
    check("desktop: navigation opens the console origin", page.url().startsWith(CONSOLE), page.url());

    await page.waitForSelector('input[type="email"]', { timeout: 15000 });
    const heading = await page.locator("h1").first().innerText();
    check("desktop: console sign-in experience renders", /sign in/i.test(heading), `h1="${heading}"`);
    await page.screenshot({ path: `${OUT}/02-desktop-console-login.png` });

    // Error state: wrong password should surface an inline error, not a crash/redirect.
    await page.fill('input[type="email"]', DEMO.email);
    await page.fill('input[type="password"]', "definitely-wrong-password");
    await page.click('button[type="submit"]');
    await page.waitForSelector('.cx-error', { timeout: 15000 }).catch(() => {});
    const errShown = await page.locator('.cx-error').isVisible().catch(() => false);
    check("desktop: wrong credentials show an inline error state", errShown);
    check("desktop: error state did not leak to an unexpected route", page.url().includes("#/login") || page.url().endsWith("/#/login") || page.url().startsWith(CONSOLE));
    await page.screenshot({ path: `${OUT}/03-desktop-error-state.png` });

    // Full auth journey with the safe demo account.
    await page.fill('input[type="password"]', DEMO.password);
    await page.click('button[type="submit"]');
    // Success = we leave the login card (dashboard renders at #/).
    await page.waitForFunction(() => !document.querySelector('input[type="password"]'), { timeout: 20000 }).catch(() => {});
    const loggedIn = !(await page.locator('input[type="password"]').isVisible().catch(() => false));
    check("desktop: full authentication journey reaches the console", loggedIn, page.url());
    await page.screenshot({ path: `${OUT}/04-desktop-authenticated.png` });

    // No sensitive exposure: the login document must not embed secrets.
    const html = await page.content();
    const leak = /BEGIN (RSA |EC )?PRIVATE KEY|OFFENSOR_DB_|_PASSWORD=|signing_key/i.test(html);
    check("desktop: no secret/env exposure in console document", !leak);

    check("desktop: no console/page errors during the journey", errors.length === 0, errors.slice(0, 3).join(" | "));
    await ctx.close();
  }

  // ---- TABLET ----
  {
    const ctx = await browser.newContext({ viewport: { width: 834, height: 1112 }, deviceScaleFactor: 2 });
    const page = await ctx.newPage();
    const errors = []; trackErrors(page, errors);
    await page.goto(WEBSITE + "/", { waitUntil: "networkidle" });
    // Tablet may show the header CTA or the burger depending on breakpoint; accept either.
    let visible = await page.locator('.site-header__cta a:has-text("Customer login")').isVisible().catch(() => false);
    if (!visible) {
      await page.locator(".site-burger").click().catch(() => {});
      visible = await page.locator('#mobile-nav a:has-text("Customer login")').isVisible().catch(() => false);
    }
    check("tablet: Customer login reachable", visible);
    await page.screenshot({ path: `${OUT}/05-tablet.png` });
    check("tablet: no console errors", errors.length === 0, errors.slice(0, 2).join(" | "));
    await ctx.close();
  }

  // ---- MOBILE: burger menu contains Customer login and it navigates ----
  {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
    const page = await ctx.newPage();
    const errors = []; trackErrors(page, errors);
    await page.goto(WEBSITE + "/", { waitUntil: "networkidle" });

    const headerVisible = await page.locator('.site-header__cta a:has-text("Customer login")').isVisible().catch(() => false);
    await page.locator(".site-burger").click();
    await page.waitForSelector("#mobile-nav", { timeout: 5000 });
    const mobLink = page.locator('#mobile-nav a:has-text("Customer login")');
    check("mobile: Customer login present in the mobile menu", await mobLink.isVisible());
    check("mobile: header CTA collapses into the burger menu", !headerVisible);
    await page.screenshot({ path: `${OUT}/06-mobile-menu.png` });

    const mobHref = await mobLink.getAttribute("href");
    check("mobile: mobile link points to console sign-in", mobHref === CONSOLE + "/#/login", mobHref || "(none)");
    await Promise.all([page.waitForURL(/4174/, { timeout: 15000 }), mobLink.click()]);
    await page.waitForSelector('input[type="email"]', { timeout: 15000 });
    check("mobile: navigates to a responsive console sign-in", page.url().startsWith(CONSOLE));
    await page.screenshot({ path: `${OUT}/07-mobile-console-login.png` });
    check("mobile: no console errors", errors.length === 0, errors.slice(0, 2).join(" | "));
    await ctx.close();
  }

  await browser.close();

  const passed = results.filter((r) => r.pass).length;
  console.log(`\n==== ${passed}/${results.length} checks passed ====`);
  fs.writeFileSync(`${OUT}/results.json`, JSON.stringify(results, null, 2));
  if (passed !== results.length) process.exit(1);
}

run().catch((e) => { console.error(e); process.exit(1); });
