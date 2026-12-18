/**
 * Offensor — Founder Super Admin provisioning (secure, one process).
 *
 * Mints the single-use bootstrap token AND consumes it in the same process, so
 * the plaintext token is never printed, logged or stored. The founder's email
 * and chosen password come from the environment (provided as masked CI secrets);
 * neither is echoed. Run this INSIDE the app container, e.g.:
 *
 *   fly ssh console -a <app> -C \
 *     "FOUNDER_EMAIL=... FOUNDER_INITIAL_PASSWORD=... FOUNDER_DISPLAY_NAME='...' \
 *      node /app/scripts/platform-bootstrap-provision.mjs"
 *
 * Idempotent: once a platform admin exists, initBootstrap refuses and this
 * reports "already provisioned" without error — it never creates a second
 * Super Admin and never resets an existing one.
 *
 * There is NO default or hardcoded password: the password is whatever the
 * founder supplied as FOUNDER_INITIAL_PASSWORD, and they can change it (and add
 * MFA) after first sign-in.
 */
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const d = (p) => join(root, p);

const { loadDotenv, closeAllPools } = await import(d("packages/data/dist/index.js"));
const { initBootstrap, consumeBootstrap } = await import(d("packages/iam/dist/index.js"));

loadDotenv();

const email = process.env.FOUNDER_EMAIL;
const password = process.env.FOUNDER_INITIAL_PASSWORD;
const displayName = process.env.FOUNDER_DISPLAY_NAME || "Founder";

function fail(msg) {
  // eslint-disable-next-line no-console
  console.error(`bootstrap-provision: ${msg}`);
  process.exitCode = 1;
}

if (!email || !password) {
  fail("FOUNDER_EMAIL and FOUNDER_INITIAL_PASSWORD must be set (never hardcode them).");
} else if (password.length < 12) {
  fail("FOUNDER_INITIAL_PASSWORD must be at least 12 characters.");
} else {
  try {
    let token;
    try {
      ({ token } = await initBootstrap());
    } catch (e) {
      // Already provisioned, or bootstrap closed — do not create a second admin.
      // eslint-disable-next-line no-console
      console.log(`Founder Super Admin already provisioned — leaving it untouched (${e?.message ?? "closed"}).`);
      await closeAllPools();
      process.exit(0);
    }
    const admin = await consumeBootstrap({ token, email, password, displayName });
    // eslint-disable-next-line no-console
    console.log(`Provisioned Founder Super Admin: ${admin.email} (id ${admin.id}). Token consumed; sign in and enable MFA.`);
  } catch (e) {
    fail(e?.message ?? String(e));
  } finally {
    await closeAllPools();
  }
}
