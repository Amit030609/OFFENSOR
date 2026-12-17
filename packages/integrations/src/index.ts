/**
 * @offensor/integrations — the unified integration framework.
 *
 * One connector registry, gateway, orchestrator, isolated execution boundary,
 * results normalisation and findings de-duplication for every external tool
 * Offensor connects to. Connectors share one adapter contract, one permission
 * model and one audit trail, and report Not connected until real credentials
 * are provisioned — nothing here fabricates an integration or invents data.
 */
export * from "./types.js";

export {
  ConnectionId, IntegrationJobId, JobEventId, IntegrationFindingId,
} from "./ids.js";

// Catalogue
export {
  listCatalogue, getConnector, getDescriptor, SIMULATED_CONNECTOR_KEY,
} from "./connectors/registry.js";
export {
  type ConnectorAdapter, type ConnectorRuntime, type HealthResult,
  type IngestInput, type IngestResult, type DispatchInput, type DispatchResult, type DispatchItem,
  ConnectorNotOperationalError, DirectionNotSupportedError,
} from "./connectors/sdk.js";

// Gateway (isolated execution boundary)
export {
  isOperational, runHealth, runIngest, runDispatch,
  type GatewayOutcome, type GatewayLogLine, type RunOptions,
} from "./gateway.js";

// Connections (per-tenant state)
export {
  listConnections, connectConnector, disconnectConnector, provisionCredentials, connectionHealth,
} from "./connections.js";

// Orchestrator (jobs + reads)
export {
  runIngestJob, runDispatchJob, listJobs, jobDetail, listFindings,
  type ListJobsFilter, type FindingsFilter, type FindingsPage,
} from "./orchestrator.js";

// Normalisation
export { fingerprintFor, normaliseAndStore, type NormaliseStats } from "./normalise.js";

// Overview / marketplace
export { integrationsOverview } from "./overview.js";
