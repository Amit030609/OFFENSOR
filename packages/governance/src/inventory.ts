/**
 * The authoritative tenant data inventory.
 *
 * Every tenant-scoped table is catalogued here with its data classification,
 * whether it holds personal data, whether it is append-only (immutable), and
 * whether it is retention-eligible (and on which timestamp). This single
 * registry is the source of truth for three things:
 *   1. the data map that governance documents cite;
 *   2. which categories retention enforcement may age out;
 *   3. which tables a tenant erasure must clear and then verify empty.
 *
 * A completeness test cross-checks this registry against the live schema
 * (`information_schema`): every table with an `org_id` column must appear here,
 * so the registry cannot silently fall out of step with the database.
 */

export type Classification = "public" | "internal" | "confidential" | "restricted";

export interface DataCategory {
  /** Physical table name. */
  table: string;
  /** How a tenant addresses its rows. "org_id" for tenant tables; "id" for the org root. */
  orgColumn: "org_id" | "id";
  label: string;
  product: string;
  classification: Classification;
  /** Holds personal data (names, emails, identifiers). */
  pii: boolean;
  /** Immutable (deny_mutation trigger): never updated/deleted outside a privileged erasure. */
  appendOnly: boolean;
  /** When set, retention enforcement may delete rows older than policy, aged on this column. */
  retention?: { ageColumn: string };
  description: string;
}

/** The organization root — erased last, by `id`. Not listed among the org_id tables. */
export const ORG_ROOT: DataCategory = {
  table: "organizations", orgColumn: "id", label: "Organization", product: "core",
  classification: "confidential", pii: true, appendOnly: false,
  description: "The tenant root. Deleting it cascades to tenant-owned rows via ON DELETE CASCADE.",
};

/**
 * Every tenant table carrying an `org_id`. Kept in dependency-agnostic form;
 * erasure drives deletion from the org root's cascade and verifies each of these
 * is empty afterwards. `erasure_log` is intentionally excluded — it is the
 * durable ledger that must SURVIVE an erasure.
 */
export const DATA_CATEGORIES: DataCategory[] = [
  // --- identity & core ---
  { table: "workspaces", orgColumn: "org_id", label: "Workspaces", product: "core", classification: "internal", pii: false, appendOnly: false, description: "Workspaces within the tenant." },
  { table: "org_memberships", orgColumn: "org_id", label: "Memberships", product: "core", classification: "confidential", pii: true, appendOnly: false, description: "User↔org role assignments." },
  { table: "user_invitations", orgColumn: "org_id", label: "Invitations", product: "core", classification: "confidential", pii: true, appendOnly: false, description: "Pending/spent organisation invitations (invitee email + role); cascades on tenant erasure." },
  { table: "sessions", orgColumn: "org_id", label: "Sessions", product: "core", classification: "restricted", pii: true, appendOnly: false, retention: { ageColumn: "expires_at" }, description: "Authenticated sessions; expired rows are retention-eligible." },
  { table: "signing_keys", orgColumn: "org_id", label: "Signing keys", product: "proof", classification: "restricted", pii: false, appendOnly: false, description: "Per-tenant evidence signing keys (public material; secrets in signing_key_secrets)." },
  { table: "domain_events", orgColumn: "org_id", label: "Domain events", product: "core", classification: "internal", pii: false, appendOnly: false, retention: { ageColumn: "occurred_at" }, description: "Transactional event outbox / operational event stream." },
  { table: "audit_log", orgColumn: "org_id", label: "Audit log", product: "core", classification: "restricted", pii: true, appendOnly: true, description: "Tamper-evident record of who did what. Immutable." },

  // --- assets ---
  { table: "assets", orgColumn: "org_id", label: "Assets", product: "assets", classification: "confidential", pii: false, appendOnly: false, description: "The tenant's asset inventory." },

  // --- proof / evidence ---
  { table: "evidence_records", orgColumn: "org_id", label: "Evidence", product: "proof", classification: "confidential", pii: false, appendOnly: false, description: "Signed security evidence." },
  { table: "retest_history", orgColumn: "org_id", label: "Retest history", product: "proof", classification: "confidential", pii: false, appendOnly: true, description: "Append-only retest trail." },
  { table: "export_packages", orgColumn: "org_id", label: "Export packages", product: "proof", classification: "confidential", pii: false, appendOnly: false, description: "Generated evidence export bundles." },

  // --- engine ---
  { table: "authorization_scopes", orgColumn: "org_id", label: "Authorization scopes", product: "engine", classification: "confidential", pii: false, appendOnly: false, description: "Assessment authorization windows." },
  { table: "assessment_runs", orgColumn: "org_id", label: "Assessment runs", product: "engine", classification: "confidential", pii: false, appendOnly: false, description: "Engine run records." },
  { table: "run_steps", orgColumn: "org_id", label: "Run steps", product: "engine", classification: "confidential", pii: false, appendOnly: false, description: "Per-run step execution." },
  { table: "run_findings", orgColumn: "org_id", label: "Run findings", product: "engine", classification: "confidential", pii: false, appendOnly: false, description: "Findings produced by a run." },

  // --- arena ---
  { table: "arena_campaigns", orgColumn: "org_id", label: "Arena campaigns", product: "arena", classification: "internal", pii: false, appendOnly: false, description: "Readiness campaigns." },
  { table: "campaign_runs", orgColumn: "org_id", label: "Campaign runs", product: "arena", classification: "internal", pii: false, appendOnly: false, description: "Campaign run records." },
  { table: "arena_snapshots", orgColumn: "org_id", label: "Arena snapshots", product: "arena", classification: "internal", pii: false, appendOnly: true, description: "Immutable posture history." },
  { table: "benchmark_scores", orgColumn: "org_id", label: "Benchmark scores", product: "arena", classification: "internal", pii: false, appendOnly: false, description: "Benchmark grades." },

  // --- forecast ---
  { table: "forecasts", orgColumn: "org_id", label: "Forecasts", product: "forecast", classification: "internal", pii: false, appendOnly: true, description: "Immutable point-in-time projections." },

  // --- compliance & trust (frameworks/framework_controls are global catalogue tables, not tenant-scoped) ---
  { table: "framework_adoptions", orgColumn: "org_id", label: "Framework adoptions", product: "compliance", classification: "internal", pii: false, appendOnly: false, description: "Adopted frameworks." },
  { table: "control_assignments", orgColumn: "org_id", label: "Control assignments", product: "compliance", classification: "confidential", pii: true, appendOnly: false, description: "Control ownership assignments." },
  { table: "compliance_assessments", orgColumn: "org_id", label: "Compliance assessments", product: "compliance", classification: "confidential", pii: false, appendOnly: true, description: "Immutable assessment snapshots." },
  { table: "trust_profiles", orgColumn: "org_id", label: "Trust profiles", product: "trust", classification: "confidential", pii: false, appendOnly: false, description: "Trust centre profile." },
  { table: "risk_acceptances", orgColumn: "org_id", label: "Risk acceptances", product: "trust", classification: "confidential", pii: true, appendOnly: false, description: "Accepted-risk records." },
  { table: "assurance_documents", orgColumn: "org_id", label: "Assurance documents", product: "trust", classification: "confidential", pii: false, appendOnly: true, description: "Immutable generated assurance docs." },

  // --- elite ---
  { table: "engagements", orgColumn: "org_id", label: "Engagements", product: "elite", classification: "confidential", pii: true, appendOnly: false, description: "Elite engagement records." },
  { table: "engagement_milestones", orgColumn: "org_id", label: "Engagement milestones", product: "elite", classification: "confidential", pii: false, appendOnly: false, description: "Milestones." },
  { table: "engagement_deliverables", orgColumn: "org_id", label: "Engagement deliverables", product: "elite", classification: "confidential", pii: false, appendOnly: false, description: "Deliverables." },

  // --- labs ---
  { table: "lab_advisories", orgColumn: "org_id", label: "Lab advisories", product: "labs", classification: "internal", pii: false, appendOnly: false, description: "Advisory library entries." },

  // --- sovereign ---
  { table: "residency_profiles", orgColumn: "org_id", label: "Residency profiles", product: "sovereign", classification: "confidential", pii: false, appendOnly: false, description: "Data-residency declarations." },
  { table: "data_processing_records", orgColumn: "org_id", label: "Processing records", product: "sovereign", classification: "confidential", pii: true, appendOnly: false, description: "Records of processing activity." },
  { table: "subprocessors", orgColumn: "org_id", label: "Subprocessors", product: "sovereign", classification: "confidential", pii: false, appendOnly: false, description: "Declared subprocessors." },

  // (partner_links / access_delegations are keyed on their own identifiers, not org_id — not tenant-scoped here.)

  // --- darkwatch ---
  { table: "darkwatch_monitors", orgColumn: "org_id", label: "DarkWatch monitors", product: "darkwatch", classification: "confidential", pii: true, appendOnly: false, description: "Monitoring configuration (may include executive/employee selectors)." },
  { table: "darkwatch_providers", orgColumn: "org_id", label: "DarkWatch providers", product: "darkwatch", classification: "restricted", pii: false, appendOnly: false, description: "Provider connection state (credential refs only)." },
  { table: "darkwatch_intel", orgColumn: "org_id", label: "DarkWatch intel", product: "darkwatch", classification: "restricted", pii: true, appendOnly: false, retention: { ageColumn: "detected_at" }, description: "Exposure intelligence; retention-eligible by detection age." },
  { table: "darkwatch_cases", orgColumn: "org_id", label: "DarkWatch cases", product: "darkwatch", classification: "confidential", pii: true, appendOnly: false, description: "Investigation cases." },
  { table: "darkwatch_case_events", orgColumn: "org_id", label: "DarkWatch case events", product: "darkwatch", classification: "confidential", pii: false, appendOnly: true, description: "Append-only case response trail." },

  // --- integrations ---
  { table: "integration_connections", orgColumn: "org_id", label: "Integration connections", product: "integrations", classification: "restricted", pii: false, appendOnly: false, description: "Connector state (credential refs only)." },
  { table: "integration_jobs", orgColumn: "org_id", label: "Integration jobs", product: "integrations", classification: "internal", pii: false, appendOnly: false, retention: { ageColumn: "created_at" }, description: "Connector job history; retention-eligible by age (see limitation note)." },
  { table: "integration_job_events", orgColumn: "org_id", label: "Integration job events", product: "integrations", classification: "internal", pii: false, appendOnly: true, description: "Append-only per-job event log." },
  { table: "integration_findings", orgColumn: "org_id", label: "Integration findings", product: "integrations", classification: "confidential", pii: false, appendOnly: false, description: "Normalised ingested findings." },

  // --- command centre ---
  { table: "command_notifications", orgColumn: "org_id", label: "Notifications", product: "command", classification: "internal", pii: false, appendOnly: false, retention: { ageColumn: "created_at" }, description: "Operational notifications; retention-eligible by age." },
  { table: "remediation_items", orgColumn: "org_id", label: "Remediation items", product: "command", classification: "confidential", pii: true, appendOnly: false, description: "Remediation tracking." },
  { table: "remediation_events", orgColumn: "org_id", label: "Remediation events", product: "command", classification: "confidential", pii: false, appendOnly: true, description: "Append-only remediation history." },

  // --- AI threat intel ---
  { table: "intel_model_providers", orgColumn: "org_id", label: "Intel model providers", product: "intel-ai", classification: "restricted", pii: false, appendOnly: false, description: "Optional model-provider state (credential refs only)." },
  { table: "intel_briefs", orgColumn: "org_id", label: "Intel briefs", product: "intel-ai", classification: "confidential", pii: false, appendOnly: false, description: "Generated threat-intel briefs." },

  // --- governance (this milestone) ---
  { table: "retention_policies", orgColumn: "org_id", label: "Retention policies", product: "governance", classification: "internal", pii: false, appendOnly: false, description: "Per-tenant retention configuration." },

  // --- reporting ---
  { table: "report_runs", orgColumn: "org_id", label: "Report runs", product: "reporting", classification: "internal", pii: false, appendOnly: true, description: "Append-only provenance ledger of generated reports (key, format, row count, integrity hash)." },

  // --- exposure (CTEM/EASM, M10) ---
  { table: "exposure_scopes", orgColumn: "org_id", label: "Exposure scopes", product: "exposure", classification: "confidential", pii: false, appendOnly: false, description: "Authorised discovery scopes (domains/IP ranges/ASNs the tenant attests it controls) and their verification state." },
  { table: "exposure_sources", orgColumn: "org_id", label: "Discovery sources", product: "exposure", classification: "internal", pii: false, appendOnly: false, description: "Per-tenant discovery-source connection state (non-secret config only; credentials never stored here)." },
  { table: "surface_assets", orgColumn: "org_id", label: "Surface assets", product: "exposure", classification: "confidential", pii: false, appendOnly: false, description: "The discovered external attack surface (domains, subdomains, IPs, hosts, services, certificates, endpoints)." },
  { table: "exposures", orgColumn: "org_id", label: "Exposures", product: "exposure", classification: "confidential", pii: false, appendOnly: false, description: "Prioritised, lifecycle-tracked exposures on the external surface." },
  { table: "exposure_events", orgColumn: "org_id", label: "Exposure events", product: "exposure", classification: "confidential", pii: false, appendOnly: true, description: "Append-only CTEM lifecycle and accountability trail for exposures." },
];

/** Tables cleared + verified during a tenant erasure (every org_id table). */
export const ERASABLE_TABLES: readonly string[] = DATA_CATEGORIES.map((c) => c.table);

/** Categories whose rows retention enforcement may age out. */
export const RETENTION_CATEGORIES = DATA_CATEGORIES.filter((c) => c.retention && !c.appendOnly);

export function retentionCategory(name: string): DataCategory | undefined {
  return RETENTION_CATEGORIES.find((c) => c.table === name);
}

/** Non-sensitive classification summary for the console/reports. */
export function inventorySummary() {
  const byClass = DATA_CATEGORIES.reduce<Record<string, number>>((acc, c) => {
    acc[c.classification] = (acc[c.classification] ?? 0) + 1; return acc;
  }, {});
  return {
    tenantTables: DATA_CATEGORIES.length,
    piiCategories: DATA_CATEGORIES.filter((c) => c.pii).length,
    appendOnlyCategories: DATA_CATEGORIES.filter((c) => c.appendOnly).length,
    retentionEligible: RETENTION_CATEGORIES.length,
    byClassification: byClass,
  };
}
