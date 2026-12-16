-- 0014_darkwatch
-- M8 — Offensor DarkWatch: dark web & deep web exposure and threat intelligence.
--
-- STRATEGIC OBJECTIVE
--   Help an organisation understand whether its assets, identities, brands,
--   credentials, suppliers or business information are exposed in lawful,
--   licensed threat-intelligence sources — and respond. This is a DEFENSIVE
--   capability: it identifies exposure and drives remediation. It never crawls
--   criminal services, never uses exposed credentials, and never stores raw
--   stolen secrets.
--
-- HONESTY & SAFETY MODEL (mandatory)
--   * No fake intelligence. Every real record keeps its provider, source
--     reference, collection/first-seen/last-seen timestamps, confidence and
--     verification status. Demonstration records are explicitly flagged
--     `simulated = true` and must be rendered as simulated.
--   * Providers are NOT connected until real credentials + a commercial API
--     agreement exist. The per-tenant provider row defaults to 'not_connected'.
--   * SEVERITY (business impact) and CONFIDENCE (reliability of the intel) are
--     SEPARATE fields and never conflated.
--   * VERIFICATION is preserved: a provider claim is never auto-promoted to a
--     confirmed incident.
--   * NO cleartext credentials are ever stored (enforced in the service layer);
--     only minimal, non-sensitive indicators/references needed to investigate.
--   * All tables are tenant-scoped, ENABLE + FORCE RLS. Partner/cross-tenant
--     visibility is delegation-gated elsewhere; nothing here is shared by default.

-- ---- Monitors: the approved entities an org watches ------------------------
CREATE TABLE darkwatch_monitors (
  id            text PRIMARY KEY,                    -- dwm_<ulid>
  org_id        text NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  kind          text NOT NULL
                  CHECK (kind IN ('organisation_name','domain','brand','email_domain',
                                  'executive','employee','supplier','ip_range','keyword')),
  value         text NOT NULL,                       -- the monitored value (e.g. a domain)
  label         text,                                -- friendly label
  -- Intelligence categories this monitor subscribes to.
  categories    jsonb NOT NULL DEFAULT '[]'::jsonb,
  status        text NOT NULL DEFAULT 'active'
                  CHECK (status IN ('active','paused')),
  -- Monitoring personal identifiers (executive/employee) requires an explicit
  -- recorded authorisation; the service layer enforces this before activation.
  consent_ack   boolean NOT NULL DEFAULT false,
  created_by    text,
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT darkwatch_monitors_unique UNIQUE (org_id, kind, value)
);
CREATE INDEX darkwatch_monitors_org_idx ON darkwatch_monitors (org_id, status);

ALTER TABLE darkwatch_monitors ENABLE ROW LEVEL SECURITY;
ALTER TABLE darkwatch_monitors FORCE ROW LEVEL SECURITY;
CREATE POLICY darkwatch_monitors_isolation ON darkwatch_monitors
  USING (org_id = app_current_org())
  WITH CHECK (org_id = app_current_org());
GRANT SELECT, INSERT, UPDATE, DELETE ON darkwatch_monitors TO offensor_app;

-- ---- Providers: per-tenant connection state for an intelligence provider ----
CREATE TABLE darkwatch_providers (
  id               text PRIMARY KEY,                 -- dwp_<ulid>
  org_id           text NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  provider_key     text NOT NULL,                    -- catalogue key (e.g. 'spycloud')
  -- Defaults to NOT connected. A real provider only becomes 'connected' once
  -- credentials + a commercial agreement exist (handled out-of-band); the
  -- simulated demo provider may be connected to produce clearly-labelled data.
  status           text NOT NULL DEFAULT 'not_connected'
                     CHECK (status IN ('not_connected','awaiting_credentials','connected','error','disabled')),
  last_collection_at timestamptz,
  note             text,
  created_at       timestamptz NOT NULL DEFAULT now(),
  updated_at       timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT darkwatch_providers_unique UNIQUE (org_id, provider_key)
);
CREATE INDEX darkwatch_providers_org_idx ON darkwatch_providers (org_id, status);

ALTER TABLE darkwatch_providers ENABLE ROW LEVEL SECURITY;
ALTER TABLE darkwatch_providers FORCE ROW LEVEL SECURITY;
CREATE POLICY darkwatch_providers_isolation ON darkwatch_providers
  USING (org_id = app_current_org())
  WITH CHECK (org_id = app_current_org());
GRANT SELECT, INSERT, UPDATE ON darkwatch_providers TO offensor_app;

-- ---- Intelligence records: the canonical exposure/intel model ---------------
CREATE TABLE darkwatch_intel (
  id               text PRIMARY KEY,                 -- dwi_<ulid>
  org_id           text NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  monitor_id       text REFERENCES darkwatch_monitors(id) ON DELETE SET NULL,
  category         text NOT NULL
                     CHECK (category IN ('dark_web_exposure','deep_web_intel','credential_exposure',
                                         'ransomware_leak','brand_protection','threat_actor','supply_chain','ioc')),
  -- What KIND of record this is — the directive's canonical distinction.
  record_type      text NOT NULL DEFAULT 'provider_claim'
                     CHECK (record_type IN ('exposure_alert','provider_claim','ioc',
                                            'corroborated_incident','analyst_conclusion','ai_inference')),
  title            text NOT NULL,
  summary          text,
  provider_key     text NOT NULL,                    -- source provider ('simulated_demo' for demo)
  source_ref       text,                             -- provider's opaque reference
  severity         text NOT NULL DEFAULT 'info'
                     CHECK (severity IN ('critical','high','medium','low','info')),
  -- Reliability of the intelligence — DISTINCT from severity.
  confidence       text NOT NULL DEFAULT 'unverified'
                     CHECK (confidence IN ('high','medium','low','unverified')),
  verification     text NOT NULL DEFAULT 'provider_reported'
                     CHECK (verification IN ('unverified','provider_reported','corroborated','confirmed')),
  asset_ref        text,                             -- affected asset/entity (non-sensitive)
  data_classification text NOT NULL DEFAULT 'restricted'
                     CHECK (data_classification IN ('public','restricted','sensitive')),
  -- Non-sensitive indicators only (IOCs, breach names, exposed-email references).
  -- Raw credentials/passwords are NEVER stored (enforced in the service layer).
  indicators       jsonb NOT NULL DEFAULT '[]'::jsonb,
  metadata         jsonb NOT NULL DEFAULT '{}'::jsonb,
  -- Explicitly marks demonstration data so it is never presented as real.
  simulated        boolean NOT NULL DEFAULT false,
  first_seen_at    timestamptz,
  last_seen_at     timestamptz,
  detected_at      timestamptz NOT NULL DEFAULT now(),
  created_at       timestamptz NOT NULL DEFAULT now(),
  -- Dedup key: one record per (provider, source_ref) within a tenant.
  CONSTRAINT darkwatch_intel_dedup UNIQUE (org_id, provider_key, source_ref)
);
CREATE INDEX darkwatch_intel_org_idx ON darkwatch_intel (org_id, category, severity, detected_at DESC);
CREATE INDEX darkwatch_intel_monitor_idx ON darkwatch_intel (monitor_id);

ALTER TABLE darkwatch_intel ENABLE ROW LEVEL SECURITY;
ALTER TABLE darkwatch_intel FORCE ROW LEVEL SECURITY;
CREATE POLICY darkwatch_intel_isolation ON darkwatch_intel
  USING (org_id = app_current_org())
  WITH CHECK (org_id = app_current_org());
GRANT SELECT, INSERT, UPDATE ON darkwatch_intel TO offensor_app;

-- ---- Cases: investigation & guided response over intelligence ---------------
CREATE TABLE darkwatch_cases (
  id            text PRIMARY KEY,                    -- dwc_<ulid>
  org_id        text NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  title         text NOT NULL,
  status        text NOT NULL DEFAULT 'open'
                  CHECK (status IN ('open','investigating','contained','resolved','false_positive')),
  severity      text NOT NULL DEFAULT 'medium'
                  CHECK (severity IN ('critical','high','medium','low','info')),
  owner_user_id text,
  summary       text,
  intel_ids     jsonb NOT NULL DEFAULT '[]'::jsonb,
  created_by    text,
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX darkwatch_cases_org_idx ON darkwatch_cases (org_id, status, severity, created_at DESC);

ALTER TABLE darkwatch_cases ENABLE ROW LEVEL SECURITY;
ALTER TABLE darkwatch_cases FORCE ROW LEVEL SECURITY;
CREATE POLICY darkwatch_cases_isolation ON darkwatch_cases
  USING (org_id = app_current_org())
  WITH CHECK (org_id = app_current_org());
GRANT SELECT, INSERT, UPDATE ON darkwatch_cases TO offensor_app;

-- ---- Case events: append-only response/workflow log -------------------------
CREATE TABLE darkwatch_case_events (
  id            text PRIMARY KEY,                    -- dwe_<ulid>
  org_id        text NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  case_id       text NOT NULL REFERENCES darkwatch_cases(id) ON DELETE CASCADE,
  kind          text NOT NULL,                       -- e.g. 'note','status_change','response_action'
  action        text,                                -- e.g. 'credential_reset_requested','mfa_enforced'
  detail        jsonb NOT NULL DEFAULT '{}'::jsonb,
  actor_id      text,
  actor_label   text,
  at            timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX darkwatch_case_events_idx ON darkwatch_case_events (org_id, case_id, at);

ALTER TABLE darkwatch_case_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE darkwatch_case_events FORCE ROW LEVEL SECURITY;
CREATE POLICY darkwatch_case_events_isolation ON darkwatch_case_events
  USING (org_id = app_current_org())
  WITH CHECK (org_id = app_current_org());
-- Append-only: the response/workflow history is an accountability trail.
GRANT SELECT, INSERT ON darkwatch_case_events TO offensor_app;
CREATE TRIGGER darkwatch_case_events_no_mutate
  BEFORE UPDATE OR DELETE ON darkwatch_case_events
  FOR EACH ROW EXECUTE FUNCTION deny_mutation();
