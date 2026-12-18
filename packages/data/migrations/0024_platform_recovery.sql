-- 0024_platform_recovery.sql — single-use platform Super Admin recovery tokens.
--
-- Account recovery for platform admins without relying on an email service
-- (none is configured yet). An operator generates a one-time recovery token
-- (CLI; only its hash is stored); the admin consumes it to set a new password
-- and clear MFA. Same control-plane isolation as 0023: no org_id, owner-only,
-- nothing granted to the runtime tenant role.
CREATE TABLE platform_recovery (
  id            text PRIMARY KEY,
  admin_id      text NOT NULL REFERENCES platform_admins(id) ON DELETE CASCADE,
  token_hash    text NOT NULL,
  created_at    timestamptz NOT NULL DEFAULT now(),
  expires_at    timestamptz NOT NULL,
  consumed_at   timestamptz
);
CREATE INDEX platform_recovery_admin_idx ON platform_recovery (admin_id);

REVOKE ALL ON platform_recovery FROM offensor_app;
