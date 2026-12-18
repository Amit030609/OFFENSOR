-- 0019_governance
-- M8.6-C — Data governance, retention and secure erasure.
--
-- STRATEGIC OBJECTIVE
--   Make the data lifecycle ENFORCEABLE, not merely configurable: per-tenant
--   retention policies that a scheduled job actually applies, and a verified
--   tenant-erasure path for offboarding / right-to-erasure.
--
-- THE IMMUTABILITY ↔ ERASURE TENSION (resolved honestly)
--   The platform's append-only tables (audit_log, *_events, snapshots, …) are
--   protected by deny_mutation(), which blocks UPDATE/DELETE for EVERY role,
--   owner included — tamper evidence under normal operation. But a deliberate,
--   privileged tenant erasure must be able to remove that tenant's data too.
--   We reconcile this with a transaction-scoped escape hatch: deny_mutation()
--   now permits a mutation ONLY when `app.erasure_mode` is set to 'on' for the
--   current transaction. Normal application code never sets it; only the owner
--   role's erasure path does, via SET LOCAL (auto-reset at COMMIT/ROLLBACK). The
--   application role additionally lacks DELETE grants on these tables, so the GUC
--   is inert for it — erasure requires BOTH the owner role AND the flag.

-- ---- deny_mutation(): keep immutable, except during a deliberate erasure ------
CREATE OR REPLACE FUNCTION deny_mutation() RETURNS trigger
  LANGUAGE plpgsql AS $$
    BEGIN
      IF current_setting('app.erasure_mode', true) = 'on' THEN
        RETURN COALESCE(OLD, NEW); -- privileged, transaction-scoped erasure
      END IF;
      RAISE EXCEPTION '% is append-only', TG_TABLE_NAME;
    END
$$;

-- ---- Per-tenant retention policies ------------------------------------------
CREATE TABLE retention_policies (
  id             text PRIMARY KEY,                         -- rtp_<ulid>
  org_id         text NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  -- A data category from the governance inventory (e.g. 'operational_logs',
  -- 'integration_jobs', 'resolved_findings'). Only retention-eligible
  -- categories are accepted by the domain layer.
  category       text NOT NULL,
  retention_days integer NOT NULL CHECK (retention_days >= 1),
  enabled        boolean NOT NULL DEFAULT true,
  updated_by     text,
  created_at     timestamptz NOT NULL DEFAULT now(),
  updated_at     timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT retention_policies_unique UNIQUE (org_id, category)
);
CREATE INDEX retention_policies_org_idx ON retention_policies (org_id);

ALTER TABLE retention_policies ENABLE ROW LEVEL SECURITY;
ALTER TABLE retention_policies FORCE ROW LEVEL SECURITY;
CREATE POLICY retention_policies_isolation ON retention_policies
  USING (org_id = app_current_org())
  WITH CHECK (org_id = app_current_org());
GRANT SELECT, INSERT, UPDATE ON retention_policies TO offensor_app;

-- ---- Erasure ledger: a durable record that a tenant WAS erased ---------------
-- Non-tenant, owner-only. Survives the erasure (the tenant's own audit_log is
-- removed), so there is always proof that an erasure happened, by whom, and how
-- many rows it removed — without retaining the erased tenant's data.
CREATE TABLE erasure_log (
  id             text PRIMARY KEY,                         -- ers_<ulid>
  org_id         text NOT NULL,                            -- no FK: the org is gone
  org_label      text,
  requested_by   text,
  reason         text,
  tables_cleared integer NOT NULL DEFAULT 0,
  rows_deleted   integer NOT NULL DEFAULT 0,
  verified       boolean NOT NULL DEFAULT false,
  residual       jsonb NOT NULL DEFAULT '{}'::jsonb,       -- any table→count that was NOT empty after
  created_at     timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX erasure_log_org_idx ON erasure_log (org_id, created_at DESC);
-- Owner-only: the application role has no grant and cannot read or write it.
