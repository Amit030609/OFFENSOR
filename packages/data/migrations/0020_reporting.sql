-- 0020_reporting
-- M8.6-D — Enterprise reporting & exports.
--
-- STRATEGIC OBJECTIVE
--   A PDF export is not enterprise reporting. An enterprise report is a
--   provenanced, classified, integrity-verifiable artefact produced from real
--   read models — and the FACT of its production is itself a record. This table
--   is the durable provenance ledger: every report generated is logged with who
--   produced it, over what parameters, how many rows it covered, and a content
--   hash that lets anyone later confirm a saved export was not altered.
--
--   The ledger is append-only (deny_mutation): a provenance record that could be
--   edited would prove nothing.

CREATE TABLE report_runs (
  id             text PRIMARY KEY,                         -- rpt_<ulid>
  org_id         text NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  report_key     text NOT NULL,                            -- catalogue key, e.g. 'evidence_register'
  format         text NOT NULL CHECK (format IN ('csv', 'html')),
  classification text NOT NULL,                            -- data classification of the report
  row_count      integer NOT NULL DEFAULT 0,
  content_hash   text NOT NULL,                            -- sha256 hex of the rendered bytes
  params         jsonb  NOT NULL DEFAULT '{}'::jsonb,      -- the filters applied
  requested_by   text,
  created_at     timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX report_runs_org_idx ON report_runs (org_id, created_at DESC);
CREATE INDEX report_runs_key_idx ON report_runs (org_id, report_key);

ALTER TABLE report_runs ENABLE ROW LEVEL SECURITY;
ALTER TABLE report_runs FORCE ROW LEVEL SECURITY;
CREATE POLICY report_runs_isolation ON report_runs
  USING (org_id = app_current_org())
  WITH CHECK (org_id = app_current_org());

-- Append-only: provenance records are immutable once written.
CREATE TRIGGER report_runs_no_mutation
  BEFORE UPDATE OR DELETE ON report_runs
  FOR EACH ROW EXECUTE FUNCTION deny_mutation();

GRANT SELECT, INSERT ON report_runs TO offensor_app;
