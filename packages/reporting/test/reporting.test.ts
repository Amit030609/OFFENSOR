import { describe, it, expect, beforeEach, afterAll } from "vitest";
import { closeAllPools, withTenant, getPool } from "@offensor/data";
import { queryAudit } from "@offensor/audit";
import {
  REPORTS,
  reportDef,
  toCsv,
  toHtml,
  contentHash,
  generateReport,
  listReportRuns,
  getReportRun,
} from "../src/index.js";
import { resetDb, makeOrg, ctx, principal, tenant } from "./helpers.js";

afterAll(async () => { await closeAllPools(); });
beforeEach(resetDb);

const COLS = [
  { key: "name", label: "Name" },
  { key: "severity", label: "Severity" },
  { key: "proven", label: "Proven" },
];
const ROWS = [
  { name: "web-01", severity: "high", proven: true },
  { name: 'needs "quote", comma', severity: "low", proven: false },
];

describe("renderers", () => {
  it("CSV quotes fields with commas/quotes and maps booleans", () => {
    const csv = toCsv(COLS, ROWS);
    const lines = csv.trim().split("\r\n");
    expect(lines[0]).toBe("Name,Severity,Proven");
    expect(lines[1]).toBe("web-01,high,yes");
    expect(lines[2]).toBe('"needs ""quote"", comma",low,no');
  });

  it("CSV of no rows is just the header", () => {
    expect(toCsv(COLS, [])).toBe("Name,Severity,Proven\r\n");
  });

  it("HTML escapes content and includes the provenance + classification banner", () => {
    const html = toHtml(
      {
        orgId: "org_x", orgLabel: "Acme", reportKey: "k", reportTitle: "T",
        source: "S", classification: "restricted", generatedBy: "me@x", generatedAt: "2026-01-01T00:00:00Z", rowCount: 2,
      },
      COLS,
      [{ name: "<script>", severity: "high", proven: true }],
    );
    expect(html).toContain("&lt;script&gt;");
    expect(html).not.toContain("<script>");
    expect(html).toContain("restricted");
    expect(html).toContain("Acme");
  });

  it("content hash is stable for the same data and differs for changed data", () => {
    const a = contentHash(toCsv(COLS, ROWS));
    const b = contentHash(toCsv(COLS, ROWS));
    const c = contentHash(toCsv(COLS, [{ name: "x", severity: "low", proven: false }]));
    expect(a).toBe(b);
    expect(a).not.toBe(c);
    expect(a).toMatch(/^[0-9a-f]{64}$/);
  });
});

describe("catalogue", () => {
  it("exposes reports with unique keys and non-empty columns", () => {
    const keys = REPORTS.map((r) => r.key);
    expect(new Set(keys).size).toBe(keys.length);
    for (const r of REPORTS) expect(r.columns.length).toBeGreaterThan(0);
    expect(reportDef("evidence_register")).toBeTruthy();
    expect(reportDef("nope")).toBeUndefined();
  });
});

describe("generateReport — persistence, provenance, audit", () => {
  it("renders CSV, records a run with the data hash, and audits it", async () => {
    const org = await makeOrg("Acme", "acme");
    const def = reportDef("evidence_register")!;
    const rows = [{ findingId: "f1", severity: "high", proven: true, finding: "x" }];
    const out = await generateReport(ctx(org.id), { def, rows, format: "csv", orgLabel: "Acme", actor: principal() });

    expect(out.mediaType).toBe("text/csv; charset=utf-8");
    expect(out.filename).toMatch(/^evidence_register_\d{4}-\d{2}-\d{2}\.csv$/);
    expect(out.run.rowCount).toBe(1);
    expect(out.run.contentHash).toBe(contentHash(toCsv(def.columns, rows)));
    expect(out.content).toContain("Finding ID");

    const runs = await listReportRuns(tenant(org.id));
    expect(runs).toHaveLength(1);
    expect(runs[0]!.id).toBe(out.run.id);

    const got = await getReportRun(tenant(org.id), out.run.id);
    expect(got?.contentHash).toBe(out.run.contentHash);

    const audit = await queryAudit(tenant(org.id), { action: "reporting.report.generated" });
    expect(audit.length).toBe(1);
  });

  it("CSV and HTML of the same data share one integrity hash", async () => {
    const org = await makeOrg("Acme", "acme");
    const def = reportDef("asset_inventory")!;
    const rows = [{ name: "web", kind: "host", identifier: "web.acme", classification: "internal", status: "active", createdAt: "2026-01-01" }];
    const a = await generateReport(ctx(org.id), { def, rows, format: "csv", actor: principal() });
    const b = await generateReport(ctx(org.id), { def, rows, format: "html", actor: principal() });
    expect(a.run.contentHash).toBe(b.run.contentHash);
    expect(b.content.startsWith("<!DOCTYPE html>")).toBe(true);
  });

  it("the run ledger is append-only — first line of defence: the app role has no UPDATE/DELETE grant", async () => {
    const org = await makeOrg("Acme", "acme");
    const def = reportDef("asset_inventory")!;
    await generateReport(ctx(org.id), { def, rows: [], format: "csv", actor: principal() });
    await expect(
      withTenant(tenant(org.id), (db) => db.query("UPDATE report_runs SET row_count = 999")),
    ).rejects.toThrow(/permission denied/i);
    await expect(
      withTenant(tenant(org.id), (db) => db.query("DELETE FROM report_runs")),
    ).rejects.toThrow(/permission denied/i);
  });

  it("the run ledger is append-only — second line of defence: the immutability trigger blocks the privileged owner too", async () => {
    const org = await makeOrg("Beta", "beta");
    const def = reportDef("asset_inventory")!;
    await generateReport(ctx(org.id), { def, rows: [], format: "csv", actor: principal() });
    // The owner is itself subject to FORCE RLS on report_runs, so we set the
    // tenant GUC to make the row visible for the UPDATE/DELETE to match it and
    // trip the trigger — proving the trigger, not RLS, is what blocks mutation.
    const client = await getPool("owner").connect();
    try {
      await client.query("BEGIN");
      await client.query("SELECT set_config('app.current_org', $1, true)", [org.id]);
      await expect(
        client.query("UPDATE report_runs SET row_count = 999"),
      ).rejects.toThrow(/append-only/i);
      await client.query("ROLLBACK");

      await client.query("BEGIN");
      await client.query("SELECT set_config('app.current_org', $1, true)", [org.id]);
      await expect(
        client.query("DELETE FROM report_runs"),
      ).rejects.toThrow(/append-only/i);
      await client.query("ROLLBACK");
    } finally {
      client.release();
    }
    // The run is still intact.
    expect(await listReportRuns(tenant(org.id))).toHaveLength(1);
  });

  it("isolates run history between tenants", async () => {
    const a = await makeOrg("Alpha", "alpha");
    const b = await makeOrg("Bravo", "bravo");
    const def = reportDef("asset_inventory")!;
    await generateReport(ctx(a.id), { def, rows: [], format: "csv", actor: principal() });
    expect(await listReportRuns(tenant(b.id))).toHaveLength(0);
    expect(await listReportRuns(tenant(a.id))).toHaveLength(1);
  });
});
