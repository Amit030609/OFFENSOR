-- 0007_arena_benchmark
-- Control-plane feed for peer benchmarking.
--
-- arena_snapshots is tenant DATA (ENABLE + FORCE RLS), so even the owner role
-- cannot read across tenants — correct for history, but it makes a platform-wide
-- aggregate impossible. benchmark_scores is a CONTROL-PLANE table: ENABLE RLS
-- (NOT forced), so the app role sees only its own row, while the control-plane
-- (owner) role can read every row to compute an anonymised cohort statistic.
--
-- It holds ONLY the latest score per org — the minimum needed for a percentile.
-- No findings, no identity beyond the org id, which the aggregate never returns.

CREATE TABLE benchmark_scores (
  org_id      text PRIMARY KEY REFERENCES organizations(id) ON DELETE CASCADE,
  score       integer NOT NULL,
  grade       text NOT NULL,
  updated_at  timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE benchmark_scores ENABLE ROW LEVEL SECURITY;
-- Deliberately NOT forced: the owner (control plane) bypasses the policy to
-- aggregate across tenants; the app role is bound to its own org.
CREATE POLICY benchmark_scores_isolation ON benchmark_scores
  USING (org_id = app_current_org())
  WITH CHECK (org_id = app_current_org());
GRANT SELECT, INSERT, UPDATE ON benchmark_scores TO offensor_app;
