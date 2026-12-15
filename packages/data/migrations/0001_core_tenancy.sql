-- 0001_core_tenancy
-- Core multi-tenant model: organisations (the hard tenant boundary),
-- workspaces (sub-division within an org), and the Row-Level Security that
-- enforces isolation at the database level.
--
-- Isolation model
-- ---------------
-- Every tenant-scoped table carries org_id and has RLS enabled AND forced, so
-- the policies apply even to the table owner. The application connects as a
-- NON-superuser, NON-BYPASSRLS role (offensor_app). The current tenant is set
-- per-transaction via the custom GUC `app.current_org` (see withTenant()).
-- current_setting('app.current_org', true) returns NULL when unset, so with no
-- tenant context the policies match no rows — access is denied by default.

-- Organisations are the top-level tenant. org row itself is guarded so a tenant
-- can only ever see its own organisation record.
CREATE TABLE organizations (
  id            text PRIMARY KEY,
  name          text NOT NULL,
  slug          text NOT NULL UNIQUE,
  status        text NOT NULL DEFAULT 'active'
                  CHECK (status IN ('active', 'suspended', 'closed')),
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE workspaces (
  id            text PRIMARY KEY,
  org_id        text NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  name          text NOT NULL,
  slug          text NOT NULL,
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now(),
  UNIQUE (org_id, slug)
);
CREATE INDEX workspaces_org_idx ON workspaces (org_id);

-- Helper: the current tenant from the session GUC, NULL when unset.
CREATE OR REPLACE FUNCTION app_current_org() RETURNS text
  LANGUAGE sql STABLE AS $$
    SELECT nullif(current_setting('app.current_org', true), '')
$$;

-- RLS. organizations is ENABLE-only: the policy constrains the application role
-- to its own org, while the owner role (control plane) can provision new
-- tenants (a tenant cannot create the org it is scoped to — chicken-and-egg).
-- Tenant DATA tables are ENABLE + FORCE so the policy binds even the owner role.
ALTER TABLE organizations ENABLE ROW LEVEL SECURITY;
ALTER TABLE workspaces    ENABLE ROW LEVEL SECURITY;
ALTER TABLE workspaces    FORCE ROW LEVEL SECURITY;

-- organizations: a tenant sees/acts on only its own org row (id = current org).
CREATE POLICY org_isolation ON organizations
  USING (id = app_current_org())
  WITH CHECK (id = app_current_org());

-- workspaces: scoped by org_id = current org.
CREATE POLICY ws_isolation ON workspaces
  USING (org_id = app_current_org())
  WITH CHECK (org_id = app_current_org());

-- Keep updated_at honest.
CREATE OR REPLACE FUNCTION set_updated_at() RETURNS trigger
  LANGUAGE plpgsql AS $$
    BEGIN NEW.updated_at = now(); RETURN NEW; END
$$;
CREATE TRIGGER organizations_touch BEFORE UPDATE ON organizations
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER workspaces_touch BEFORE UPDATE ON workspaces
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- Grant DML to the application role (RLS still constrains the rows).
GRANT SELECT, INSERT, UPDATE, DELETE ON organizations TO offensor_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON workspaces TO offensor_app;
