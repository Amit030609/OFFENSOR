-- 0004_proof
-- Offensor Proof persistence: signed evidence records with version history,
-- signing-key lifecycle (public metadata separate from encrypted private keys),
-- retest history, export package manifests, and a framework/control catalogue.
--
-- Security model:
--  * evidence_records, retest_history, export_packages, signing_keys: tenant
--    scoped (RLS). Evidence data tables are ENABLE + FORCE.
--  * signing_key_secrets holds AES-256-GCM-encrypted private keys. The app role
--    is REVOKED from it entirely; only the control plane (owner role) reads it
--    to sign, and only after decrypting with a master key held outside the DB.
--  * frameworks/framework_controls are global reference data (no tenant scope).

-- ---- Signing keys ----------------------------------------------------------
CREATE TABLE signing_keys (
  id            text PRIMARY KEY,                 -- off1:<fingerprint>
  org_id        text NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  alg           text NOT NULL DEFAULT 'ed25519' CHECK (alg = 'ed25519'),
  public_key_pem text NOT NULL,
  status        text NOT NULL DEFAULT 'active'
                  CHECK (status IN ('active','retired','revoked')),
  created_at    timestamptz NOT NULL DEFAULT now(),
  retired_at    timestamptz,
  revoked_at    timestamptz
);
CREATE INDEX signing_keys_org_idx ON signing_keys (org_id, status);
-- At most one ACTIVE key per org.
CREATE UNIQUE INDEX signing_keys_one_active ON signing_keys (org_id) WHERE status = 'active';

ALTER TABLE signing_keys ENABLE ROW LEVEL SECURITY;
ALTER TABLE signing_keys FORCE ROW LEVEL SECURITY;
CREATE POLICY signing_keys_isolation ON signing_keys
  USING (org_id = app_current_org())
  WITH CHECK (org_id = app_current_org());
GRANT SELECT, INSERT, UPDATE ON signing_keys TO offensor_app;

-- Encrypted private keys — app role has NO access; control plane only.
CREATE TABLE signing_key_secrets (
  key_id             text PRIMARY KEY REFERENCES signing_keys(id) ON DELETE CASCADE,
  private_key_enc    text NOT NULL,   -- base64(iv || authTag || ciphertext)
  master_key_id      text NOT NULL,   -- which master key wrapped it
  created_at         timestamptz NOT NULL DEFAULT now()
);
REVOKE ALL ON signing_key_secrets FROM offensor_app;

-- ---- Evidence records (versioned) -----------------------------------------
CREATE TABLE evidence_records (
  id             text PRIMARY KEY,                 -- evr_<ulid>
  org_id         text NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  finding_id     text NOT NULL,                    -- stable id grouping versions
  version        integer NOT NULL DEFAULT 1,
  is_current     boolean NOT NULL DEFAULT true,
  supersedes_id  text REFERENCES evidence_records(id) ON DELETE SET NULL,
  source         text NOT NULL CHECK (source IN ('engine','arena','elite','manual')),
  asset_id       text REFERENCES assets(id) ON DELETE SET NULL,
  severity       text NOT NULL CHECK (severity IN ('critical','high','medium','low','info')),
  status         text NOT NULL CHECK (status IN ('open','fixed','accepted')),
  proven         boolean NOT NULL,
  classification text NOT NULL DEFAULT 'confidential'
                   CHECK (classification IN ('public','internal','confidential','restricted')),
  finding_text   text NOT NULL,
  record         jsonb NOT NULL,                   -- full signed offensor.evidence/v1
  merkle_root    text,
  key_id         text NOT NULL,
  signature      text NOT NULL,
  issued         text,
  created_by     text,
  created_at     timestamptz NOT NULL DEFAULT now(),
  UNIQUE (org_id, finding_id, version)
);
CREATE INDEX evidence_current_idx  ON evidence_records (org_id, is_current);
CREATE INDEX evidence_sev_idx      ON evidence_records (org_id, severity);
CREATE INDEX evidence_status_idx   ON evidence_records (org_id, status);
CREATE INDEX evidence_source_idx   ON evidence_records (org_id, source);
CREATE INDEX evidence_asset_idx    ON evidence_records (org_id, asset_id);
CREATE INDEX evidence_finding_idx  ON evidence_records (org_id, finding_id);
CREATE INDEX evidence_text_idx     ON evidence_records USING gin (to_tsvector('english', finding_text));

ALTER TABLE evidence_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE evidence_records FORCE ROW LEVEL SECURITY;
CREATE POLICY evidence_isolation ON evidence_records
  USING (org_id = app_current_org())
  WITH CHECK (org_id = app_current_org());
GRANT SELECT, INSERT, UPDATE ON evidence_records TO offensor_app;

-- ---- Retest / remediation history -----------------------------------------
CREATE TABLE retest_history (
  id            text PRIMARY KEY,
  org_id        text NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  finding_id    text NOT NULL,
  round         integer NOT NULL,
  passed        boolean NOT NULL,
  notes         text,
  created_by    text,
  at            timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX retest_finding_idx ON retest_history (org_id, finding_id, round);

ALTER TABLE retest_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE retest_history FORCE ROW LEVEL SECURITY;
CREATE POLICY retest_isolation ON retest_history
  USING (org_id = app_current_org())
  WITH CHECK (org_id = app_current_org());
-- Append-only: block row mutation for every role.
CREATE TRIGGER retest_history_immutable BEFORE UPDATE OR DELETE ON retest_history
  FOR EACH ROW EXECUTE FUNCTION deny_mutation();
GRANT SELECT, INSERT ON retest_history TO offensor_app;
REVOKE UPDATE, DELETE ON retest_history FROM offensor_app;

-- ---- Export package manifests ---------------------------------------------
CREATE TABLE export_packages (
  id            text PRIMARY KEY,
  org_id        text NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  created_by    text,
  filter        jsonb NOT NULL DEFAULT '{}'::jsonb,
  record_count  integer NOT NULL,
  bundle_sha256 text NOT NULL,
  created_at    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX export_org_idx ON export_packages (org_id, created_at DESC);

ALTER TABLE export_packages ENABLE ROW LEVEL SECURITY;
ALTER TABLE export_packages FORCE ROW LEVEL SECURITY;
CREATE POLICY export_isolation ON export_packages
  USING (org_id = app_current_org())
  WITH CHECK (org_id = app_current_org());
GRANT SELECT, INSERT ON export_packages TO offensor_app;

-- ---- Framework / control catalogue (global reference data) -----------------
CREATE TABLE frameworks (
  id          text PRIMARY KEY,       -- e.g. 'iso27001'
  name        text NOT NULL,
  authority   text NOT NULL,
  version     text NOT NULL
);
CREATE TABLE framework_controls (
  id            text PRIMARY KEY,     -- e.g. 'iso27001:A.8.3'
  framework_id  text NOT NULL REFERENCES frameworks(id) ON DELETE CASCADE,
  ref           text NOT NULL,
  title         text NOT NULL,
  UNIQUE (framework_id, ref)
);
CREATE INDEX framework_controls_fw_idx ON framework_controls (framework_id);
GRANT SELECT ON frameworks TO offensor_app;
GRANT SELECT ON framework_controls TO offensor_app;

-- Seed a representative (clearly non-exhaustive) catalogue for mapping + UI.
INSERT INTO frameworks (id, name, authority, version) VALUES
  ('iso27001', 'ISO/IEC 27001', 'ISO/IEC', '2022'),
  ('soc2',     'SOC 2',         'AICPA',   '2017 TSC'),
  ('pcidss',   'PCI DSS',       'PCI SSC', '4.0'),
  ('mastrm',   'MAS TRM',       'Monetary Authority of Singapore', '2021'),
  ('dora',     'DORA',          'EU',      '2022/2554');

INSERT INTO framework_controls (id, framework_id, ref, title) VALUES
  ('iso27001:A.8.3',  'iso27001', 'A.8.3',  'Information access restriction'),
  ('iso27001:A.8.9',  'iso27001', 'A.8.9',  'Configuration management'),
  ('iso27001:A.8.16', 'iso27001', 'A.8.16', 'Monitoring activities'),
  ('iso27001:A.5.7',  'iso27001', 'A.5.7',  'Threat intelligence'),
  ('soc2:CC6.1',      'soc2',     'CC6.1',  'Logical access controls'),
  ('soc2:CC7.1',      'soc2',     'CC7.1',  'Detection of vulnerabilities'),
  ('soc2:CC7.2',      'soc2',     'CC7.2',  'Monitoring for anomalies'),
  ('pcidss:6.2',      'pcidss',   '6.2',    'Bespoke software developed securely'),
  ('pcidss:11.3',     'pcidss',   '11.3',   'External and internal penetration testing'),
  ('pcidss:11.4',     'pcidss',   '11.4',   'Intrusion detection/prevention'),
  ('mastrm:9.1',      'mastrm',   '9.1',    'Vulnerability assessment and penetration testing'),
  ('mastrm:11.2',     'mastrm',   '11.2',   'Security monitoring'),
  ('dora:Art.24',     'dora',     'Art.24', 'Testing of ICT tools and systems'),
  ('dora:Art.25',     'dora',     'Art.25', 'Advanced testing (TLPT)');
