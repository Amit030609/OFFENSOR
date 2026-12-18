/**
 * Offensor — Founder Super Admin account recovery initialiser.
 *
 * Generates a one-time recovery token for an existing platform admin and prints
 * it ONCE. The admin then uses it on the Super Admin recovery page (or POST
 * /platform/recovery/consume) to set a new password; MFA is cleared and all
 * platform sessions are revoked.
 *
 *   node scripts/platform-recovery-init.mjs you@example.com
 *
 * Only the token hash is stored; the token expires in 1 hour and is single-use.
 */

import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const d = (p) => join(root, p);

const { loadDotenv, closeAllPools } = await import(d("packages/data/dist/index.js"));
const { initRecovery } = await import(d("packages/iam/dist/index.js"));

loadDotenv();

const email = process.argv[2];
if (!email) {
  // eslint-disable-next-line no-console
  console.error("\n  Usage: node scripts/platform-recovery-init.mjs <founder-email>\n");
  process.exit(1);
}

try {
  const { token, expiresAt } = await initRecovery(email);
  const base = process.env.OFFENSOR_PUBLIC_URL || "http://localhost:4173";
  // eslint-disable-next-line no-console
  console.log(
    [
      "",
      "  Offensor — Super Admin recovery",
      "  ===============================",
      "",
      "  A single-use recovery token has been created for " + email + ".",
      "  It expires at " + expiresAt + " and is shown only once.",
      "",
      "  RECOVERY TOKEN:",
      "",
      "      " + token,
      "",
      "  Open the recovery page and supply this token plus a new strong",
      "  password (minimum 12 characters):",
      "",
      "      " + base + "/#/platform/recover",
      "",
      "  Using it clears MFA and revokes existing Super Admin sessions.",
      "",
    ].join("\n"),
  );
} catch (e) {
  // eslint-disable-next-line no-console
  console.error("\n  Recovery could not be initialised: " + (e && e.message ? e.message : String(e)) + "\n");
  process.exitCode = 1;
} finally {
  await closeAllPools();
}
