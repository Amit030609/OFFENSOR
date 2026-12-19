/**
 * Offensor — Founder Super Admin recovery, delivered by email.
 *
 * Runs INSIDE the production app container (e.g. `fly ssh console -C
 * "node scripts/platform-recovery-email.mjs"`), where the database and the
 * Resend email provider are already configured as container secrets.
 *
 * It:
 *   1. Resolves the active Founder Super Admin automatically (no email arg
 *      needed, so no identifier has to be passed in from outside).
 *   2. Generates a single-use recovery token (hash stored; expires in 1 hour).
 *   3. EMAILS the recovery link + one-time token to the founder's own address
 *      via the platform's configured sender (Resend).
 *   4. Prints ONLY a masked confirmation. The token is never printed, logged,
 *      or returned — it exists only in the founder's inbox.
 *
 * Consuming the token on /#/platform/recover sets a new password, clears MFA,
 * and revokes existing Super Admin sessions (see consumeRecovery).
 */
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const d = (p) => join(root, p);

const { loadDotenv, closeAllPools, withAdmin } = await import(d("packages/data/dist/index.js"));
const { initRecovery } = await import(d("packages/iam/dist/index.js"));
const { senderFromEnv } = await import(d("packages/notify/dist/index.js"));

loadDotenv();

const mask = (email) => {
  const [u, dom] = String(email).split("@");
  if (!dom) return "***";
  return `${u.slice(0, 1)}***@${dom}`;
};

try {
  // 1. Resolve the active founder (prefer the founder flag; fall back to the
  //    single active platform admin). We never print the address in full.
  const admin = await withAdmin((db) =>
    db.maybeOne(
      `SELECT u.email AS email
         FROM platform_admins pa
         JOIN users u ON u.id = pa.user_id
        WHERE pa.status = 'active'
        ORDER BY pa.is_founder DESC
        LIMIT 1`,
    ),
  );
  if (!admin || !admin.email) {
    console.error("No active platform Super Admin found — nothing to recover.");
    process.exitCode = 1;
  } else {
    const email = String(admin.email).trim().toLowerCase();

    // 2. Single-use recovery token (hash stored; plaintext held only in memory).
    const { token, expiresAt } = await initRecovery(email);

    // 3. Build the recovery message. The platform recovery page asks the admin
    //    to PASTE the token, so the token is included in the email body only.
    const base = (
      process.env.OFFENSOR_PUBLIC_CONSOLE_URL ||
      process.env.OFFENSOR_PUBLIC_URL ||
      "https://app.offensor.com"
    ).replace(/\/+$/, "");
    const recoverUrl = `${base}/#/platform/recover`;
    const subject = "OFFENSOR — Super Admin password reset";
    const text = [
      "You (or an operator) requested a password reset for the OFFENSOR Founder Super Admin account.",
      "",
      "1) Open this page:",
      `   ${recoverUrl}`,
      "2) Paste this one-time recovery token:",
      "",
      `   ${token}`,
      "",
      "3) Choose a new password (at least 12 characters).",
      "",
      `This token expires at ${expiresAt} and can be used once. Using it clears`,
      "multi-factor authentication and signs out existing Super Admin sessions.",
      "If you did not request this, you can ignore this email; nothing changes",
      "until the token is used.",
    ].join("\n");
    const esc = (s) => String(s).replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" }[c]));
    const html = [
      "<p>You (or an operator) requested a password reset for the OFFENSOR <strong>Founder Super Admin</strong> account.</p>",
      `<ol><li>Open <a href="${esc(recoverUrl)}">${esc(recoverUrl)}</a></li>`,
      `<li>Paste this one-time recovery token:<br><code style="font-size:14px;word-break:break-all">${esc(token)}</code></li>`,
      "<li>Choose a new password (at least 12 characters).</li></ol>",
      `<p>This token expires at ${esc(expiresAt)} and can be used once. Using it clears multi-factor authentication and signs out existing Super Admin sessions. If you did not request this, ignore this email — nothing changes until the token is used.</p>`,
    ].join("");
    const message = { to: email, subject, text, html, tags: { kind: "platform-recovery" } };

    // 4. Send via the configured provider; refuse to "succeed" silently if no
    //    real delivering provider is configured.
    const { sender, delivering } = senderFromEnv();
    if (!delivering) {
      console.error(`Email provider is not configured for delivery (sender=${sender.name}); no recovery email sent.`);
      process.exitCode = 1;
    } else {
      const outcome = await sender.send(message);
      if (outcome.status === "sent") {
        console.log(`Recovery email dispatched: provider=${sender.name} status=sent to=${mask(email)}`);
      } else {
        console.error(`Recovery email FAILED: provider=${sender.name} status=${outcome.status} detail=${outcome.detail || "-"}`);
        process.exitCode = 1;
      }
    }
  }
} catch (e) {
  console.error("Recovery could not be initialised: " + (e && e.message ? e.message : String(e)));
  process.exitCode = 1;
} finally {
  await closeAllPools();
}
