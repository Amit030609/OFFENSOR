/**
 * The standard adapter for a REAL connector.
 *
 * Every catalogue connector that integrates a real external tool uses this
 * adapter. It declares the connector's capabilities (ingest / dispatch) so the
 * orchestrator knows what it can do, and reports health honestly from the
 * connection status. It deliberately contains NO live transport: Offensor does
 * not ship fabricated calls to a tool it has not been credentialed against. The
 * gateway refuses to run a connector that is not operational, so these methods
 * are reached only defensively — and then they refuse rather than invent data.
 */
import type { ConnectorDescriptor } from "../types.js";
import {
  type ConnectorAdapter, type ConnectorRuntime, type HealthResult,
  type IngestResult, type DispatchResult,
  ConnectorNotOperationalError,
} from "./sdk.js";

export function standardConnector(descriptor: ConnectorDescriptor): ConnectorAdapter {
  const supportsIngest = descriptor.directions.includes("ingest");
  const supportsDispatch = descriptor.directions.includes("dispatch");

  const adapter: ConnectorAdapter = {
    descriptor: () => descriptor,
    async health(rt: ConnectorRuntime): Promise<HealthResult> {
      switch (rt.connection.status) {
        case "connected":
          return rt.connection.credentialsProvisioned
            ? { status: "ok", note: "Credentials provisioned; connector is operational." }
            : { status: "not_connected", note: "Marked connected but no credentials are provisioned yet." };
        case "awaiting_credentials":
          return { status: "not_connected", note: "Awaiting credentials — provision them to activate this connector." };
        case "error":
          return { status: "error", note: "The last operation reported an error." };
        case "disabled":
          return { status: "not_connected", note: "Disabled for this organisation." };
        default:
          return { status: "not_connected", note: "Not connected." };
      }
    },
  };

  if (supportsIngest) {
    adapter.ingest = async (rt: ConnectorRuntime): Promise<IngestResult> => {
      // Reached only if the gateway allowed it; a real connector with no live
      // transport refuses rather than fabricate findings.
      throw new ConnectorNotOperationalError(rt.connection.connectorKey);
    };
  }
  if (supportsDispatch) {
    adapter.dispatch = async (rt: ConnectorRuntime): Promise<DispatchResult> => {
      throw new ConnectorNotOperationalError(rt.connection.connectorKey);
    };
  }
  return adapter;
}
