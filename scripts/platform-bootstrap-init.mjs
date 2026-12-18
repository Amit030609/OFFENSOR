/**
 * Offensor — Founder Super Admin bootstrap initialiser.
 *
 * Generates a single-use bootstrap secret, stores only its hash in the
 * database, and prints the plaintext token ONCE. The founder then uses that
 * token at the `/platform/bootstrap` endpoint (or the Super Admin sign-in
 * page) to create their account with a password they choose.
 *
 *   node scripts/platform-bootstrap-init.mjs
 *
 * Security notes:
 *   - The token is shown only here; it is never stored in plaintext, logged, or
 *     committed. Keep it somewhere safe and use it once.
 *   - This refuses to run once any platform admin already exists — the control
 *     plane is then provisioned and must not be re-opened.
 *   - No password or credential is set by this script. There is no default
 *     admin account.
 *
 * Target the main database by default; set OFFENSOR_USE_TEST_DB=true for tests.
 */

import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const d = (p) => join(root, p);

const { loadDotenv, closeAllPools } = await import(d("packages/data/dist/index.js"));
const { initBootstrap } = await import(d("packages/iam/dist/index.js"));

loadDotenv();

try {
  const { token, createdAt } = await initBootstrap();
  const base = process.env.OFFENSOR_PUBLIC_URL || "http://localhost:4173";
  // eslint-disable-next-line no-console
  console.log(
    [
      "",
      "  Offensor — Founder Super Admin bootstrap",
      "  ========================================",
      "",
      "  A single-use bootstrap token has been created (" + createdAt + ").",
      "  Copy it now — it is shown only once and is not stored in plaintext.",
      "",
      "  BOOTSTRAP TOKEN:",
      "",
      "      " + token,
      "",
      "  Next step: open the Super Admin sign-in page and choose \"First-time",
      "  setup\", or POST to /platform/bootstrap, supplying:",
      "    - this token",
      "    - your email",
      "    - a strong password (minimum 12 characters)",
      "    - your display name",
      "",
      "  Super Admin sign-in:  " + base + "/#/platform",
      "",
      "  After you provision your account the token is consumed and cannot be",
      "  reused. If you lose it before first use, run this script again.",
      "",
    ].join("\n"),
  );
} catch (e) {
  // eslint-disable-next-line no-console
  console.error("\n  Bootstrap could not be initialised: " + (e && e.message ? e.message : String(e)) + "\n");
  process.exitCode = 1;
} finally {
  await closeAllPools();
}
