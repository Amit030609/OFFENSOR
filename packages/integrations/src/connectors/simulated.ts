/**
 * The simulated demo connector.
 *
 * The ONLY connector that is operational without real credentials. It produces
 * clearly-labelled demonstration findings so the integration framework — the
 * registry, gateway, orchestrator, normalisation and de-duplication — can be
 * exercised end-to-end and shown in the console without pretending any real
 * tool is connected. Every record it emits is flagged `simulated`, and the
 * store and UI carry that flag through so no demo data is ever mistaken for a
 * real finding.
 */
import type { ConnectorDescriptor } from "../types.js";
import {
  type ConnectorAdapter, type ConnectorRuntime, type HealthResult,
  type IngestInput, type IngestResult, type DispatchInput, type DispatchResult,
} from "./sdk.js";

export const SIMULATED_CONNECTOR_KEY = "simulated";

const DESCRIPTOR: ConnectorDescriptor = {
  key: SIMULATED_CONNECTOR_KEY,
  name: "Simulated demo connector",
  category: "demo",
  summary: "Produces clearly-labelled demonstration findings so the integration framework can be exercised without any real tool.",
  directions: ["ingest", "dispatch"],
  requiresCredentials: false,
  coverageNote: "Demonstration only. Every record is flagged simulated and is never counted as real exposure.",
};

/**
 * A fixed set of demonstration findings. Deterministic `externalId`s let the
 * normaliser de-duplicate on re-ingest exactly as a real connector would.
 */
function demoFindings(): IngestResult["findings"] {
  return [
    {
      externalId: "demo-siem-0001",
      title: "Repeated failed admin logins from a single source",
      severity: "high",
      category: "authentication",
      assetRef: "idp:primary",
      status: "open",
      raw: { source: "simulated", rule: "auth.bruteforce", observations: 47 },
    },
    {
      externalId: "demo-siem-0002",
      title: "Outbound traffic to a newly-registered domain",
      severity: "medium",
      category: "network",
      assetRef: "host:web-03",
      status: "open",
      raw: { source: "simulated", rule: "net.newly_seen_domain" },
    },
    {
      externalId: "demo-scan-0007",
      title: "TLS certificate expiring within 14 days",
      severity: "low",
      category: "configuration",
      assetRef: "host:web-03",
      status: "open",
      raw: { source: "simulated", rule: "tls.expiry", daysRemaining: 11 },
    },
    {
      externalId: "demo-cspm-0003",
      title: "Storage bucket readable without authentication",
      severity: "critical",
      category: "cloud_posture",
      assetRef: "cloud:assets-bucket",
      status: "open",
      raw: { source: "simulated", rule: "cspm.public_bucket" },
    },
  ];
}

export const simulatedConnector: ConnectorAdapter = {
  descriptor: () => DESCRIPTOR,
  async health(): Promise<HealthResult> {
    return { status: "ok", note: "Simulated connector is always operational; data is demonstration only." };
  },
  async ingest(rt: ConnectorRuntime, _input: IngestInput): Promise<IngestResult> {
    rt.log("info", "Simulated ingest: emitting demonstration findings", { count: 4 });
    return { findings: demoFindings(), simulated: true };
  },
  async dispatch(rt: ConnectorRuntime, input: DispatchInput): Promise<DispatchResult> {
    rt.log("info", "Simulated dispatch: acknowledging items", { count: input.items.length });
    return {
      delivered: input.items.length,
      reference: `sim-${rt.now()}`,
      simulated: true,
    };
  },
};
