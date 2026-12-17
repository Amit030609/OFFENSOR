-- 0015_command
-- M9.2 — Unified Command Centre: notifications & remediation tracking.
--
-- STRATEGIC OBJECTIVE
--   Give an organisation one place to see what changed and what it must act on,
--   and to track remediation to closure — across every product. This layer
--   PERSISTS only two new kinds of record:
--     * notifications generated from REAL underlying events (a new high/critical
--       finding, a new DarkWatch case, a posture decline, an expiring
--       authorisation). Nothing is fabricated; every notification carries a
--       reference to the real source record it was raised from.
--     * remediation items, each linked to a consolidated finding, with an
--       APPEND-ONLY status history so the remediation trail is accountable.
--
-- HONESTY & SAFETY MODEL (mandatory)
--   * No invented alerts. A notification exists only because a real source event
--     occurred; `source_product` + `source_ref` always point at that record.
--   * SEVERITY travels from the source; it is never inflated here.
--   * All tables are tenant-scoped, ENABLE + FORCE RLS; nothing is shared across
--     organisations. Remediation history is append-only (deny_mutation).

-- ---- Notifications: raised from real cross-product events --------------------
CREATE TABLE command_notifications (
  id             text PRIMARY KEY,                     -- cnt_<ulid>
  org_id         text NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  kind           text NOT NULL
                   CHECK (kind IN ('new_finding','new_case','posture_decline',
                                   'authorization_expiring','remediation_overdue')),
  severity       text NOT NULL DEFAULT 'info'
                   CHECK (severity IN ('critical','high','medium','low','info')),
  -- The product that owns the source event, and its opaque record reference.
  -- Together they prove the notification corresponds to a real record.
  source_product text NOT NULL
                   CHECK (source_product IN ('proof','engine','arena','forecast','compliance',
                                             'trust','sovereign','elite','labs','partners','darkwatch')),
  source_ref     text NOT NULL,
  title          text NOT NULL,
  body           text,
  -- Deep link into the owning product's screen (console hash route).
  link           text,
  read_at        timestamptz,
  created_at     timestamptz NOT NULL DEFAULT now(),
  -- One notification per (kind, source) within a tenant — re-raising is idempotent.
  CONSTRAINT command_notifications_dedup UNIQUE (org_id, kind, source_product, source_ref)
);
CREATE INDEX command_notifications_org_idx
  ON command_notifications (org_id, read_at, created_at DESC);

ALTER TABLE command_notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE command_notifications FORCE ROW LEVEL SECURITY;
CREATE POLICY command_notifications_isolation ON command_notifications
  USING (org_id = app_current_org())
  WITH CHECK (org_id = app_current_org());
-- read_at may be set (mark-as-read); no deletes from the app role.
GRANT SELECT, INSERT, UPDATE ON command_notifications TO offensor_app;

-- ---- Remediation items: tracked to closure against a consolidated finding ----
CREATE TABLE remediation_items (
  id             text PRIMARY KEY,                     -- rem_<ulid>
  org_id         text NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  -- The consolidated finding this remediates (product + that product's record id).
  source_product text NOT NULL
                   CHECK (source_product IN ('proof','darkwatch')),
  source_ref     text NOT NULL,
  title          text NOT NULL,
  severity       text NOT NULL DEFAULT 'medium'
                   CHECK (severity IN ('critical','high','medium','low','info')),
  status         text NOT NULL DEFAULT 'open'
                   CHECK (status IN ('open','in_progress','blocked','resolved','accepted')),
  owner_user_id  text,
  due_at         timestamptz,
  created_by     text,
  created_at     timestamptz NOT NULL DEFAULT now(),
  updated_at     timestamptz NOT NULL DEFAULT now(),
  -- One remediation item per source finding within a tenant.
  CONSTRAINT remediation_items_dedup UNIQUE (org_id, source_product, source_ref)
);
CREATE INDEX remediation_items_org_idx
  ON remediation_items (org_id, status, severity, due_at);

ALTER TABLE remediation_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE remediation_items FORCE ROW LEVEL SECURITY;
CREATE POLICY remediation_items_isolation ON remediation_items
  USING (org_id = app_current_org())
  WITH CHECK (org_id = app_current_org());
GRANT SELECT, INSERT, UPDATE ON remediation_items TO offensor_app;

-- ---- Remediation events: append-only status/ownership history ----------------
CREATE TABLE remediation_events (
  id             text PRIMARY KEY,                     -- rev_<ulid>
  org_id         text NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  item_id        text NOT NULL REFERENCES remediation_items(id) ON DELETE CASCADE,
  kind           text NOT NULL,                        -- 'created','status_change','note','reassigned'
  from_status    text,
  to_status      text,
  note           text,
  actor_id       text,
  actor_label    text,
  at             timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX remediation_events_idx ON remediation_events (org_id, item_id, at);

ALTER TABLE remediation_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE remediation_events FORCE ROW LEVEL SECURITY;
CREATE POLICY remediation_events_isolation ON remediation_events
  USING (org_id = app_current_org())
  WITH CHECK (org_id = app_current_org());
-- Append-only: the remediation history is an accountability trail.
GRANT SELECT, INSERT ON remediation_events TO offensor_app;
CREATE TRIGGER remediation_events_no_mutate
  BEFORE UPDATE OR DELETE ON remediation_events
  FOR EACH ROW EXECUTE FUNCTION deny_mutation();
