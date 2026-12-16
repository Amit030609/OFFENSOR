-- 0010_elite
-- M7 — Offensor Elite: expert-led security engagements.
--
-- Elite is the professional-services layer ON TOP of the existing platform. An
-- engagement groups authorised testing (Engine authorization_scopes) and the
-- evidence it produces (Proof) into a client-facing unit of work with a
-- lifecycle, a lead, milestones and deliverables. It does NOT fork scope or
-- evidence management — it references them.
--
-- All tenant tables are ENABLE + FORCE RLS. Engagements, milestones and
-- deliverables are mutable (status transitions are audited); no append-only
-- trigger, because professional-services artefacts iterate before delivery.

-- ---- Engagements -----------------------------------------------------------
CREATE TABLE engagements (
  id                text PRIMARY KEY,               -- eng_<ulid>
  org_id            text NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  name              text NOT NULL,
  client_reference  text,
  engagement_type   text NOT NULL DEFAULT 'advisory'
                      CHECK (engagement_type IN ('penetration_test','red_team','advisory','incident_response','tabletop')),
  status            text NOT NULL DEFAULT 'proposed'
                      CHECK (status IN ('proposed','scoping','active','delivered','closed')),
  lead_user_id      text,                           -- membership user id (nullable = unassigned)
  summary           text,
  scope_ids         jsonb NOT NULL DEFAULT '[]'::jsonb, -- linked Engine authorization_scopes
  started_at        timestamptz,
  delivered_at      timestamptz,
  created_by        text,
  created_at        timestamptz NOT NULL DEFAULT now(),
  updated_at        timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX engagements_org_idx ON engagements (org_id, status, created_at DESC);

ALTER TABLE engagements ENABLE ROW LEVEL SECURITY;
ALTER TABLE engagements FORCE ROW LEVEL SECURITY;
CREATE POLICY engagements_isolation ON engagements
  USING (org_id = app_current_org())
  WITH CHECK (org_id = app_current_org());
GRANT SELECT, INSERT, UPDATE ON engagements TO offensor_app;

-- ---- Engagement milestones -------------------------------------------------
CREATE TABLE engagement_milestones (
  id             text PRIMARY KEY,                  -- emi_<ulid>
  org_id         text NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  engagement_id  text NOT NULL REFERENCES engagements(id) ON DELETE CASCADE,
  title          text NOT NULL,
  status         text NOT NULL DEFAULT 'pending'
                   CHECK (status IN ('pending','in_progress','done')),
  position       integer NOT NULL DEFAULT 0,
  due_at         timestamptz,
  created_at     timestamptz NOT NULL DEFAULT now(),
  updated_at     timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX engagement_milestones_idx ON engagement_milestones (org_id, engagement_id, position);

ALTER TABLE engagement_milestones ENABLE ROW LEVEL SECURITY;
ALTER TABLE engagement_milestones FORCE ROW LEVEL SECURITY;
CREATE POLICY engagement_milestones_isolation ON engagement_milestones
  USING (org_id = app_current_org())
  WITH CHECK (org_id = app_current_org());
GRANT SELECT, INSERT, UPDATE ON engagement_milestones TO offensor_app;

-- ---- Engagement deliverables -----------------------------------------------
-- A client-facing artefact (report, briefing, attestation, rules-of-engagement)
-- that may reference Proof evidence. Iterates through draft -> in_review ->
-- delivered; a delivered deliverable records when it was delivered.
CREATE TABLE engagement_deliverables (
  id             text PRIMARY KEY,                  -- edl_<ulid>
  org_id         text NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  engagement_id  text NOT NULL REFERENCES engagements(id) ON DELETE CASCADE,
  title          text NOT NULL,
  kind           text NOT NULL DEFAULT 'report'
                   CHECK (kind IN ('report','briefing','attestation','roe')),
  status         text NOT NULL DEFAULT 'draft'
                   CHECK (status IN ('draft','in_review','delivered')),
  summary        text,
  evidence_ids   jsonb NOT NULL DEFAULT '[]'::jsonb, -- referenced Proof evidence
  delivered_at   timestamptz,
  created_by     text,
  created_at     timestamptz NOT NULL DEFAULT now(),
  updated_at     timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX engagement_deliverables_idx ON engagement_deliverables (org_id, engagement_id, created_at DESC);

ALTER TABLE engagement_deliverables ENABLE ROW LEVEL SECURITY;
ALTER TABLE engagement_deliverables FORCE ROW LEVEL SECURITY;
CREATE POLICY engagement_deliverables_isolation ON engagement_deliverables
  USING (org_id = app_current_org())
  WITH CHECK (org_id = app_current_org());
GRANT SELECT, INSERT, UPDATE ON engagement_deliverables TO offensor_app;
