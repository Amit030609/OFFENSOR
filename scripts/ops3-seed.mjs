/**
 * OPS-3 — customer lifecycle verification seed.
 *
 * Creates an isolated test tenant with a single owner/admin, distinct from the
 * demonstration tenant, so the customer-onboarding browser journey can run
 * against accounts of its own. Idempotent: re-running wipes and rebuilds only
 * this tenant and its users/invitations.
 *
 * ALL DATA HERE IS FICTIONAL TEST DATA. Run against the main DB:
 *   node scripts/ops3-seed.mjs
 */

import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const d = (p) => join(root, p);

const { createOrganization, withAdmin, closeAllPools } = await import(d("packages/data/dist/index.js"));
const { tenant } = await import(d("packages/platform-core/dist/index.js"));
const { registerUser, addMembership } = await import(d("packages/iam/dist/index.js"));

const TEST = {
  orgName: "Northwind Grid (OPS-3 Test)",
  orgSlug: "northwind-ops3",
  owner: {
    email: "owner@northwind-ops3.offensor.test",
    displayName: "Nadia Owner (OPS-3 Test)",
    password: "ops3-owner-password-2026",
  },
  // The person the owner will invite during the browser journey. Removed on each
  // seed so the activation path always starts clean.
  invitee: "newadmin@northwind-ops3.offensor.test",
};

async function wipe() {
  await withAdmin(async (q) => {
    // Several tables are append-only (deny_mutation trigger), which otherwise
    // blocks the ON DELETE CASCADE from the organization/users rows. Disable
    // those triggers just for this administrative wipe, then restore them.
    const rows = await q.query(
      `SELECT tgrelid::regclass::text AS tbl FROM pg_trigger
       WHERE NOT tgisinternal AND tgfoid = 'deny_mutation'::regproc`,
    );
    const appendOnly = rows.map((r) => r.tbl);
    for (const t of appendOnly) await q.query(`ALTER TABLE ${t} DISABLE TRIGGER USER`);
    try {
      await q.query(`DELETE FROM organizations WHERE slug = $1`, [TEST.orgSlug]);
      await q.query(
        `DELETE FROM users WHERE email = ANY($1) OR email LIKE $2`,
        [[TEST.owner.email, TEST.invitee], "%@northwind-ops3.offensor.test"],
      );
    } finally {
      for (const t of appendOnly) await q.query(`ALTER TABLE ${t} ENABLE TRIGGER USER`);
    }
  });
}

async function main() {
  await wipe();
  const org = await createOrganization({ name: TEST.orgName, slug: TEST.orgSlug });
  const ctx = tenant(org.id);
  const owner = await registerUser({
    email: TEST.owner.email,
    displayName: TEST.owner.displayName,
    password: TEST.owner.password,
  });
  await addMembership(ctx, owner.id, "admin");

  console.log(JSON.stringify({
    orgId: org.id,
    orgName: TEST.orgName,
    owner: { email: TEST.owner.email, password: TEST.owner.password },
    invitee: TEST.invitee,
  }, null, 2));
}

main()
  .then(() => closeAllPools())
  .then(() => process.exit(0))
  .catch(async (e) => { console.error(e); await closeAllPools().catch(() => {}); process.exit(1); });
