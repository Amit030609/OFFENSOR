-- 0023_platform_admin.sql — Platform Super Admin control plane (OPS-1).
--
-- DESIGN / SECURITY INVARIANTS
--   * Platform administration is SEPARATE from tenant administration. A platform
--     admin operates ABOVE organizations; it is NOT an org membership and never
--     grants access to a tenant's customer data by default.
--   * These tables carry NO `org_id`. They are the control plane, not tenant
--     data, so they are deliberately outside the Row-Level-Security tenant model.
--   * Isolation is enforced at the GRANT boundary instead: the runtime tenant
--     role `offensor_app` is granted NOTHING on these tables, so a tenant session
--     literally cannot read or write the control plane (it gets "permission
--     denied"). All platform access runs through the owner role via withAdmin(),
--     which is tightly authorised at the API layer (a valid platform session is
--     required) and fully audited.
--   * No founder credential, token or secret is stored in this migration, in
--     source, in demo data or in docs. The founder account is created only by
--     the single-use bootstrap flow, with a secret the founder supplies.

-- ---------------------------------------------------------------------------
-- platform_admins — who holds platform (super-admin) privilege.
-- A platform admin is a `users` row (so password hashing / credentials are
-- reused) plus this marker. It is NOT an org membership.
-- ---------------------------------------------------------------------------
CREATE TABLE platform_admins (
  id            text PRIMARY KEY,
  user_id       text NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
  status        text NOT NULL DEFAULT 'active'
                  CHECK (status IN ('active', 'suspended')),
  is_founder    boolean NOT NULL DEFAULT false,
  -- MFA columns are reserved here so OPS-3 needs no migration; NOT enforced yet.
  mfa_enabled   boolean NOT NULL DEFAULT false,
  mfa_secret    text,
  granted_by    text REFERENCES platform_admins(id) ON DELETE SET NULL,
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX platform_admins_status_idx ON platform_admins (status);
CREATE TRIGGER platform_admins_touch BEFORE UPDATE ON platform_admins
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- ---------------------------------------------------------------------------
-- platform_sessions — authenticated platform-admin sessions. Separate from the
-- tenant `sessions` table so platform and tenant auth never share a token space.
-- Stores only a hash of the token, never the token itself.
-- ---------------------------------------------------------------------------
CREATE TABLE platform_sessions (
  id            text PRIMARY KEY,
  admin_id      text NOT NULL REFERENCES platform_admins(id) ON DELETE CASCADE,
  token_hash    text NOT NULL UNIQUE,
  issued_at     timestamptz NOT NULL DEFAULT now(),
  expires_at    timestamptz NOT NULL,
  revoked_at    timestamptz
);
CREATE INDEX platform_sessions_admin_idx ON platform_sessions (admin_id);
CREATE INDEX platform_sessions_expiry_idx ON platform_sessions (expires_at);

-- ---------------------------------------------------------------------------
-- platform_admin_events — append-only audit of platform-admin actions. No
-- org_id (platform actions are cross-tenant). Immutable, like audit_log.
-- ---------------------------------------------------------------------------
CREATE TABLE platform_admin_events (
  id             text PRIMARY KEY,
  actor_admin_id text REFERENCES platform_admins(id) ON DELETE SET NULL,
  actor_label    text NOT NULL,
  action         text NOT NULL,                 -- e.g. 'platform:org.suspend'
  target_type    text,
  target_id      text,
  outcome        text NOT NULL DEFAULT 'success'
                   CHECK (outcome IN ('success','failure','allow','deny')),
  metadata       jsonb NOT NULL DEFAULT '{}'::jsonb,
  at             timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX platform_events_at_idx ON platform_admin_events (at DESC);
CREATE INDEX platform_events_actor_idx ON platform_admin_events (actor_admin_id, at DESC);

CREATE TRIGGER platform_admin_events_immutable
  BEFORE UPDATE OR DELETE ON platform_admin_events
  FOR EACH ROW EXECUTE FUNCTION deny_mutation();

-- ---------------------------------------------------------------------------
-- platform_bootstrap — single-row state for the one-time founder bootstrap.
-- Holds only a HASH of the bootstrap secret. Once consumed, it cannot be reused
-- (the bootstrap endpoint also refuses whenever any active platform admin
-- exists), preventing privilege-elevation after initial provisioning.
-- ---------------------------------------------------------------------------
CREATE TABLE platform_bootstrap (
  id            text PRIMARY KEY DEFAULT 'singleton' CHECK (id = 'singleton'),
  token_hash    text NOT NULL,
  created_at    timestamptz NOT NULL DEFAULT now(),
  consumed_at   timestamptz,
  consumed_by   text REFERENCES platform_admins(id) ON DELETE SET NULL
);

-- ---------------------------------------------------------------------------
-- Grants. The control plane is reachable only through the owner role. The
-- runtime tenant role gets NOTHING, so tenant sessions cannot touch it.
-- (The owner role owns these tables and therefore has full DML; the
-- append-only trigger still blocks UPDATE/DELETE on platform_admin_events.)
-- ---------------------------------------------------------------------------
REVOKE ALL ON platform_admins        FROM offensor_app;
REVOKE ALL ON platform_sessions      FROM offensor_app;
REVOKE ALL ON platform_admin_events  FROM offensor_app;
REVOKE ALL ON platform_bootstrap     FROM offensor_app;
