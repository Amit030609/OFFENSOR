import { describe, it, expect, beforeEach } from "vitest";
import { closeAllPools } from "@offensor/data";
import { resetDb, makeOrg, ctx } from "./helpers.js";
import {
  listCatalogue, getDescriptor, SIMULATED_CONNECTOR_KEY,
  listConnections, connectConnector, disconnectConnector, provisionCredentials, connectionHealth,
  runIngestJob, runDispatchJob, listJobs, jobDetail, listFindings,
  integrationsOverview,
  isOperational, runIngest, runHealth, fingerprintFor,
  type ConnectorAdapter,
} from "../src/index.js";

async function org(slug: string) {
  const o = await makeOrg(slug, slug);
  return ctx(o.id);
}

describe("connector catalogue", () => {
  it("includes the simulated demo connector and real connectors across categories", () => {
    const cat = listCatalogue();
    expect(cat.find((c) => c.key === SIMULATED_CONNECTOR_KEY)).toBeTruthy();
    // A spread of real connectors.
    for (const key of ["splunk", "jira", "aws_security_hub", "tenable", "okta", "slack"]) {
      const d = getDescriptor(key);
      expect(d, key).toBeTruthy();
      expect(d!.requiresCredentials).toBe(true);
      expect(d!.directions.length).toBeGreaterThan(0);
    }
  });

  it("marks only the simulated connector as not requiring credentials", () => {
    for (const d of listCatalogue()) {
      if (d.key === SIMULATED_CONNECTOR_KEY) expect(d.requiresCredentials).toBe(false);
      else expect(d.requiresCredentials).toBe(true);
    }
  });
});

describe("connections & the honest operational boundary", () => {
  beforeEach(resetDb);

  it("defaults every connector to not connected and not operational", async () => {
    const c = await org("conn-default");
    const views = await listConnections(c);
    expect(views.length).toBe(listCatalogue().length);
    for (const v of views) {
      expect(v.status).toBe("not_connected");
      expect(v.operational).toBe(false);
    }
  });

  it("connecting a REAL connector only reaches awaiting_credentials (never operational)", async () => {
    const c = await org("conn-real");
    const v = await connectConnector(c, "splunk");
    expect(v.status).toBe("awaiting_credentials");
    expect(v.operational).toBe(false);
    expect(v.credentialsProvisioned).toBe(false);
  });

  it("connecting the simulated connector is connected and operational", async () => {
    const c = await org("conn-sim");
    const v = await connectConnector(c, SIMULATED_CONNECTOR_KEY);
    expect(v.status).toBe("connected");
    expect(v.operational).toBe(true);
  });

  it("provisioning credentials moves a real connector to operational; simulated refuses", async () => {
    const c = await org("conn-prov");
    const v = await provisionCredentials(c, "splunk", "secretmanager://offensor/splunk#v1");
    expect(v.status).toBe("connected");
    expect(v.operational).toBe(true);
    expect(v.credentialsProvisioned).toBe(true);
    await expect(provisionCredentials(c, SIMULATED_CONNECTOR_KEY, "x")).rejects.toThrow();
  });

  it("disconnect disables the connector", async () => {
    const c = await org("conn-disc");
    await connectConnector(c, SIMULATED_CONNECTOR_KEY);
    await disconnectConnector(c, SIMULATED_CONNECTOR_KEY);
    const v = (await listConnections(c)).find((x) => x.connectorKey === SIMULATED_CONNECTOR_KEY)!;
    expect(v.status).toBe("disabled");
    expect(v.operational).toBe(false);
  });

  it("rejects unknown connectors", async () => {
    const c = await org("conn-unknown");
    await expect(connectConnector(c, "does-not-exist")).rejects.toThrow();
  });

  it("reports connector health honestly", async () => {
    const c = await org("conn-health");
    const h0 = await connectionHealth(c, "splunk");
    expect(h0.status).toBe("not_connected");
    const hs = await connectionHealth(c, SIMULATED_CONNECTOR_KEY);
    expect(hs.status).toBe("ok");
  });
});

describe("gateway isolation boundary", () => {
  it("isOperational: must be connected; simulated then yes, real needs credentials", () => {
    expect(isOperational(SIMULATED_CONNECTOR_KEY, "not_connected", false)).toBe(false);
    expect(isOperational(SIMULATED_CONNECTOR_KEY, "connected", false)).toBe(true);
    expect(isOperational("splunk", "awaiting_credentials", false)).toBe(false);
    expect(isOperational("splunk", "connected", false)).toBe(false);
    expect(isOperational("splunk", "connected", true)).toBe(true);
  });

  it("refuses to run a non-operational connector (no fabricated data)", async () => {
    const adapter: ConnectorAdapter = {
      descriptor: () => getDescriptor("splunk")!,
      health: async () => ({ status: "not_connected", note: "" }),
      ingest: async () => ({ findings: [{ title: "should never run", severity: "high" }], simulated: false }),
    };
    const outcome = await runIngest(adapter, { connectorKey: "splunk", status: "awaiting_credentials", credentialsProvisioned: false }, {});
    expect(outcome.ok).toBe(false);
    expect(outcome.error).toMatch(/not operational/);
    expect(outcome.result).toBeUndefined();
  });

  it("contains an adapter that throws, capturing logs instead of crashing", async () => {
    const adapter: ConnectorAdapter = {
      descriptor: () => getDescriptor("splunk")!,
      health: async () => ({ status: "ok", note: "" }),
      ingest: async (rt) => { rt.log("info", "starting"); throw new Error("boom"); },
    };
    const outcome = await runIngest(adapter, { connectorKey: "splunk", status: "connected", credentialsProvisioned: true }, {});
    expect(outcome.ok).toBe(false);
    expect(outcome.error).toBe("boom");
    expect(outcome.logs.some((l) => l.message === "starting")).toBe(true);
    expect(outcome.logs.some((l) => l.level === "error")).toBe(true);
  });

  it("enforces a hard timeout on a hanging adapter", async () => {
    const adapter: ConnectorAdapter = {
      descriptor: () => getDescriptor("splunk")!,
      health: async () => ({ status: "ok", note: "" }),
      ingest: () => new Promise(() => { /* never resolves */ }),
    };
    const outcome = await runIngest(
      adapter, { connectorKey: "splunk", status: "connected", credentialsProvisioned: true }, {}, { timeoutMs: 50 },
    );
    expect(outcome.ok).toBe(false);
    expect(outcome.error).toMatch(/timed out/);
  });

  it("health is permitted even when not operational", async () => {
    const adapter: ConnectorAdapter = {
      descriptor: () => getDescriptor("splunk")!,
      health: async () => ({ status: "not_connected", note: "awaiting" }),
    };
    const outcome = await runHealth(adapter, { connectorKey: "splunk", status: "not_connected", credentialsProvisioned: false });
    expect(outcome.ok).toBe(true);
    expect(outcome.result!.status).toBe("not_connected");
  });
});

describe("orchestrator: ingest, normalise, de-duplicate", () => {
  beforeEach(resetDb);

  it("ingests simulated findings into normalised, labelled rows", async () => {
    const c = await org("ing-sim");
    await connectConnector(c, SIMULATED_CONNECTOR_KEY);
    const job = await runIngestJob(c, SIMULATED_CONNECTOR_KEY);
    expect(job.status).toBe("succeeded");
    expect(job.simulated).toBe(true);
    expect(job.stats.new).toBe(4);
    const page = await listFindings(c);
    expect(page.total).toBe(4);
    expect(page.simulatedOnly).toBe(true);
    expect(page.items.every((f) => f.simulated)).toBe(true);
    // Sorted critical-first.
    expect(page.items[0]!.severity).toBe("critical");
  });

  it("de-duplicates on re-ingest: no new rows, seen_count advances", async () => {
    const c = await org("ing-dedup");
    await connectConnector(c, SIMULATED_CONNECTOR_KEY);
    await runIngestJob(c, SIMULATED_CONNECTOR_KEY);
    const job2 = await runIngestJob(c, SIMULATED_CONNECTOR_KEY);
    expect(job2.stats.new).toBe(0);
    expect(job2.stats.updated).toBe(4);
    const page = await listFindings(c);
    expect(page.total).toBe(4); // still four, not eight
    expect(page.items.every((f) => f.seenCount === 2)).toBe(true);
  });

  it("skips (does not fabricate) when a real connector is not operational", async () => {
    const c = await org("ing-skip");
    await connectConnector(c, "aws_security_hub"); // awaiting_credentials
    const job = await runIngestJob(c, "aws_security_hub");
    expect(job.status).toBe("skipped");
    expect(job.stats.new ?? 0).toBe(0);
    const page = await listFindings(c);
    expect(page.total).toBe(0);
  });

  it("fails honestly when a credentialed real connector has no live transport", async () => {
    const c = await org("ing-fail");
    await provisionCredentials(c, "aws_security_hub", "secretmanager://offensor/aws#v1");
    const job = await runIngestJob(c, "aws_security_hub");
    expect(job.status).toBe("failed");
    expect(job.error).toMatch(/not operational|credentials/i);
    const page = await listFindings(c);
    expect(page.total).toBe(0);
  });

  it("records an append-only event log on each job", async () => {
    const c = await org("ing-events");
    await connectConnector(c, SIMULATED_CONNECTOR_KEY);
    const job = await runIngestJob(c, SIMULATED_CONNECTOR_KEY);
    const detail = await jobDetail(c, job.id);
    expect(detail.events.length).toBeGreaterThan(0);
    expect(detail.events.some((e) => e.message.includes("Simulated ingest"))).toBe(true);
  });

  it("rejects ingest on a dispatch-only connector", async () => {
    const c = await org("ing-wrongdir");
    await expect(runIngestJob(c, "jira")).rejects.toThrow();
  });
});

describe("orchestrator: dispatch", () => {
  beforeEach(resetDb);

  it("dispatches a batch through the simulated connector", async () => {
    const c = await org("disp-sim");
    await connectConnector(c, SIMULATED_CONNECTOR_KEY);
    const job = await runDispatchJob(c, SIMULATED_CONNECTOR_KEY, [
      { ref: "f1", title: "Public bucket", severity: "critical" },
      { ref: "f2", title: "Cert expiring", severity: "low" },
    ]);
    expect(job.status).toBe("succeeded");
    expect(job.stats.delivered).toBe(2);
  });

  it("skips dispatch when a real connector is not operational", async () => {
    const c = await org("disp-skip");
    await connectConnector(c, "slack");
    const job = await runDispatchJob(c, "slack", [{ ref: "f1", title: "x", severity: "high" }]);
    expect(job.status).toBe("skipped");
    expect(job.stats.delivered).toBe(0);
  });

  it("rejects dispatch on an ingest-only connector and empty batches", async () => {
    const c = await org("disp-wrong");
    await expect(runDispatchJob(c, "aws_security_hub", [{ ref: "f", title: "t", severity: "low" }])).rejects.toThrow();
    await expect(runDispatchJob(c, SIMULATED_CONNECTOR_KEY, [])).rejects.toThrow();
  });
});

describe("tenant isolation", () => {
  beforeEach(resetDb);

  it("findings and jobs never cross organisations", async () => {
    const a = await org("iso-a");
    const b = await org("iso-b");
    await connectConnector(a, SIMULATED_CONNECTOR_KEY);
    await runIngestJob(a, SIMULATED_CONNECTOR_KEY);

    expect((await listFindings(a)).total).toBe(4);
    expect((await listFindings(b)).total).toBe(0);
    expect((await listJobs(b)).length).toBe(0);
  });
});

describe("overview / marketplace", () => {
  beforeEach(resetDb);

  it("composes grouped connectors, honest totals and the findings summary", async () => {
    const c = await org("ov");
    await connectConnector(c, SIMULATED_CONNECTOR_KEY);
    await provisionCredentials(c, "splunk", "secretmanager://offensor/splunk#v1");
    await runIngestJob(c, SIMULATED_CONNECTOR_KEY);

    const ov = await integrationsOverview(c);
    expect(ov.groups.length).toBeGreaterThan(1);
    expect(ov.totals.connectors).toBe(listCatalogue().length);
    expect(ov.totals.operational).toBeGreaterThanOrEqual(2); // simulated + provisioned splunk
    expect(ov.findings.total).toBe(4);
    expect(ov.recentJobs.length).toBeGreaterThan(0);
    const demoGroup = ov.groups.find((g) => g.category === "demo");
    expect(demoGroup).toBeTruthy();
  });
});

describe("fingerprint stability", () => {
  it("is deterministic and keyed by connector + external id", () => {
    const a = fingerprintFor("splunk", { title: "x", severity: "high", externalId: "e1" });
    const b = fingerprintFor("splunk", { title: "different title", severity: "low", externalId: "e1" });
    const d = fingerprintFor("sentinel", { title: "x", severity: "high", externalId: "e1" });
    expect(a).toBe(b);      // same connector + externalId → same fingerprint
    expect(a).not.toBe(d);  // different connector → different fingerprint
  });
});

// Release pools so the process exits cleanly.
import { afterAll } from "vitest";
afterAll(async () => { await closeAllPools(); });
