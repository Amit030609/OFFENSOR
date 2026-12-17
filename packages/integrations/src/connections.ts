/**
 * Per-tenant connection state, merged with the connector catalogue.
 *
 * Connecting a REAL connector does not make it operational: without provisioned
 * credentials it is recorded as `awaiting_credentials` and the gateway refuses
 * to run it. Only the simulated demo connector becomes `connected` and
 * operational here. Credentials themselves never live in these tables — only an
 * opaque `credential_ref` handle an operator sets out-of-band.
 */
import { type Principal, type TenantContext, ValidationError } from "@offensor/platform-core";
import { withTenant } from "@offensor/data";
import { appendAuditIn } from "@offensor/audit";
import { ConnectionId } from "./ids.js";
import {
  CATEGORY_LABELS,
  type ConnectionStatus, type ConnectionView, type ConnectorDirection,
} from "./types.js";
import {
  listCatalogue, getConnector, getDescriptor, SIMULATED_CONNECTOR_KEY,
} from "./connectors/registry.js";
import { isOperational, runHealth } from "./gateway.js";

type Ctx = TenantContext & { principal?: Principal };

interface StateRow {
  connector_key: string;
  status: ConnectionStatus;
  credential_ref: string | null;
  note: string | null;
  last_job_at: string | null;
}

const STATE_COLS = "connector_key, status, credential_ref, note, last_job_at";

function viewFor(
  key: string,
  row: StateRow | undefined,
): ConnectionView {
  const d = getDescriptor(key)!;
  const status: ConnectionStatus = row?.status ?? "not_connected";
  const credentialsProvisioned = Boolean(row?.credential_ref);
  return {
    connectorKey: d.key,
    name: d.name,
    category: d.category,
    categoryLabel: CATEGORY_LABELS[d.category],
    summary: d.summary,
    directions: d.directions as ConnectorDirection[],
    requiresCredentials: d.requiresCredentials,
    coverageNote: d.coverageNote,
    status,
    credentialsProvisioned,
    operational: isOperational(d.key, status, credentialsProvisioned),
    ...(row?.note ? { note: row.note } : {}),
    ...(row?.last_job_at ? { lastJobAt: row.last_job_at } : {}),
  };
}

/** The catalogue, each entry annotated with this tenant's connection state. */
export async function listConnections(ctx: TenantContext): Promise<ConnectionView[]> {
  return withTenant(ctx, async (db) => {
    const rows = await db.query<StateRow>(`SELECT ${STATE_COLS} FROM integration_connections`);
    const state = new Map(rows.map((r) => [r.connector_key, r]));
    return listCatalogue().map((d) => viewFor(d.key, state.get(d.key)));
  });
}

/**
 * Record a tenant's intent to use a connector. The simulated connector is
 * connected (and operational); a real connector is recorded as
 * `awaiting_credentials` — never connected — until credentials are provisioned.
 */
export async function connectConnector(ctx: Ctx, connectorKey: string): Promise<ConnectionView> {
  if (!getDescriptor(connectorKey)) {
    throw new ValidationError(`unknown connector: ${connectorKey}`, { safeMessage: "unknown connector" });
  }
  const status: ConnectionStatus = connectorKey === SIMULATED_CONNECTOR_KEY ? "connected" : "awaiting_credentials";
  const note = connectorKey === SIMULATED_CONNECTOR_KEY
    ? "Simulated demo connector connected — produces labelled demonstration findings."
    : "Connection requested. Operational only once credentials are provisioned for this organisation.";

  return withTenant(ctx, async (db) => {
    await db.one<{ id: string }>(
      `INSERT INTO integration_connections (id, org_id, connector_key, status, note, created_by)
       VALUES ($1,$2,$3,$4,$5,$6)
       ON CONFLICT (org_id, connector_key)
       DO UPDATE SET status = EXCLUDED.status, note = EXCLUDED.note, updated_at = now()
       RETURNING id`,
      [ConnectionId.generate(), ctx.orgId, connectorKey, status, note,
        ctx.principal ? String(ctx.principal.id) : null],
    );
    await appendAuditIn(db, {
      actor: ctx.principal ?? { label: "integrations" },
      action: "integrations.connection.connect",
      resourceType: "integration_connection", resourceId: connectorKey, outcome: "success",
      metadata: { status },
    });
    const row = await db.maybeOne<StateRow>(
      `SELECT ${STATE_COLS} FROM integration_connections WHERE connector_key = $1`, [connectorKey],
    );
    return viewFor(connectorKey, row ?? undefined);
  });
}

export async function disconnectConnector(ctx: Ctx, connectorKey: string): Promise<void> {
  if (!getDescriptor(connectorKey)) throw new ValidationError("unknown connector", { safeMessage: "unknown connector" });
  return withTenant(ctx, async (db) => {
    await db.query(
      `UPDATE integration_connections SET status = 'disabled', updated_at = now() WHERE connector_key = $1`,
      [connectorKey],
    );
    await appendAuditIn(db, {
      actor: ctx.principal ?? { label: "integrations" },
      action: "integrations.connection.disconnect",
      resourceType: "integration_connection", resourceId: connectorKey, outcome: "success", metadata: {},
    });
  });
}

/**
 * Record that an operator has provisioned credentials for a real connector,
 * moving it to `connected`. The handle is an opaque reference to a secret
 * manager entry — NEVER the secret itself. The simulated connector needs none.
 */
export async function provisionCredentials(ctx: Ctx, connectorKey: string, credentialRef: string): Promise<ConnectionView> {
  const d = getDescriptor(connectorKey);
  if (!d) throw new ValidationError("unknown connector", { safeMessage: "unknown connector" });
  if (connectorKey === SIMULATED_CONNECTOR_KEY) {
    throw new ValidationError("the simulated connector needs no credentials", { safeMessage: "no credentials required" });
  }
  if (!credentialRef.trim()) {
    throw new ValidationError("credentialRef is required", { safeMessage: "credentialRef is required" });
  }
  if (credentialRef.length > 256) {
    throw new ValidationError("credentialRef too long", { safeMessage: "credentialRef too long" });
  }
  return withTenant(ctx, async (db) => {
    await db.one<{ id: string }>(
      `INSERT INTO integration_connections (id, org_id, connector_key, status, credential_ref, note, created_by)
       VALUES ($1,$2,$3,'connected',$4,$5,$6)
       ON CONFLICT (org_id, connector_key)
       DO UPDATE SET status = 'connected', credential_ref = EXCLUDED.credential_ref,
                     note = EXCLUDED.note, updated_at = now()
       RETURNING id`,
      [ConnectionId.generate(), ctx.orgId, connectorKey, credentialRef.trim(),
        "Credentials provisioned; connector is operational.", ctx.principal ? String(ctx.principal.id) : null],
    );
    await appendAuditIn(db, {
      actor: ctx.principal ?? { label: "integrations" },
      action: "integrations.connection.provision",
      resourceType: "integration_connection", resourceId: connectorKey, outcome: "success",
      // The ref is recorded as present, not its value — secrets never enter audit.
      metadata: { credentialsProvisioned: true },
    });
    const row = await db.maybeOne<StateRow>(
      `SELECT ${STATE_COLS} FROM integration_connections WHERE connector_key = $1`, [connectorKey],
    );
    return viewFor(connectorKey, row ?? undefined);
  });
}

/** Live health of a connector given this tenant's connection state. */
export async function connectionHealth(ctx: TenantContext, connectorKey: string): Promise<{ status: string; note: string }> {
  const adapter = getConnector(connectorKey);
  if (!adapter) throw new ValidationError("unknown connector", { safeMessage: "unknown connector" });
  const row = await withTenant(ctx, async (db) =>
    db.maybeOne<StateRow>(`SELECT ${STATE_COLS} FROM integration_connections WHERE connector_key = $1`, [connectorKey]),
  );
  const outcome = await runHealth(adapter, {
    connectorKey,
    status: (row?.status ?? "not_connected") as ConnectionStatus,
    credentialsProvisioned: Boolean(row?.credential_ref),
  });
  return outcome.result ?? { status: "error", note: outcome.error ?? "health check failed" };
}
