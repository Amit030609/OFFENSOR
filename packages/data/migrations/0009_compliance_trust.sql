-- 0009_compliance_trust
-- M6 — Offensor Compliance Hub + Trust Centre.
--
-- Compliance Hub is the GRC layer ON TOP of the existing evidence→control
-- mapping (Proof `controlMapping`). It adds, per tenant: which frameworks the
-- org actively tracks (adoptions), who owns each control (assignments), and
-- immutable point-in-time compliance assessments (coverage + gaps).
--
-- Trust Centre is the governance/assurance layer: a published trust profile,
-- immutable risk-acceptance decisions (tied to findings/evidence), and immutable
-- assurance documents. Testing authorisations are surfaced from the existing
-- Engine authorization_scopes (no duplication).
--
-- Honesty: a control "covered" by evidence is an interpretation aid, NEVER an
-- assertion of certification or regulatory compliance. All tenant tables are
-- ENABLE + FORCE RLS; assessments and assurance docs are append-only.

-- ---- Compliance: framework adoptions ---------------------------------------
CREATE TABLE framework_adoptions (
  id            text PRIMARY KEY,                 -- fwa_<ulid>
  org_id        text NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  framework_id  text NOT NULL REFERENCES frameworks(id) ON DELETE CASCADE,
  status        text NOT NULL DEFAULT 'active' CHECK (status IN ('active','archived')),
  adopted_by    text,
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now(),
  UNIQUE (org_id, framework_id)
);
CREATE INDEX framework_adoptions_org_idx ON framework_adoptions (org_id, status);

ALTER TABLE framework_adoptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE framework_adoptions FORCE ROW LEVEL SECURITY;
CREATE POLICY framework_adoptions_isolation ON framework_adoptions
  USING (org_id = app_current_org())
  WITH CHECK (org_id = app_current_org());
GRANT SELECT, INSERT, UPDATE ON framework_adoptions TO offensor_app;

-- ---- Compliance: control ownership -----------------------------------------
CREATE TABLE control_assignments (
  id            text PRIMARY KEY,                 -- cta_<ulid>
  org_id        text NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  framework_id  text NOT NULL REFERENCES frameworks(id) ON DELETE CASCADE,
  control_ref   text NOT NULL,                    -- e.g. 'A.8.3'
  owner_user_id text,                             -- membership user id (nullable = unassigned)
  note          text,
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now(),
  UNIQUE (org_id, framework_id, control_ref)
);
CREATE INDEX control_assignments_org_idx ON control_assignments (org_id, framework_id);

ALTER TABLE control_assignments ENABLE ROW LEVEL SECURITY;
ALTER TABLE control_assignments FORCE ROW LEVEL SECURITY;
CREATE POLICY control_assignments_isolation ON control_assignments
  USING (org_id = app_current_org())
  WITH CHECK (org_id = app_current_org());
GRANT SELECT, INSERT, UPDATE ON control_assignments TO offensor_app;

-- ---- Compliance: immutable assessments -------------------------------------
CREATE TABLE compliance_assessments (
  id                  text PRIMARY KEY,           -- cca_<ulid>
  org_id              text NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  framework_id        text NOT NULL REFERENCES frameworks(id) ON DELETE CASCADE,
  total_controls      integer NOT NULL,
  covered_controls    integer NOT NULL,
  gap_controls        integer NOT NULL,
  attention_controls  integer NOT NULL,           -- covered but with open+proven findings
  coverage_ratio      double precision NOT NULL,  -- 0..1
  controls            jsonb NOT NULL DEFAULT '[]'::jsonb, -- per-control snapshot
  summary             jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_by          text,
  created_at          timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX compliance_assessments_org_idx ON compliance_assessments (org_id, framework_id, created_at DESC);

ALTER TABLE compliance_assessments ENABLE ROW LEVEL SECURITY;
ALTER TABLE compliance_assessments FORCE ROW LEVEL SECURITY;
CREATE POLICY compliance_assessments_isolation ON compliance_assessments
  USING (org_id = app_current_org())
  WITH CHECK (org_id = app_current_org());
GRANT SELECT, INSERT ON compliance_assessments TO offensor_app;
CREATE TRIGGER compliance_assessments_append_only
  BEFORE UPDATE OR DELETE ON compliance_assessments
  FOR EACH ROW EXECUTE FUNCTION deny_mutation();

-- ---- Trust Centre: trust profile (one per org) -----------------------------
CREATE TABLE trust_profiles (
  org_id        text PRIMARY KEY REFERENCES organizations(id) ON DELETE CASCADE,
  legal_name    text,
  statement     text,
  contact_email text,
  published     boolean NOT NULL DEFAULT false,
  updated_by    text,
  updated_at    timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE trust_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE trust_profiles FORCE ROW LEVEL SECURITY;
CREATE POLICY trust_profiles_isolation ON trust_profiles
  USING (org_id = app_current_org())
  WITH CHECK (org_id = app_current_org());
GRANT SELECT, INSERT, UPDATE ON trust_profiles TO offensor_app;

-- ---- Trust Centre: risk acceptances ----------------------------------------
-- A governance decision to accept a risk for a finding. Withdrawal is a status
-- transition (audited), not a delete; the row is never removed.
CREATE TABLE risk_acceptances (
  id            text PRIMARY KEY,                 -- rka_<ulid>
  org_id        text NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  finding_id    text NOT NULL,
  evidence_id   text,
  title         text NOT NULL,
  reason        text NOT NULL,
  status        text NOT NULL DEFAULT 'active' CHECK (status IN ('active','withdrawn','expired')),
  accepted_by   text,
  expires_at    timestamptz,
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX risk_acceptances_org_idx ON risk_acceptances (org_id, status);

ALTER TABLE risk_acceptances ENABLE ROW LEVEL SECURITY;
ALTER TABLE risk_acceptances FORCE ROW LEVEL SECURITY;
CREATE POLICY risk_acceptances_isolation ON risk_acceptances
  USING (org_id = app_current_org())
  WITH CHECK (org_id = app_current_org());
-- No DELETE: a risk decision is never erased, only transitioned.
GRANT SELECT, INSERT, UPDATE ON risk_acceptances TO offensor_app;
REVOKE DELETE ON risk_acceptances FROM offensor_app;

-- ---- Trust Centre: immutable assurance documents ---------------------------
CREATE TABLE assurance_documents (
  id            text PRIMARY KEY,                 -- asr_<ulid>
  org_id        text NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  title         text NOT NULL,
  kind          text NOT NULL DEFAULT 'assurance_summary',
  content       jsonb NOT NULL DEFAULT '{}'::jsonb, -- snapshot of posture/coverage/authorisations
  created_by    text,
  created_at    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX assurance_documents_org_idx ON assurance_documents (org_id, created_at DESC);

ALTER TABLE assurance_documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE assurance_documents FORCE ROW LEVEL SECURITY;
CREATE POLICY assurance_documents_isolation ON assurance_documents
  USING (org_id = app_current_org())
  WITH CHECK (org_id = app_current_org());
GRANT SELECT, INSERT ON assurance_documents TO offensor_app;
CREATE TRIGGER assurance_documents_append_only
  BEFORE UPDATE OR DELETE ON assurance_documents
  FOR EACH ROW EXECUTE FUNCTION deny_mutation();
