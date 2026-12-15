import { withAdmin } from "../src/tenant-db.js";

/** Truncate all tenant tables (owner role; TRUNCATE is not row-filtered). */
export async function resetDb(): Promise<void> {
  await withAdmin((db) =>
    db.query("TRUNCATE workspaces, organizations RESTART IDENTITY CASCADE"),
  );
}
