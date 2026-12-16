-- 0006_arena
-- Offensor Arena: continuous validation & benchmarking over signed evidence.
-- Campaigns group assessment runs into a named validation programme; snapshots
-- capture point-in-time posture; benchmarks compare a tenant's posture against
-- anonymised, aggregate peer statistics (computed in the control plane; no
-- per-tenant data is ever exposed to another tenant).
--
-- All tenant tables are ENABLE + FORCE RLS. Snapshots are append-only (an
-- immutable posture history), enforced by the shared deny_mutation() trigger.

-- ---- Campaigns -------------------------------------------------------------
CREATE TABLE arena_campaigns (
  id            text PRIMARY KEY,                 -- cmp_<ulid>
  org_id        text NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  name          text NOT NULL,
  description   text,
  status        text NOT NULL DEFAULT 'active'
                  CHECK (status IN ('active','closed')),
  objective     jsonb NOT NULL DEFAULT '{}'::jsonb, -- {domains?: text[]}
  created_by    text,
  started_at    timestamptz NOT NULL DEFAULT now(),
  closed_at     timestamptz,
  created_at    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX campaigns_org_idx ON arena_campaigns (org_id, status);

ALTER TABLE arena_campaigns ENABLE ROW LEVEL SECURITY;
ALTER TABLE arena_campaigns FORCE ROW LEVEL SECURITY;
CREATE POLICY campaigns_isolation ON arena_campaigns
  USING (org_id = app_current_org())
  WITH CHECK (org_id = app_current_org());
GRANT SELECT, INSERT, UPDATE ON arena_campaigns TO offensor_app;

-- ---- Campaign ↔ run membership --------------------------------------------
CREATE TABLE campaign_runs (
  id            text PRIMARY KEY,                 -- cpr_<ulid>
  org_id        text NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  campaign_id   text NOT NULL REFERENCES arena_campaigns(id) ON DELETE CASCADE,
  run_id        text NOT NULL REFERENCES assessment_runs(id) ON DELETE CASCADE,
  added_at      timestamptz NOT NULL DEFAULT now(),
  UNIQUE (campaign_id, run_id)
);
CREATE INDEX campaign_runs_idx ON campaign_runs (org_id, campaign_id);

ALTER TABLE campaign_runs ENABLE ROW LEVEL SECURITY;
ALTER TABLE campaign_runs FORCE ROW LEVEL SECURITY;
CREATE POLICY campaign_runs_isolation ON campaign_runs
  USING (org_id = app_current_org())
  WITH CHECK (org_id = app_current_org());
GRANT SELECT, INSERT, DELETE ON campaign_runs TO offensor_app;

-- ---- Posture snapshots (append-only history) ------------------------------
CREATE TABLE arena_snapshots (
  id            text PRIMARY KEY,                 -- snp_<ulid>
  org_id        text NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  campaign_id   text REFERENCES arena_campaigns(id) ON DELETE SET NULL,
  score         integer NOT NULL,                 -- Offensor Score 0..1000
  grade         text NOT NULL,                    -- A..F band
  findings      integer NOT NULL DEFAULT 0,
  open_proven   integer NOT NULL DEFAULT 0,
  verified_fixed integer NOT NULL DEFAULT 0,
  evidence_coverage numeric NOT NULL DEFAULT 0,
  by_severity   jsonb NOT NULL DEFAULT '{}'::jsonb,
  captured_by   text,
  captured_at   timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX snapshots_org_idx ON arena_snapshots (org_id, captured_at DESC);
CREATE INDEX snapshots_campaign_idx ON arena_snapshots (org_id, campaign_id);

ALTER TABLE arena_snapshots ENABLE ROW LEVEL SECURITY;
ALTER TABLE arena_snapshots FORCE ROW LEVEL SECURITY;
CREATE POLICY snapshots_isolation ON arena_snapshots
  USING (org_id = app_current_org())
  WITH CHECK (org_id = app_current_org());
GRANT SELECT, INSERT ON arena_snapshots TO offensor_app;

-- Posture history is immutable: no updates or deletes, even by the app role.
CREATE TRIGGER arena_snapshots_append_only
  BEFORE UPDATE OR DELETE ON arena_snapshots
  FOR EACH ROW EXECUTE FUNCTION deny_mutation();
