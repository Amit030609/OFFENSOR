/* Live browser verification of the M8.5 Administration console.
 * Signs in as the demo admin, exercises the Administration screen end-to-end,
 * and asserts the role-gating, roster, invite flow and last-owner guard behave.
 * Usage: node scripts/verify-admin-console.cjs [baseUrl] */
const { chromium } = require("/opt/node-tools/node_modules/playwright");

const BASE = process.argv[2] || "http://127.0.0.1:4180";
const ADMIN = { email: "security.lead@meridian-demo.offensor.com", password: "proof-demo-password-2026" };
const ANALYST = { email: "soc.analyst@meridian-demo.offensor.com", password: "proof-demo-password-2026" };

const results = [];
function check(name, ok, detail) { results.push({ name, ok: !!ok, detail: detail || "" }); console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? ` — ${detail}` : ""}`); }

async function login(page, creds) {
  await page.goto(BASE + "/#/login", { waitUntil: "networkidle" });
  await page.fill('input[type=email]', creds.email);
  await page.fill('input[type=password]', creds.password);
  await page.click('button[type=submit]');
  await page.waitForTimeout(1200);
}
async function logout(page) {
  const chip = page.locator('.cx-userchip');
  if (await chip.count()) { await chip.first().click(); await page.waitForTimeout(600); }
}

(async () => {
  const browser = await chromium.launch({ args: ["--no-sandbox"] });
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 });
  const page = await ctx.newPage();
  const consoleErrors = [];
  page.on("console", (m) => { if (m.type() === "error") consoleErrors.push(m.text()); });
  page.on("pageerror", (e) => consoleErrors.push(String(e)));

  try {
    // 1. Admin sees the Administration nav entry
    await login(page, ADMIN);
    const navAdmin = page.locator('.cx-switch__item', { hasText: "Administration" });
    check("admin sees Administration in product switcher", await navAdmin.count() > 0);

    // 2. Navigate to it
    await page.goto(BASE + "/#/admin", { waitUntil: "networkidle" });
    await page.waitForTimeout(800);
    check("Administration screen heading renders", (await page.locator('h1', { hasText: "Organisation & members" }).count()) > 0);

    // 3. Org profile card shows the demo org name
    const bodyText = await page.locator('body').innerText();
    check("org profile shows Meridian name", /Meridian/i.test(bodyText), bodyText.match(/Meridian[^\n]*/)?.[0]);

    // 4. Roster lists seeded members with roles
    const rowText = await page.locator('.cx-table tbody').innerText().catch(() => "");
    check("roster lists the CISO owner", /ciso@meridian-demo\.offensor\.com/.test(rowText));
    check("roster lists the analyst", /soc\.analyst@meridian-demo\.offensor\.com/.test(rowText));
    check("roster shows role badges (owner/admin/analyst/operator/viewer)", /owner/i.test(rowText) && /analyst/i.test(rowText) && /operator/i.test(rowText) && /viewer/i.test(rowText));
    const memberCount = await page.locator('.cx-table tbody tr').count();
    check("roster has the full seeded team (5 members)", memberCount === 5, `rows=${memberCount}`);

    // 5. Invite drawer opens and validates
    await page.locator('button', { hasText: "Invite member" }).first().click();
    await page.waitForTimeout(400);
    check("invite drawer opens", (await page.locator('.cx-drawer').count()) > 0);
    const sendBtn = page.locator('.cx-drawer button', { hasText: "Send invitation" });
    check("invite submit disabled until valid", await sendBtn.isDisabled());
    await page.fill('.cx-drawer input[type=email]', "verify.invitee@meridian-demo.offensor.com");
    await page.fill('.cx-drawer input:not([type=email])', "Verify Invitee (Demo)");
    await page.fill('.cx-drawer input[type=text]', "temp-strong-pass-123456");
    await page.waitForTimeout(200);
    check("invite submit enabled once valid", !(await sendBtn.isDisabled()));
    await sendBtn.click();
    await page.waitForTimeout(1200);
    const afterInvite = await page.locator('.cx-table tbody').innerText().catch(() => "");
    check("invited member appears in roster", /verify\.invitee@meridian-demo\.offensor\.com/.test(afterInvite));

    // 6. Change a role (the invitee viewer → operator)
    const inviteeRow = page.locator('.cx-table tbody tr', { hasText: "verify.invitee@meridian-demo.offensor.com" });
    await inviteeRow.locator('button', { hasText: "Change role" }).click();
    await page.waitForTimeout(300);
    await inviteeRow.locator('select').selectOption("operator");
    await inviteeRow.locator('button', { hasText: "Save" }).click();
    await page.waitForTimeout(1000);
    const afterRole = await inviteeRow.innerText().catch(() => "");
    check("role change persists (viewer → operator)", /operator/i.test(afterRole));

    // 7. Remove the invitee
    await inviteeRow.locator('button', { hasText: "Remove" }).click();
    await page.waitForTimeout(1000);
    const afterRemove = await page.locator('.cx-table tbody').innerText().catch(() => "");
    check("removed member disappears from roster", !/verify\.invitee@meridian-demo\.offensor\.com/.test(afterRemove));

    // 8. Last-owner guard: single-owner org — the owner's actions are disabled in UI
    const ownerRow = page.locator('.cx-table tbody tr', { hasText: "ciso@meridian-demo.offensor.com" });
    const changeBtn = ownerRow.locator('button', { hasText: "Change role" });
    check("last owner: change-role disabled in UI", await changeBtn.isDisabled());

    // 9. Screenshots (desktop/tablet/mobile)
    await page.screenshot({ path: "apps/console/screenshots/admin-verify/01-desktop.png", fullPage: true });
    await page.setViewportSize({ width: 820, height: 1180 });
    await page.waitForTimeout(400);
    await page.screenshot({ path: "apps/console/screenshots/admin-verify/02-tablet.png", fullPage: true });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForTimeout(400);
    await page.screenshot({ path: "apps/console/screenshots/admin-verify/03-mobile.png", fullPage: true });
    check("responsive screenshots captured (desktop/tablet/mobile)", true);

    // 10. Role gating: analyst does NOT see Administration, and the route is restricted
    await page.setViewportSize({ width: 1440, height: 900 });
    await logout(page);
    await login(page, ANALYST);
    const analystNav = page.locator('.cx-switch__item', { hasText: "Administration" });
    check("analyst does NOT see Administration in switcher", (await analystNav.count()) === 0);
    await page.goto(BASE + "/#/admin", { waitUntil: "networkidle" });
    await page.waitForTimeout(600);
    const analystBody = await page.locator('body').innerText();
    check("analyst hitting /admin sees Restricted, not member data", /Restricted/i.test(analystBody) && !/ciso@meridian-demo/.test(analystBody));
    await page.screenshot({ path: "apps/console/screenshots/admin-verify/04-analyst-restricted.png", fullPage: true });

    // 11. No unexpected console errors (ignore benign 401s from auth probing)
    const unexpected = consoleErrors.filter((e) => !/401|403|Failed to load resource/.test(e));
    check("no unexpected console errors", unexpected.length === 0, unexpected.slice(0, 3).join(" | "));

  } catch (e) {
    check("script completed without throwing", false, String(e));
  } finally {
    await browser.close();
  }

  const failed = results.filter((r) => !r.ok);
  console.log(`\n${results.length - failed.length}/${results.length} checks passed`);
  process.exit(failed.length === 0 ? 0 : 1);
})();
