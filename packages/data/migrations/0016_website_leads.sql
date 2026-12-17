-- 0016_website_leads
-- Public website intake: demo requests and contact submissions.
--
-- STRATEGIC OBJECTIVE
--   Give the public marketing website a REAL, verifiable submission backend.
--   A contact/demo form must do more than show a success message — it must
--   durably persist the submission so it can be acted on. This table is that
--   durable record.
--
-- WHY THIS TABLE IS DIFFERENT (and deliberately NOT tenant-scoped)
--   Every other application table is tenant data, protected by per-tenant
--   Row-Level Security. A website lead is the opposite: it arrives from an
--   anonymous, unauthenticated visitor who has NO organisation yet. There is no
--   tenant to scope it to. Modelling a fake org_id would be dishonest and would
--   pollute tenant isolation. Instead this is a platform-owned intake table:
--     * it carries no org_id and has no RLS policy;
--     * the tenant application role (offensor_app) is explicitly REVOKED from
--       it, so no tenant-scoped code path can ever read or write it;
--     * it is written and read ONLY via the owner role through withAdmin(),
--       exactly as other legitimately cross-tenant/system data is.
--   The public /leads endpoint validates input, applies a honeypot + rate limit,
--   and inserts a single row here via withAdmin(). No secrets are stored; the
--   visitor IP is kept only as a one-way SHA-256 hash for abuse handling.
--
--   Onward delivery (email/CRM/Slack) is intentionally out of scope here and is
--   labelled "awaiting credentials" in the product — persistence is the honest,
--   testable backend that exists today.

CREATE TABLE website_leads (
  id          text PRIMARY KEY,                        -- lead_<ulid>
  name        text NOT NULL,
  work_email  text NOT NULL,
  company     text,
  role_title  text,
  -- Which part of the platform the visitor is interested in (free-form but the
  -- API constrains it to a known set); helps routing without being required.
  interest    text,
  message     text,
  -- Explicit consent to be contacted (the form requires it to submit).
  consent     boolean NOT NULL DEFAULT false,
  source      text NOT NULL DEFAULT 'website',
  status      text NOT NULL DEFAULT 'new'
                CHECK (status IN ('new','reviewed','contacted','archived')),
  -- One-way hash of the submitter IP (sha256). Never the raw address.
  remote_hash text,
  user_agent  text,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX website_leads_created_idx ON website_leads (created_at DESC);
CREATE INDEX website_leads_status_idx ON website_leads (status, created_at DESC);

-- Not tenant data: no RLS, and the tenant app role must never touch it.
-- Access is owner-only (withAdmin), which keeps this intake path explicit.
REVOKE ALL ON website_leads FROM offensor_app;
