-- 0012_sovereign
-- M7 — Offensor Sovereign: data-residency & sovereign-deployment governance.
--
-- Sovereign governs the sovereignty posture of a tenant: its declared data
-- residency region, deployment model, encryption posture, the data-processing
-- records that must stay in-region, and the third-party subprocessors in the
-- data path. It also renders a deployment CONFIGURATION artifact (architecture-
-- as-config) from these declarations.
--
-- IMPORTANT (honesty): this product governs and DECLARES sovereignty. It does
-- not, in this environment, technically ENFORCE region pinning or run the
-- deployment — enforcement is architectural. The posture surface and the
-- rendered config are explicit about declared/attested vs technically enforced.
--
-- All tenant tables are ENABLE + FORCE RLS and mutable (changes are audited);
-- no append-only trigger, because governance declarations iterate.

-- ---- Residency profile (one per org) ---------------------------------------
CREATE TABLE residency_profiles (
  org_id            text PRIMARY KEY REFERENCES organizations(id) ON DELETE CASCADE,
  residency_region  text,                           -- e.g. 'eu-west', 'us', 'in', 'uk' (declared)
  deployment_model  text NOT NULL DEFAULT 'shared_cloud'
                      CHECK (deployment_model IN ('shared_cloud','dedicated_cloud','self_hosted','air_gapped')),
  encryption_posture text NOT NULL DEFAULT 'provider_managed'
                      CHECK (encryption_posture IN ('provider_managed','customer_managed_key','hold_your_own_key')),
  data_classification text NOT NULL DEFAULT 'confidential'
                      CHECK (data_classification IN ('public','internal','confidential','restricted')),
  attested          boolean NOT NULL DEFAULT false, -- customer has attested the declaration
  notes             text,
  updated_by        text,
  updated_at        timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE residency_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE residency_profiles FORCE ROW LEVEL SECURITY;
CREATE POLICY residency_profiles_isolation ON residency_profiles
  USING (org_id = app_current_org())
  WITH CHECK (org_id = app_current_org());
GRANT SELECT, INSERT, UPDATE ON residency_profiles TO offensor_app;

-- ---- Data-processing records -----------------------------------------------
CREATE TABLE data_processing_records (
  id                text PRIMARY KEY,               -- dpr_<ulid>
  org_id            text NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  data_category     text NOT NULL,                  -- e.g. 'evidence', 'findings', 'identities'
  purpose           text,
  residency_region  text,                           -- where this category is processed (declared)
  legal_basis       text,                           -- e.g. 'contract', 'legitimate_interest', 'consent'
  retention_days    integer,
  contains_pii      boolean NOT NULL DEFAULT false,
  created_by        text,
  created_at        timestamptz NOT NULL DEFAULT now(),
  updated_at        timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX data_processing_records_org_idx ON data_processing_records (org_id, created_at DESC);

ALTER TABLE data_processing_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE data_processing_records FORCE ROW LEVEL SECURITY;
CREATE POLICY data_processing_records_isolation ON data_processing_records
  USING (org_id = app_current_org())
  WITH CHECK (org_id = app_current_org());
GRANT SELECT, INSERT, UPDATE ON data_processing_records TO offensor_app;

-- ---- Subprocessor registry -------------------------------------------------
CREATE TABLE subprocessors (
  id                text PRIMARY KEY,               -- sbp_<ulid>
  org_id            text NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  name              text NOT NULL,
  purpose           text,
  region            text,                           -- processing region (declared)
  status            text NOT NULL DEFAULT 'active'
                      CHECK (status IN ('active','pending','removed')),
  created_by        text,
  created_at        timestamptz NOT NULL DEFAULT now(),
  updated_at        timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX subprocessors_org_idx ON subprocessors (org_id, status, created_at DESC);

ALTER TABLE subprocessors ENABLE ROW LEVEL SECURITY;
ALTER TABLE subprocessors FORCE ROW LEVEL SECURITY;
CREATE POLICY subprocessors_isolation ON subprocessors
  USING (org_id = app_current_org())
  WITH CHECK (org_id = app_current_org());
GRANT SELECT, INSERT, UPDATE ON subprocessors TO offensor_app;
