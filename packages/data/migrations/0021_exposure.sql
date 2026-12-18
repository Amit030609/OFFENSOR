-- 0021_exposure
-- M10 — Continuous Threat Exposure Management (CTEM) + External Attack Surface
-- Management (EASM).
--
-- STRATEGIC OBJECTIVE
--   Help an organisation continuously understand, prioritise, validate and
--   reduce its real external cyber exposure. This is a DEFENSIVE capability.
--
-- HONESTY & SAFETY MODEL (mandatory)
--   * No unauthorised scanning. An org may only discover/scan a target it has a
--     VERIFIED scope authorisation for (it controls the asset). Discovery
--     outside an authorised, verified scope is refused in the service layer and
--     cannot be stored (surface_assets reference the authorising scope).
--   * No fabricated exploitability. KEV / exploit / internet-exposed flags are
--     recorded only from real evidence; inferred relationships are labelled.
--   * No active exploitation. Validation records status + evidence; it never
--     performs live exploitation (that stays gated in @offensor/engine).
--   * Discovery SOURCES are NOT connected until real credentials + authorisation
--     exist. The shipped `simulated_demo` source is explicitly flagged; every
--     demonstration row carries simulated = true and must render as simulated.
--   * SEVERITY (impact), CONFIDENCE (reliability) and PRIORITY (ranking) are
--     distinct and never conflated.
--   * All tables are tenant-scoped, ENABLE + FORCE RLS. Nothing is shared.

-- ---- Scope authorisations: proof the org controls a discovery target --------
CREATE TABLE exposure_scopes (
  id              text PRIMARY KEY,                  -- sca_<ulid>
  org_id          text NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  scope_type      text NOT NULL
                    CHECK (scope_type IN ('domain','ip_range','asn','cloud_account')),
  value           text NOT NULL,                     -- e.g. 'example.com', '203.0.113.0/24'
  label           text,
  verification_method text NOT NULL DEFAULT 'manual_attestation'
                    CHECK (verification_method IN ('dns_txt','http_file','meta_tag','manual_attestation','integration')),
  verification_status text NOT NULL DEFAULT 'pending'
                    CHECK (verification_status IN ('pending','verified','failed','revoked')),
  verification_token text,                           -- the token the org must publish (dns_txt/http_file/meta_tag)
  verified_at     timestamptz,
  authorised_by   text,                              -- user id that attested authority
  note            text,
  simulated       boolean NOT NULL DEFAULT false,
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT exposure_scopes_unique UNIQUE (org_id, scope_type, value)
);
CREATE INDEX exposure_scopes_org_idx ON exposure_scopes (org_id, verification_status);

ALTER TABLE exposure_scopes ENABLE ROW LEVEL SECURITY;
ALTER TABLE exposure_scopes FORCE ROW LEVEL SECURITY;
CREATE POLICY exposure_scopes_isolation ON exposure_scopes
  USING (org_id = app_current_org())
  WITH CHECK (org_id = app_current_org());
GRANT SELECT, INSERT, UPDATE, DELETE ON exposure_scopes TO offensor_app;

-- ---- Discovery sources: per-tenant connection state -------------------------
CREATE TABLE exposure_sources (
  id              text PRIMARY KEY,                  -- dsc_<ulid>
  org_id          text NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  source_key      text NOT NULL,                     -- e.g. 'simulated_demo', 'censys', 'shodan'
  status          text NOT NULL DEFAULT 'not_connected'
                    CHECK (status IN ('not_connected','awaiting_credentials','connected','error','disabled')),
  last_run_at     timestamptz,
  last_error      text,
  config          jsonb NOT NULL DEFAULT '{}'::jsonb, -- NON-SECRET config only; credentials never stored here
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT exposure_sources_unique UNIQUE (org_id, source_key)
);
CREATE INDEX exposure_sources_org_idx ON exposure_sources (org_id, status);

ALTER TABLE exposure_sources ENABLE ROW LEVEL SECURITY;
ALTER TABLE exposure_sources FORCE ROW LEVEL SECURITY;
CREATE POLICY exposure_sources_isolation ON exposure_sources
  USING (org_id = app_current_org())
  WITH CHECK (org_id = app_current_org());
GRANT SELECT, INSERT, UPDATE, DELETE ON exposure_sources TO offensor_app;

-- ---- Surface assets: the discovered external attack surface ------------------
CREATE TABLE surface_assets (
  id              text PRIMARY KEY,                  -- sfa_<ulid>
  org_id          text NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  scope_id        text REFERENCES exposure_scopes(id) ON DELETE SET NULL,
  kind            text NOT NULL
                    CHECK (kind IN ('domain','subdomain','ip','host','service','certificate','web_endpoint','cloud_resource')),
  value           text NOT NULL,                     -- the discovered identifier (fqdn, ip, url, cert sha, …)
  label           text,
  source_key      text NOT NULL,                     -- which discovery source reported it
  -- Lifecycle of the asset itself (distinct from an exposure's lifecycle).
  state           text NOT NULL DEFAULT 'candidate'
                    CHECK (state IN ('candidate','confirmed','managed','dismissed')),
  -- Link to a managed @offensor/assets asset once attributed, if any.
  managed_asset_id text REFERENCES assets(id) ON DELETE SET NULL,
  parent_id       text REFERENCES surface_assets(id) ON DELETE SET NULL, -- relationship graph (e.g. subdomain→domain)
  attributes      jsonb NOT NULL DEFAULT '{}'::jsonb, -- ports, cert fields, tech, http status … (non-sensitive)
  first_seen_at   timestamptz NOT NULL DEFAULT now(),
  last_seen_at    timestamptz NOT NULL DEFAULT now(),
  simulated       boolean NOT NULL DEFAULT false,
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT surface_assets_unique UNIQUE (org_id, kind, value)
);
CREATE INDEX surface_assets_org_idx ON surface_assets (org_id, kind, state);
CREATE INDEX surface_assets_scope_idx ON surface_assets (org_id, scope_id);

ALTER TABLE surface_assets ENABLE ROW LEVEL SECURITY;
ALTER TABLE surface_assets FORCE ROW LEVEL SECURITY;
CREATE POLICY surface_assets_isolation ON surface_assets
  USING (org_id = app_current_org())
  WITH CHECK (org_id = app_current_org());
GRANT SELECT, INSERT, UPDATE, DELETE ON surface_assets TO offensor_app;

-- ---- Exposures: a prioritised, lifecycle-tracked finding on the surface ------
CREATE TABLE exposures (
  id              text PRIMARY KEY,                  -- exp_<ulid>
  org_id          text NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  surface_asset_id text NOT NULL REFERENCES surface_assets(id) ON DELETE CASCADE,
  title           text NOT NULL,
  category        text NOT NULL
                    CHECK (category IN ('open_port','expired_certificate','expiring_certificate',
                                        'exposed_admin_interface','known_vulnerability','misconfiguration',
                                        'weak_tls','sensitive_exposure','deprecated_service','other')),
  severity        text NOT NULL DEFAULT 'medium'
                    CHECK (severity IN ('critical','high','medium','low','info')),
  -- CTEM lifecycle state (the exposure's journey).
  lifecycle_state text NOT NULL DEFAULT 'discovered'
                    CHECK (lifecycle_state IN ('discovered','prioritised','validated','mobilised','verified','accepted','returned')),
  validation_status text NOT NULL DEFAULT 'unvalidated'
                    CHECK (validation_status IN ('unvalidated','validating','validated_true','validated_false','accepted_risk')),
  priority_score  integer NOT NULL DEFAULT 0,        -- computed, explainable (see factors)
  factors         jsonb NOT NULL DEFAULT '{}'::jsonb, -- the per-factor values that produced the score
  confidence      text NOT NULL DEFAULT 'medium'
                    CHECK (confidence IN ('high','medium','low','unverified')),
  internet_exposed boolean NOT NULL DEFAULT true,
  kev             boolean NOT NULL DEFAULT false,    -- Known-Exploited-Vulnerability indicator (evidence-backed only)
  cve             text,                              -- optional CVE id when category = known_vulnerability
  evidence        jsonb NOT NULL DEFAULT '{}'::jsonb, -- observed facts backing this exposure
  remediation_item_id text,                          -- link to command remediation (set on mobilise)
  first_seen_at   timestamptz NOT NULL DEFAULT now(),
  last_seen_at    timestamptz NOT NULL DEFAULT now(),
  resolved_at     timestamptz,
  returned_count  integer NOT NULL DEFAULT 0,        -- times it was resolved then reappeared
  simulated       boolean NOT NULL DEFAULT false,
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT exposures_unique UNIQUE (org_id, surface_asset_id, category, cve)
);
CREATE INDEX exposures_org_idx ON exposures (org_id, lifecycle_state, severity);
CREATE INDEX exposures_priority_idx ON exposures (org_id, priority_score DESC);
CREATE INDEX exposures_asset_idx ON exposures (org_id, surface_asset_id);

ALTER TABLE exposures ENABLE ROW LEVEL SECURITY;
ALTER TABLE exposures FORCE ROW LEVEL SECURITY;
CREATE POLICY exposures_isolation ON exposures
  USING (org_id = app_current_org())
  WITH CHECK (org_id = app_current_org());
GRANT SELECT, INSERT, UPDATE, DELETE ON exposures TO offensor_app;

-- ---- Exposure events: append-only lifecycle & accountability trail -----------
CREATE TABLE exposure_events (
  id              text PRIMARY KEY,                  -- exe_<ulid>
  org_id          text NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  exposure_id     text NOT NULL REFERENCES exposures(id) ON DELETE CASCADE,
  kind            text NOT NULL,                     -- 'discovered','state_change','score_change','validated','mobilised','verified','returned','note'
  from_state      text,
  to_state        text,
  detail          jsonb NOT NULL DEFAULT '{}'::jsonb,
  actor_id        text,
  actor_label     text,
  at              timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX exposure_events_idx ON exposure_events (org_id, exposure_id, at);

ALTER TABLE exposure_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE exposure_events FORCE ROW LEVEL SECURITY;
CREATE POLICY exposure_events_isolation ON exposure_events
  USING (org_id = app_current_org())
  WITH CHECK (org_id = app_current_org());
-- Append-only: the exposure lifecycle is an accountability trail.
GRANT SELECT, INSERT ON exposure_events TO offensor_app;
CREATE TRIGGER exposure_events_no_mutate
  BEFORE UPDATE OR DELETE ON exposure_events
  FOR EACH ROW EXECUTE FUNCTION deny_mutation();
