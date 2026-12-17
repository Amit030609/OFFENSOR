-- 0017_integrations
-- M8.3 — Unified integration framework.
--
-- STRATEGIC OBJECTIVE
--   Give an organisation one governed way to connect Offensor to the rest of its
--   security stack — SIEMs, ticketing, cloud-security, scanners, identity and
--   messaging tools — so findings flow IN (ingest) and OUT (dispatch) through a
--   single registry, gateway, orchestrator and normalisation layer rather than a
--   tangle of bespoke scripts. Every connector shares one adapter contract, one
--   permission model, one audit trail and one isolated execution boundary.
--
-- HONESTY & SAFETY MODEL (mandatory)
--   * A connector is NOT operational until real credentials and (where relevant)
--     a commercial agreement exist. A real connector records `awaiting_credentials`
--     when a tenant connects it, and the gateway refuses to run it — we never
--     fabricate an integration or invent data from a tool we cannot actually reach.
--     The single `simulated` demo connector is the only source that produces
--     (clearly-labelled) demonstration data without credentials.
--   * No raw secrets live here. Credential material is referenced out-of-band
--     (a secret-manager handle), never stored in these tables; the gateway hands
--     adapters a connection STATUS, not a secret.
--   * Every table is tenant-scoped, ENABLE + FORCE RLS; nothing is shared across
--     organisations. Job event logs are append-only (deny_mutation) so the
--     execution trail is an accountability record.

-- ---- Connections: a tenant's state for a catalogue connector -----------------
CREATE TABLE integration_connections (
  id             text PRIMARY KEY,                     -- icn_<ulid>
  org_id         text NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  connector_key  text NOT NULL,                        -- catalogue key (e.g. 'splunk')
  -- Defaults to NOT connected. A real connector only ever reaches 'connected'
  -- once credentials exist (handled out-of-band by an operator); connecting it
  -- through the app records 'awaiting_credentials'. The simulated demo connector
  -- may be 'connected' to produce clearly-labelled demonstration data.
  status         text NOT NULL DEFAULT 'not_connected'
                   CHECK (status IN ('not_connected','awaiting_credentials','connected','error','disabled')),
  -- Opaque handle to credential material in a secret manager. NEVER the secret
  -- itself; present only once an operator has provisioned credentials.
  credential_ref text,
  note           text,
  last_job_at    timestamptz,
  created_by     text,
  created_at     timestamptz NOT NULL DEFAULT now(),
  updated_at     timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT integration_connections_unique UNIQUE (org_id, connector_key)
);
CREATE INDEX integration_connections_org_idx ON integration_connections (org_id, status);

ALTER TABLE integration_connections ENABLE ROW LEVEL SECURITY;
ALTER TABLE integration_connections FORCE ROW LEVEL SECURITY;
CREATE POLICY integration_connections_isolation ON integration_connections
  USING (org_id = app_current_org())
  WITH CHECK (org_id = app_current_org());
GRANT SELECT, INSERT, UPDATE ON integration_connections TO offensor_app;

-- ---- Jobs: one orchestrated ingest or dispatch run ---------------------------
CREATE TABLE integration_jobs (
  id             text PRIMARY KEY,                     -- ijb_<ulid>
  org_id         text NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  connector_key  text NOT NULL,
  kind           text NOT NULL CHECK (kind IN ('ingest','dispatch')),
  status         text NOT NULL DEFAULT 'queued'
                   CHECK (status IN ('queued','running','succeeded','failed','skipped')),
  -- True when the run produced/handled demonstration data (simulated connector).
  simulated      boolean NOT NULL DEFAULT false,
  -- Run statistics: {found, new, updated, duplicates, delivered, ...}. Real
  -- counts only; a skipped run (connector not operational) records zeros + reason.
  stats          jsonb NOT NULL DEFAULT '{}'::jsonb,
  error          text,
  started_at     timestamptz,
  finished_at    timestamptz,
  created_by     text,
  created_at     timestamptz NOT NULL DEFAULT now(),
  updated_at     timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX integration_jobs_org_idx ON integration_jobs (org_id, connector_key, created_at DESC);

ALTER TABLE integration_jobs ENABLE ROW LEVEL SECURITY;
ALTER TABLE integration_jobs FORCE ROW LEVEL SECURITY;
CREATE POLICY integration_jobs_isolation ON integration_jobs
  USING (org_id = app_current_org())
  WITH CHECK (org_id = app_current_org());
GRANT SELECT, INSERT, UPDATE ON integration_jobs TO offensor_app;

-- ---- Job events: append-only structured execution log ------------------------
CREATE TABLE integration_job_events (
  id             text PRIMARY KEY,                     -- iev_<ulid>
  org_id         text NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  job_id         text NOT NULL REFERENCES integration_jobs(id) ON DELETE CASCADE,
  level          text NOT NULL DEFAULT 'info'
                   CHECK (level IN ('debug','info','warn','error')),
  message        text NOT NULL,
  data           jsonb NOT NULL DEFAULT '{}'::jsonb,
  at             timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX integration_job_events_idx ON integration_job_events (org_id, job_id, at);

ALTER TABLE integration_job_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE integration_job_events FORCE ROW LEVEL SECURITY;
CREATE POLICY integration_job_events_isolation ON integration_job_events
  USING (org_id = app_current_org())
  WITH CHECK (org_id = app_current_org());
-- Append-only: the execution trail is an accountability record.
GRANT SELECT, INSERT ON integration_job_events TO offensor_app;
CREATE TRIGGER integration_job_events_no_mutate
  BEFORE UPDATE OR DELETE ON integration_job_events
  FOR EACH ROW EXECUTE FUNCTION deny_mutation();

-- ---- Findings: normalised, de-duplicated findings ingested from connectors ---
CREATE TABLE integration_findings (
  id             text PRIMARY KEY,                     -- ifd_<ulid>
  org_id         text NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  connector_key  text NOT NULL,
  -- The connector's own identifier for the finding, where it has one.
  external_id    text,
  -- Stable dedup key: same underlying finding → same fingerprint → one row,
  -- re-observation bumps last_seen_at and seen_count rather than duplicating.
  fingerprint    text NOT NULL,
  title          text NOT NULL,
  severity       text NOT NULL DEFAULT 'info'
                   CHECK (severity IN ('critical','high','medium','low','info')),
  category       text NOT NULL DEFAULT 'other',
  status         text NOT NULL DEFAULT 'open'
                   CHECK (status IN ('open','in_progress','resolved','suppressed')),
  asset_ref      text,
  source_job_id  text REFERENCES integration_jobs(id) ON DELETE SET NULL,
  -- True for demonstration data from the simulated connector; the UI labels it.
  simulated      boolean NOT NULL DEFAULT false,
  -- The connector's normalised payload (no secrets). Kept for traceability.
  raw            jsonb NOT NULL DEFAULT '{}'::jsonb,
  first_seen_at  timestamptz NOT NULL DEFAULT now(),
  last_seen_at   timestamptz NOT NULL DEFAULT now(),
  seen_count     integer NOT NULL DEFAULT 1,
  CONSTRAINT integration_findings_dedup UNIQUE (org_id, fingerprint)
);
CREATE INDEX integration_findings_org_idx
  ON integration_findings (org_id, connector_key, severity, last_seen_at DESC);

ALTER TABLE integration_findings ENABLE ROW LEVEL SECURITY;
ALTER TABLE integration_findings FORCE ROW LEVEL SECURITY;
CREATE POLICY integration_findings_isolation ON integration_findings
  USING (org_id = app_current_org())
  WITH CHECK (org_id = app_current_org());
GRANT SELECT, INSERT, UPDATE ON integration_findings TO offensor_app;
