-- 0003_assets_audit
-- Shared asset inventory, append-only audit log, and a durable domain-event
-- outbox. All tenant-scoped with ENABLE + FORCE RLS.

-- ---- Shared asset inventory ------------------------------------------------
CREATE TABLE assets (
  id             text PRIMARY KEY,
  org_id         text NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  workspace_id   text REFERENCES workspaces(id) ON DELETE SET NULL,
  kind           text NOT NULL CHECK (kind IN (
                   'host','web_app','api','cloud_account','identity',
                   'repository','ot_device','ai_agent','data_store','other')),
  name           text NOT NULL,
  identifier     text NOT NULL,                 -- hostname / url / arn / etc.
  classification text NOT NULL DEFAULT 'internal'
                   CHECK (classification IN ('public','internal','confidential','restricted')),
  status         text NOT NULL DEFAULT 'active'
                   CHECK (status IN ('active','archived')),
  metadata       jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at     timestamptz NOT NULL DEFAULT now(),
  updated_at     timestamptz NOT NULL DEFAULT now(),
  UNIQUE (org_id, kind, identifier)
);
CREATE INDEX assets_org_idx    ON assets (org_id);
CREATE INDEX assets_kind_idx   ON assets (org_id, kind);
CREATE INDEX assets_status_idx ON assets (org_id, status);

CREATE TRIGGER assets_touch BEFORE UPDATE ON assets
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

ALTER TABLE assets ENABLE ROW LEVEL SECURITY;
ALTER TABLE assets FORCE ROW LEVEL SECURITY;
CREATE POLICY assets_isolation ON assets
  USING (org_id = app_current_org())
  WITH CHECK (org_id = app_current_org());
GRANT SELECT, INSERT, UPDATE, DELETE ON assets TO offensor_app;

-- ---- Append-only audit log -------------------------------------------------
CREATE TABLE audit_log (
  id             text PRIMARY KEY,
  org_id         text NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  actor_id       text,                          -- user/service id (nullable for system)
  actor_label    text NOT NULL,
  action         text NOT NULL,                 -- e.g. 'asset:create'
  resource_type  text,
  resource_id    text,
  outcome        text NOT NULL DEFAULT 'success'
                   CHECK (outcome IN ('success','failure','allow','deny')),
  metadata       jsonb NOT NULL DEFAULT '{}'::jsonb,
  at             timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX audit_org_at_idx   ON audit_log (org_id, at DESC);
CREATE INDEX audit_resource_idx ON audit_log (org_id, resource_type, resource_id);

-- Immutability: block row UPDATE/DELETE for every role (owner included).
CREATE OR REPLACE FUNCTION deny_mutation() RETURNS trigger
  LANGUAGE plpgsql AS $$
    BEGIN RAISE EXCEPTION 'audit_log is append-only'; END
$$;
CREATE TRIGGER audit_log_immutable BEFORE UPDATE OR DELETE ON audit_log
  FOR EACH ROW EXECUTE FUNCTION deny_mutation();

ALTER TABLE audit_log ENABLE ROW LEVEL SECURITY;
ALTER TABLE audit_log FORCE ROW LEVEL SECURITY;
CREATE POLICY audit_isolation ON audit_log
  USING (org_id = app_current_org())
  WITH CHECK (org_id = app_current_org());
-- App role may read and append only — never update or delete.
GRANT SELECT, INSERT ON audit_log TO offensor_app;
REVOKE UPDATE, DELETE ON audit_log FROM offensor_app;

-- ---- Domain-event outbox ---------------------------------------------------
-- Events are written in the same transaction as the change that produced them
-- (transactional outbox), so downstream delivery can be at-least-once.
CREATE TABLE domain_events (
  id             text PRIMARY KEY,
  org_id         text NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  type           text NOT NULL,
  payload        jsonb NOT NULL DEFAULT '{}'::jsonb,
  occurred_at    timestamptz NOT NULL DEFAULT now(),
  delivered_at   timestamptz
);
CREATE INDEX domain_events_undelivered_idx
  ON domain_events (org_id, occurred_at) WHERE delivered_at IS NULL;

ALTER TABLE domain_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE domain_events FORCE ROW LEVEL SECURITY;
CREATE POLICY events_isolation ON domain_events
  USING (org_id = app_current_org())
  WITH CHECK (org_id = app_current_org());
GRANT SELECT, INSERT, UPDATE ON domain_events TO offensor_app;
