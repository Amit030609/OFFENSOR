-- 0013_partners
-- M7 — Offensor Partners: partner portfolio + customer-controlled delegation.
--
-- SECURITY MODEL (mandatory):
--   * A partner org sees PORTFOLIO-level info only for customers EXPLICITLY
--     linked to it, and only the categories the customer consented to.
--   * A partner does NOT inherit access to customer tenant DATA. Access to
--     findings/evidence/reports/etc. requires an explicit, granular, revocable,
--     expiring DELEGATION granted by the customer.
--   * We do NOT create a shared partner super-tenant and we do NOT bypass or
--     weaken RLS. Both relationship tables are RLS-isolated so a row is visible
--     only to the two orgs it concerns. Every actual cross-tenant data read is
--     performed by the application AS the customer tenant (app.current_org =
--     customer), so the customer's own FORCE-RLS policies still scope the read
--     to that single customer. The link+delegation check is the gate in front.
--   * No partner may see customers linked to another partner.
--
-- Both tables are mutable (status transitions) and every change is written to
-- the append-only audit_log by the service layer; delegation history is the
-- audit trail, never an in-place destructive edit of accountability.

-- ---- Partner links (explicit, consent-based partner<->customer relationship) --
CREATE TABLE partner_links (
  id                text PRIMARY KEY,                -- pl_<ulid>
  partner_org_id    text NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  customer_org_id   text NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  status            text NOT NULL DEFAULT 'pending'
                      CHECK (status IN ('pending','active','revoked','rejected')),
  -- Which PORTFOLIO categories the customer consents to share. Never implies
  -- access to tenant data (that is delegation-gated). Default is the minimal set.
  portfolio_scopes  jsonb NOT NULL DEFAULT '["identity","products","status"]'::jsonb,
  requested_by      text,                            -- partner principal who requested
  decided_by        text,                            -- customer principal who approved/rejected
  decided_at        timestamptz,
  created_at        timestamptz NOT NULL DEFAULT now(),
  updated_at        timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT partner_links_not_self CHECK (partner_org_id <> customer_org_id),
  CONSTRAINT partner_links_unique UNIQUE (partner_org_id, customer_org_id)
);
CREATE INDEX partner_links_partner_idx  ON partner_links (partner_org_id, status);
CREATE INDEX partner_links_customer_idx ON partner_links (customer_org_id, status);

-- RLS: the row is visible/writable ONLY to the two orgs it concerns. This is
-- what guarantees "Partner A cannot see Partner B's links/customers": a partner
-- whose app.current_org is not one of the two orgs sees nothing. The service
-- layer enforces WHICH side may make WHICH transition (partner requests;
-- customer approves/revokes), and audits every change.
ALTER TABLE partner_links ENABLE ROW LEVEL SECURITY;
ALTER TABLE partner_links FORCE ROW LEVEL SECURITY;
CREATE POLICY partner_links_isolation ON partner_links
  USING (partner_org_id = app_current_org() OR customer_org_id = app_current_org())
  WITH CHECK (partner_org_id = app_current_org() OR customer_org_id = app_current_org());
GRANT SELECT, INSERT, UPDATE ON partner_links TO offensor_app;

-- ---- Access delegations (granular, customer-granted, revocable, expiring) ----
CREATE TABLE access_delegations (
  id                text PRIMARY KEY,                -- dlg_<ulid>
  customer_org_id   text NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  partner_org_id    text NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  -- NULL partner_user_id = whole partner org; otherwise a single partner user.
  partner_user_id   text,
  product           text NOT NULL,                   -- e.g. 'proof','engine','compliance' or '*'
  resource_id       text,                            -- NULL = all resources of that product
  -- Granular actions. Read and write are SEPARATE: a read grant never implies write.
  actions           jsonb NOT NULL DEFAULT '["read"]'::jsonb,
  status            text NOT NULL DEFAULT 'active'
                      CHECK (status IN ('active','revoked')),
  granted_by        text NOT NULL,                   -- customer authority who granted
  granted_at        timestamptz NOT NULL DEFAULT now(),
  expires_at        timestamptz,                     -- NULL = no expiry
  revoked_by        text,
  revoked_at        timestamptz,
  created_at        timestamptz NOT NULL DEFAULT now(),
  updated_at        timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT access_delegations_not_self CHECK (partner_org_id <> customer_org_id)
);
CREATE INDEX access_delegations_customer_idx ON access_delegations (customer_org_id, status);
CREATE INDEX access_delegations_lookup_idx
  ON access_delegations (partner_org_id, customer_org_id, status, product);

-- RLS: visible/writable only to the customer (grantor) and the partner (grantee).
-- Neither can see delegations that concern other orgs. Only the customer may
-- actually create/revoke (enforced in the service layer + audited); the partner
-- reads to know what it holds.
ALTER TABLE access_delegations ENABLE ROW LEVEL SECURITY;
ALTER TABLE access_delegations FORCE ROW LEVEL SECURITY;
CREATE POLICY access_delegations_isolation ON access_delegations
  USING (customer_org_id = app_current_org() OR partner_org_id = app_current_org())
  WITH CHECK (customer_org_id = app_current_org() OR partner_org_id = app_current_org());
GRANT SELECT, INSERT, UPDATE ON access_delegations TO offensor_app;
