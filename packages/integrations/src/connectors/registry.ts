/**
 * The connector catalogue.
 *
 * Candidate integrations across the security stack, each registered as a
 * descriptor with the standard adapter. These are CANDIDATES for integration,
 * not live connections or endorsements: every real connector requires
 * credentials and reports `not_connected` until an operator provisions them.
 * The simulated demo connector is the only source operational without
 * credentials, and everything it emits is flagged as demonstration data.
 */
import type { ConnectorAdapter } from "./sdk.js";
import type { ConnectorDescriptor } from "../types.js";
import { standardConnector } from "./standard.js";
import { simulatedConnector, SIMULATED_CONNECTOR_KEY } from "./simulated.js";

const real = (d: ConnectorDescriptor) => standardConnector(d);

const CATALOGUE: Record<string, ConnectorAdapter> = {
  [SIMULATED_CONNECTOR_KEY]: simulatedConnector,

  // --- SIEM & log analytics ---------------------------------------------
  splunk: real({
    key: "splunk", name: "Splunk Enterprise Security", category: "siem",
    summary: "Ingest correlated notable events and detections from Splunk ES.",
    directions: ["ingest", "dispatch"], requiresCredentials: true,
    coverageNote: "Requires a Splunk HEC/search credential; ingest maps notable events to findings.",
  }),
  sentinel: real({
    key: "sentinel", name: "Microsoft Sentinel", category: "siem",
    summary: "Ingest incidents and analytics-rule alerts from Microsoft Sentinel.",
    directions: ["ingest", "dispatch"], requiresCredentials: true,
    coverageNote: "Requires an Entra ID app registration with Sentinel read scope.",
  }),
  elastic_security: real({
    key: "elastic_security", name: "Elastic Security", category: "siem",
    summary: "Ingest detection-engine alerts from Elastic Security.",
    directions: ["ingest"], requiresCredentials: true,
    coverageNote: "Requires an Elasticsearch API key with read access to the alerts indices.",
  }),

  // --- Ticketing & workflow ---------------------------------------------
  jira: real({
    key: "jira", name: "Jira", category: "ticketing",
    summary: "Open and update Jira issues for findings and remediation items.",
    directions: ["dispatch"], requiresCredentials: true,
    coverageNote: "Requires a Jira API token and a target project; dispatch creates/links issues.",
  }),
  servicenow: real({
    key: "servicenow", name: "ServiceNow", category: "ticketing",
    summary: "Raise ServiceNow incidents/SIRs for findings and track their state.",
    directions: ["dispatch"], requiresCredentials: true,
    coverageNote: "Requires a ServiceNow instance and OAuth credentials.",
  }),
  linear: real({
    key: "linear", name: "Linear", category: "ticketing",
    summary: "Create Linear issues for findings routed to an engineering team.",
    directions: ["dispatch"], requiresCredentials: true,
    coverageNote: "Requires a Linear API key and a target team.",
  }),

  // --- Cloud security posture -------------------------------------------
  aws_security_hub: real({
    key: "aws_security_hub", name: "AWS Security Hub", category: "cloud_security",
    summary: "Ingest aggregated findings from AWS Security Hub.",
    directions: ["ingest"], requiresCredentials: true,
    coverageNote: "Requires an IAM role with securityhub:GetFindings in each monitored account/region.",
  }),
  gcp_scc: real({
    key: "gcp_scc", name: "Google Security Command Center", category: "cloud_security",
    summary: "Ingest findings from Google Cloud Security Command Center.",
    directions: ["ingest"], requiresCredentials: true,
    coverageNote: "Requires a service account with Security Center Findings Viewer.",
  }),
  azure_defender: real({
    key: "azure_defender", name: "Microsoft Defender for Cloud", category: "cloud_security",
    summary: "Ingest security recommendations and alerts from Defender for Cloud.",
    directions: ["ingest"], requiresCredentials: true,
    coverageNote: "Requires an Entra ID app with reader access to the subscription.",
  }),

  // --- Vulnerability scanners -------------------------------------------
  tenable: real({
    key: "tenable", name: "Tenable", category: "vulnerability_scanner",
    summary: "Ingest vulnerabilities and asset exposure from Tenable.io.",
    directions: ["ingest"], requiresCredentials: true,
    coverageNote: "Requires Tenable.io API access + secret keys.",
  }),
  qualys: real({
    key: "qualys", name: "Qualys VMDR", category: "vulnerability_scanner",
    summary: "Ingest detected vulnerabilities from Qualys VMDR.",
    directions: ["ingest"], requiresCredentials: true,
    coverageNote: "Requires Qualys API credentials and the correct platform POD.",
  }),

  // --- Identity & access -------------------------------------------------
  okta: real({
    key: "okta", name: "Okta", category: "identity",
    summary: "Ingest high-risk sign-in and system-log events from Okta.",
    directions: ["ingest"], requiresCredentials: true,
    coverageNote: "Requires an Okta API token with read access to the system log.",
  }),
  entra_id: real({
    key: "entra_id", name: "Microsoft Entra ID", category: "identity",
    summary: "Ingest identity-protection risk detections from Entra ID.",
    directions: ["ingest"], requiresCredentials: true,
    coverageNote: "Requires an Entra ID app with IdentityRiskEvent.Read.All.",
  }),

  // --- Messaging & alerting ---------------------------------------------
  slack: real({
    key: "slack", name: "Slack", category: "messaging",
    summary: "Post finding and remediation alerts to a Slack channel.",
    directions: ["dispatch"], requiresCredentials: true,
    coverageNote: "Requires a Slack app token and a target channel.",
  }),
  msteams: real({
    key: "msteams", name: "Microsoft Teams", category: "messaging",
    summary: "Post finding and remediation alerts to a Teams channel.",
    directions: ["dispatch"], requiresCredentials: true,
    coverageNote: "Requires a Teams incoming-webhook URL for the target channel.",
  }),
  pagerduty: real({
    key: "pagerduty", name: "PagerDuty", category: "messaging",
    summary: "Trigger PagerDuty incidents for critical findings.",
    directions: ["dispatch"], requiresCredentials: true,
    coverageNote: "Requires a PagerDuty Events API v2 routing key.",
  }),
};

/** The ordered catalogue (simulated demo first). */
export function listCatalogue(): ConnectorDescriptor[] {
  return Object.values(CATALOGUE).map((c) => c.descriptor());
}

/** Resolve an adapter by key, or null if the key is not in the catalogue. */
export function getConnector(key: string): ConnectorAdapter | null {
  return CATALOGUE[key] ?? null;
}

export function getDescriptor(key: string): ConnectorDescriptor | null {
  return CATALOGUE[key]?.descriptor() ?? null;
}

export { SIMULATED_CONNECTOR_KEY };
