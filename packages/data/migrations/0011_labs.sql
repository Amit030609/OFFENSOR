-- 0011_labs
-- M7 — Offensor Labs: the tenant research & advisory library.
--
-- Labs is a curated knowledge base each organisation maintains: threat
-- intelligence, detection content, playbooks and research notes, keyed on the
-- same six assessment domains as the Engine. Advisories may reference the org's
-- own signed evidence so research stays grounded in what was actually observed.
--
-- Tenant-scoped, ENABLE + FORCE RLS. Advisories are mutable (draft → published →
-- archived); status transitions are audited.

CREATE TABLE lab_advisories (
  id            text PRIMARY KEY,                   -- lab_<ulid>
  org_id        text NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  title         text NOT NULL,
  category      text NOT NULL DEFAULT 'research'
                  CHECK (category IN ('threat_intel','detection','playbook','research')),
  severity      text NOT NULL DEFAULT 'info'
                  CHECK (severity IN ('critical','high','medium','low','info')),
  domains       jsonb NOT NULL DEFAULT '[]'::jsonb, -- Engine assessment domains
  summary       text,
  body          text,
  "references"  jsonb NOT NULL DEFAULT '[]'::jsonb, -- external citations (title/url)
  evidence_ids  jsonb NOT NULL DEFAULT '[]'::jsonb, -- grounding in the org's own evidence
  tags          jsonb NOT NULL DEFAULT '[]'::jsonb,
  status        text NOT NULL DEFAULT 'draft'
                  CHECK (status IN ('draft','published','archived')),
  published_at  timestamptz,
  created_by    text,
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX lab_advisories_org_idx ON lab_advisories (org_id, status, category, created_at DESC);

ALTER TABLE lab_advisories ENABLE ROW LEVEL SECURITY;
ALTER TABLE lab_advisories FORCE ROW LEVEL SECURITY;
CREATE POLICY lab_advisories_isolation ON lab_advisories
  USING (org_id = app_current_org())
  WITH CHECK (org_id = app_current_org());
GRANT SELECT, INSERT, UPDATE ON lab_advisories TO offensor_app;
