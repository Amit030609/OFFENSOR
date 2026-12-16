-- 0008_forecast
-- Offensor Forecast: explicitly PROBABILISTIC posture projections, exposure
-- outlook and readiness tiers, derived from Arena snapshot history and current
-- Proof evidence.
--
-- Honesty is enforced in code (every projection carries its basis, assumptions
-- and confidence, and is labelled a projection — never a fact). Forecasts are
-- stored as an immutable, auditable record of what was projected and on what
-- evidence. Tenant-scoped ENABLE + FORCE RLS; append-only.

CREATE TABLE forecasts (
  id            text PRIMARY KEY,                 -- fct_<ulid>
  org_id        text NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  horizon_days  integer NOT NULL,
  method        text NOT NULL,                    -- projection method id
  tier          text NOT NULL,                    -- readiness tier at generation
  confidence    text NOT NULL,                    -- low | medium | high
  basis         jsonb NOT NULL DEFAULT '{}'::jsonb, -- samples/inputs used
  projections   jsonb NOT NULL DEFAULT '[]'::jsonb, -- scenario projections
  exposure      jsonb NOT NULL DEFAULT '{}'::jsonb, -- exposure outlook
  assumptions   text[] NOT NULL DEFAULT '{}',
  generated_by  text,
  created_at    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX forecasts_org_idx ON forecasts (org_id, created_at DESC);

ALTER TABLE forecasts ENABLE ROW LEVEL SECURITY;
ALTER TABLE forecasts FORCE ROW LEVEL SECURITY;
CREATE POLICY forecasts_isolation ON forecasts
  USING (org_id = app_current_org())
  WITH CHECK (org_id = app_current_org());
GRANT SELECT, INSERT ON forecasts TO offensor_app;

-- Forecasts are an immutable record of what was projected.
CREATE TRIGGER forecasts_append_only
  BEFORE UPDATE OR DELETE ON forecasts
  FOR EACH ROW EXECUTE FUNCTION deny_mutation();
