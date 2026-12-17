-- 0018_intel_ai
-- M8.4 — AI threat-intelligence layer.
--
-- STRATEGIC OBJECTIVE
--   Help an analyst make sense of the exposure and findings Offensor already
--   holds — summarise them, correlate the same indicator or asset across
--   sources, and map activity to MITRE ATT&CK — WITHOUT inventing facts,
--   sources, attribution or certainty. Every statement in a brief is typed by
--   how it was reached (a cited source fact, a correlation across ≥2 sources,
--   an inference, or an explicit hypothesis), carries a confidence level, and
--   cites the real records it rests on.
--
-- HONESTY & SAFETY MODEL (mandatory)
--   * No fabrication. The shipped analysis engine is DETERMINISTIC: it derives
--     claims only from real records in this tenant. It never asserts a source,
--     an actor attribution or a certainty the data does not support.
--   * Model-provider boundary. A large-language-model provider is OPTIONAL and
--     is `not_configured` until an operator provisions credentials out-of-band
--     (only an opaque credential handle is ever stored — never a secret). Until
--     a provider is configured, briefs are produced deterministically and
--     labelled as such. A model is only ever used to re-narrate deterministic
--     findings, never to introduce new facts.
--   * Every table is tenant-scoped, ENABLE + FORCE RLS.

-- ---- Model providers: optional LLM backends, per tenant ----------------------
CREATE TABLE intel_model_providers (
  id             text PRIMARY KEY,                     -- imp_<ulid>
  org_id         text NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  provider_key   text NOT NULL,                        -- catalogue key (e.g. 'anthropic')
  status         text NOT NULL DEFAULT 'not_configured'
                   CHECK (status IN ('not_configured','awaiting_credentials','configured','error','disabled')),
  -- Opaque handle to credential material in a secret manager. NEVER the secret.
  credential_ref text,
  note           text,
  created_by     text,
  created_at     timestamptz NOT NULL DEFAULT now(),
  updated_at     timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT intel_model_providers_unique UNIQUE (org_id, provider_key)
);
CREATE INDEX intel_model_providers_org_idx ON intel_model_providers (org_id, status);

ALTER TABLE intel_model_providers ENABLE ROW LEVEL SECURITY;
ALTER TABLE intel_model_providers FORCE ROW LEVEL SECURITY;
CREATE POLICY intel_model_providers_isolation ON intel_model_providers
  USING (org_id = app_current_org())
  WITH CHECK (org_id = app_current_org());
GRANT SELECT, INSERT, UPDATE ON intel_model_providers TO offensor_app;

-- ---- Briefs: persisted, typed, cited analysis --------------------------------
CREATE TABLE intel_briefs (
  id             text PRIMARY KEY,                     -- ibr_<ulid>
  org_id         text NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  kind           text NOT NULL DEFAULT 'exposure_brief'
                   CHECK (kind IN ('exposure_brief','correlation_brief')),
  title          text NOT NULL,
  -- How the brief was produced: the deterministic engine, or deterministic
  -- analysis re-narrated by a configured model. Never "model-invented".
  model_mode     text NOT NULL DEFAULT 'deterministic'
                   CHECK (model_mode IN ('deterministic','model_assisted')),
  -- The full brief payload: typed+cited claims, correlations, ATT&CK coverage,
  -- confidence and disclaimers. Self-contained and auditable.
  content        jsonb NOT NULL DEFAULT '{}'::jsonb,
  -- How many real source records the brief was built from (0 ⇒ nothing to say).
  source_count   integer NOT NULL DEFAULT 0,
  -- True when every source record was demonstration data.
  simulated_only boolean NOT NULL DEFAULT false,
  generated_by   text,
  created_at     timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX intel_briefs_org_idx ON intel_briefs (org_id, created_at DESC);

ALTER TABLE intel_briefs ENABLE ROW LEVEL SECURITY;
ALTER TABLE intel_briefs FORCE ROW LEVEL SECURITY;
CREATE POLICY intel_briefs_isolation ON intel_briefs
  USING (org_id = app_current_org())
  WITH CHECK (org_id = app_current_org());
-- Briefs are a point-in-time record; the app may read and append, not mutate.
GRANT SELECT, INSERT ON intel_briefs TO offensor_app;
