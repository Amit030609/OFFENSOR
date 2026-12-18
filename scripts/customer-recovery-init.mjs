/**
 * Offensor — Customer account recovery initialiser.
 *
 * Generates a one-time password-recovery token for an existing CUSTOMER user and
 * prints it ONCE. The user then uses it on the customer recovery page (or POST
 * /auth/recover/consume) to set a new password; their MFA is cleared and all of
 * their sessions are revoked.
 *
 *   node scripts/customer-recovery-init.mjs user@example.com
 *
 * Only the token hash is stored; the token expires in 1 hour and is single-use.
 *
 * This is an operator-run bridge until a customer email provider is configured:
 * a generated token is NOT a delivered email. Once SMTP/email is set up, the
 * recovery request becomes self-service and this CLI is no longer needed.
 */

import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const d = (p) => join(root, p);

const { loadDotenv, closeAllPools } = await import(d("packages/data/dist/index.js"));
const { initCustomerRecovery } = await import(d("packages/iam/dist/index.js"));

loadDotenv();

const email = process.argv[2];
if (!email) {
  // eslint-disable-next-line no-console
  console.error("\n  Usage: node scripts/customer-recovery-init.mjs <customer-email>\n");
  process.exit(1);
}

try {
  const result = await initCustomerRecovery(email);
  if (!result) {
    // No account enumeration in output beyond what an operator already knows.
    // eslint-disable-next-line no-console
    console.log("\n  No customer account matches " + email + "; nothing was issued.\n");
    process.exitCode = 0;
  } else {
    const base = process.env.OFFENSOR_PUBLIC_URL || "http://localhost:4173";
    // eslint-disable-next-line no-console
    console.log(
      [
        "",
        "  Offensor — Customer account recovery",
        "  ====================================",
        "",
        "  A single-use recovery token has been created for " + result.email + ".",
        "  It expires at " + result.expiresAt + " and is shown only once.",
        "",
        "  RECOVERY TOKEN:",
        "",
        "      " + result.token,
        "",
        "  Send the user to the recovery page with this token and a new strong",
        "  password (minimum 10 characters):",
        "",
        "      " + base + "/#/recover",
        "",
        "  Using it clears their MFA and revokes their existing sessions.",
        "",
      ].join("\n"),
    );
  }
} catch (e) {
  // eslint-disable-next-line no-console
  console.error("\n  Recovery could not be initialised: " + (e && e.message ? e.message : String(e)) + "\n");
  process.exitCode = 1;
} finally {
  await closeAllPools();
}
