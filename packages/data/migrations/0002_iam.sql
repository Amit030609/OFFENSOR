-- 0002_iam
-- Identity & access schema: global user identities, credentials, org
-- memberships (the user↔tenant link that carries the RBAC role), and sessions.
--
-- Trust boundaries:
--  * users           - GLOBAL identity (a person may belong to many orgs).
--                      Visible to a tenant only via a membership in that org
--                      (or to the user themselves). Control-plane auth lookups
--                      (by email, before any tenant is chosen) use the owner role.
--  * user_credentials - password hashes. NEVER readable by the app role.
--  * sessions        - server-side session records. NEVER readable by the app role;
--                      the auth layer resolves them on the owner role.
--  * org_memberships - tenant-scoped (RLS): who belongs to an org and their role.

CREATE TABLE users (
  id            text PRIMARY KEY,
  email         text NOT NULL UNIQUE CHECK (email = lower(email)),
  display_name  text NOT NULL,
  status        text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'disabled')),
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now()
);
CREATE TRIGGER users_touch BEFORE UPDATE ON users
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TABLE user_credentials (
  user_id       text PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  password_hash text NOT NULL,
  updated_at    timestamptz NOT NULL DEFAULT now()
);
CREATE TRIGGER user_credentials_touch BEFORE UPDATE ON user_credentials
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TABLE org_memberships (
  id            text PRIMARY KEY,
  org_id        text NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  user_id       text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role          text NOT NULL,
  created_at    timestamptz NOT NULL DEFAULT now(),
  UNIQUE (org_id, user_id)
);
CREATE INDEX org_memberships_org_idx  ON org_memberships (org_id);
CREATE INDEX org_memberships_user_idx ON org_memberships (user_id);

CREATE TABLE sessions (
  id            text PRIMARY KEY,
  user_id       text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  org_id        text REFERENCES organizations(id) ON DELETE CASCADE,
  issued_at     timestamptz NOT NULL DEFAULT now(),
  expires_at    timestamptz NOT NULL,
  revoked_at    timestamptz
);
CREATE INDEX sessions_user_idx ON sessions (user_id);

-- org_memberships: ENABLE (not FORCE). The policy constrains the application
-- role to its own org, while the owner role (control plane) retains cross-org
-- read for authentication — at login time the user's org is the OUTPUT, so the
-- lookup cannot itself be tenant-scoped. App-role access stays fully isolated.
ALTER TABLE org_memberships ENABLE ROW LEVEL SECURITY;
CREATE POLICY mem_isolation ON org_memberships
  USING (org_id = app_current_org())
  WITH CHECK (org_id = app_current_org());

-- users: a tenant may see a user row only if that user is a member of the
-- current org, or the row is the current user themselves. ENABLE (not FORCE) so
-- the owner role retains full access for global authentication lookups.
ALTER TABLE users ENABLE ROW LEVEL SECURITY;
CREATE POLICY users_visibility ON users
  USING (
    id = nullif(current_setting('app.current_user', true), '')
    OR EXISTS (
      SELECT 1 FROM org_memberships m
      WHERE m.user_id = users.id AND m.org_id = app_current_org()
    )
  );

-- Grants. The bootstrap set default privileges granting the app role DML on all
-- new tables; for secret-bearing tables we REVOKE that so the RLS-constrained
-- app role cannot touch credentials or raw session records at all.
GRANT SELECT, INSERT, UPDATE, DELETE ON org_memberships TO offensor_app;
GRANT SELECT ON users TO offensor_app;
REVOKE ALL ON user_credentials FROM offensor_app;
REVOKE ALL ON sessions FROM offensor_app;
