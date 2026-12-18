-- 0025_customer_account_lifecycle.sql — customer self-service account lifecycle.
--
-- Three control-plane tables that complete the CUSTOMER (tenant-user) sign-up
-- and recovery story, so a customer can accept an invitation, set their own
-- password, enrol MFA and recover access — without a developer. They mirror the
-- platform control-plane tables (0023/0024): all of this happens BEFORE a tenant
-- session exists (invitation acceptance, login MFA, recovery are pre-auth or
-- cross-tenant by nature), so the records are resolved on the owner role by
-- token hash, exactly like user_credentials and sessions. Nothing here is
-- readable by the RLS-constrained application role.
--
-- SECURITY — no privilege escalation: none of these tables can grant platform
-- Super Admin. A membership only ever carries a tenant RBAC role
-- (owner/admin/operator/analyst/viewer). Platform admin status lives solely in
-- platform_admins (0023), which only the single-use founder bootstrap writes.

-- Per-user TOTP multi-factor secret. One row per user; enabled only after the
-- user confirms a code (proving the authenticator is set up). The secret is a
-- shared TOTP seed — never exposed to the app role.
CREATE TABLE user_mfa (
  user_id       text PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  secret        text NOT NULL,
  enabled       boolean NOT NULL DEFAULT false,
  confirmed_at  timestamptz,
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now()
);
CREATE TRIGGER user_mfa_touch BEFORE UPDATE ON user_mfa
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- Organisation invitations. Created by an org admin/owner (or the founder via
-- the platform console) for a prospective member; consumed by the invitee, who
-- sets their own password on acceptance. Only the token HASH is stored. org_id
-- is recorded so acceptance can attach the membership to the right tenant; the
-- row is matched by token hash on the owner role (the invitee has no session
-- yet, so this cannot be an RLS read). An admin lists/revokes only their own
-- org's invitations — that scoping is enforced in the query (WHERE org_id = ctx).
CREATE TABLE user_invitations (
  id              text PRIMARY KEY,
  org_id          text NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  email           text NOT NULL CHECK (email = lower(email)),
  display_name    text NOT NULL,
  role            text NOT NULL,
  token_hash      text NOT NULL UNIQUE,
  invited_by_label text,
  status          text NOT NULL DEFAULT 'pending'
                    CHECK (status IN ('pending', 'accepted', 'revoked', 'expired')),
  expires_at      timestamptz NOT NULL,
  accepted_at     timestamptz,
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX user_invitations_org_idx   ON user_invitations (org_id);
CREATE INDEX user_invitations_email_idx ON user_invitations (email);
CREATE TRIGGER user_invitations_touch BEFORE UPDATE ON user_invitations
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- Single-use customer password recovery tokens. Minted by an operator CLI (no
-- customer email service is configured yet) and consumed by the user to set a
-- new password; consuming clears MFA and revokes live sessions. Only the hash is
-- stored.
CREATE TABLE user_recovery (
  id            text PRIMARY KEY,
  user_id       text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash    text NOT NULL,
  created_at    timestamptz NOT NULL DEFAULT now(),
  expires_at    timestamptz NOT NULL,
  consumed_at   timestamptz
);
CREATE INDEX user_recovery_user_idx ON user_recovery (user_id);

-- Control plane: the RLS-constrained application role can touch none of these.
REVOKE ALL ON user_mfa FROM offensor_app;
REVOKE ALL ON user_invitations FROM offensor_app;
REVOKE ALL ON user_recovery FROM offensor_app;
