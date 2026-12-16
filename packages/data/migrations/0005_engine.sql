-- 0005_engine
-- Offensor Engine: the orchestration backbone. Authorised assessment runs that
-- execute SAFE REFERENCE MODULES ONLY within an explicit, time-boxed
-- authorisation scope, and emit signed evidence into Proof.
--
-- Safety model (enforced in code + schema):
--  * No run executes outside an ACTIVE authorisation scope whose window covers
--    "now" and whose domains + targets include the run.
--  * Every run has an emergency stop (stop_requested) checked between steps.
--  * Every scope decision and run transition is audited (audit_log).
--  * All tables are tenant-scoped with ENABLE + FORCE RLS.

-- ---- Authorisation scopes --------------------------------------------------
CREATE TABLE authorization_scopes (
  id            text PRIMARY KEY,                 -- scp_<ulid>
  org_id        text NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  name          text NOT NULL,
  description   text,
  status        text NOT NULL DEFAULT 'draft'
                  CHECK (status IN ('draft','active','revoked','expired')),
  domains       text[] NOT NULL DEFAULT '{}',     -- allowed assessment domains
  targets       jsonb NOT NULL DEFAULT '[]'::jsonb, -- [{identifier, assetId?}]
  allow_ai_testing boolean NOT NULL DEFAULT false, -- gate for AI-agent probes
  window_start  timestamptz,
  window_end    timestamptz,
  authorized_by text,                             -- who approved the scope
  approved_at   timestamptz,
  created_by    text,
  created_at    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX scopes_org_idx ON authorization_scopes (org_id, status);

ALTER TABLE authorization_scopes ENABLE ROW LEVEL SECURITY;
ALTER TABLE authorization_scopes FORCE ROW LEVEL SECURITY;
CREATE POLICY scopes_isolation ON authorization_scopes
  USING (org_id = app_current_org())
  WITH CHECK (org_id = app_current_org());
GRANT SELECT, INSERT, UPDATE ON authorization_scopes TO offensor_app;

-- ---- Assessment runs -------------------------------------------------------
CREATE TABLE assessment_runs (
  id            text PRIMARY KEY,                 -- run_<ulid>
  org_id        text NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  scope_id      text NOT NULL REFERENCES authorization_scopes(id) ON DELETE RESTRICT,
  name          text NOT NULL,
  domain        text NOT NULL,
  target        jsonb NOT NULL,                   -- {identifier, assetId?, metadata?}
  status        text NOT NULL DEFAULT 'draft'
                  CHECK (status IN ('draft','authorized','running','completed','failed','stopped')),
  phase         text,                             -- current pipeline phase
  stop_requested boolean NOT NULL DEFAULT false,
  summary       jsonb NOT NULL DEFAULT '{}'::jsonb,
  requested_by  text,
  authorized_at timestamptz,
  started_at    timestamptz,
  finished_at   timestamptz,
  created_at    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX runs_org_idx   ON assessment_runs (org_id, status);
CREATE INDEX runs_scope_idx ON assessment_runs (org_id, scope_id);

ALTER TABLE assessment_runs ENABLE ROW LEVEL SECURITY;
ALTER TABLE assessment_runs FORCE ROW LEVEL SECURITY;
CREATE POLICY runs_isolation ON assessment_runs
  USING (org_id = app_current_org())
  WITH CHECK (org_id = app_current_org());
GRANT SELECT, INSERT, UPDATE ON assessment_runs TO offensor_app;

-- ---- Run steps (one per module execution) ---------------------------------
CREATE TABLE run_steps (
  id            text PRIMARY KEY,                 -- stp_<ulid>
  org_id        text NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  run_id        text NOT NULL REFERENCES assessment_runs(id) ON DELETE CASCADE,
  phase         text NOT NULL,
  module_id     text NOT NULL,
  status        text NOT NULL
                  CHECK (status IN ('passed','failed','skipped','gated')),
  findings      integer NOT NULL DEFAULT 0,
  detail        jsonb NOT NULL DEFAULT '{}'::jsonb,
  at            timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX run_steps_run_idx ON run_steps (org_id, run_id, at);

ALTER TABLE run_steps ENABLE ROW LEVEL SECURITY;
ALTER TABLE run_steps FORCE ROW LEVEL SECURITY;
CREATE POLICY run_steps_isolation ON run_steps
  USING (org_id = app_current_org())
  WITH CHECK (org_id = app_current_org());
GRANT SELECT, INSERT ON run_steps TO offensor_app;

-- ---- Run findings (link a run to the Proof evidence it produced) -----------
CREATE TABLE run_findings (
  id            text PRIMARY KEY,                 -- rfd_<ulid>
  org_id        text NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  run_id        text NOT NULL REFERENCES assessment_runs(id) ON DELETE CASCADE,
  evidence_id   text NOT NULL,                    -- evr_ id in evidence_records
  finding_id    text NOT NULL,
  severity      text NOT NULL,
  at            timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX run_findings_run_idx ON run_findings (org_id, run_id);

ALTER TABLE run_findings ENABLE ROW LEVEL SECURITY;
ALTER TABLE run_findings FORCE ROW LEVEL SECURITY;
CREATE POLICY run_findings_isolation ON run_findings
  USING (org_id = app_current_org())
  WITH CHECK (org_id = app_current_org());
GRANT SELECT, INSERT ON run_findings TO offensor_app;
