/**
 * Domain events: an in-process typed event bus plus a transactional outbox.
 *
 * Producers call recordEventIn() inside the SAME transaction as the state
 * change, so an event is persisted if and only if the change commits (no lost
 * or phantom events). A dispatcher later drains undelivered rows and publishes
 * them to the in-process bus, which products subscribe to. This is a modest but
 * real at-least-once outbox — a message broker can replace the dispatcher later
 * without changing producers.
 */

import { ulid, type TenantContext } from "@offensor/platform-core";
import { withTenant, type TenantSession } from "@offensor/data";

export interface DomainEvent {
  id: string;
  orgId: string;
  type: string;
  payload: Record<string, unknown>;
  occurredAt: string;
}

export type EventHandler = (event: DomainEvent) => void | Promise<void>;

/** In-process pub/sub. Handler errors are isolated and never block siblings. */
export class EventBus {
  readonly #handlers = new Map<string, Set<EventHandler>>();
  #onError?: (err: unknown, event: DomainEvent) => void;

  onError(cb: (err: unknown, event: DomainEvent) => void): this {
    this.#onError = cb;
    return this;
  }

  subscribe(type: string, handler: EventHandler): () => void {
    let set = this.#handlers.get(type);
    if (!set) {
      set = new Set();
      this.#handlers.set(type, set);
    }
    set.add(handler);
    return () => set!.delete(handler);
  }

  /** Deliver to all handlers for the event type. Awaits async handlers. */
  async publish(event: DomainEvent): Promise<void> {
    const set = this.#handlers.get(event.type);
    if (!set || set.size === 0) return;
    await Promise.all(
      [...set].map(async (h) => {
        try {
          await h(event);
        } catch (err) {
          if (this.#onError) this.#onError(err, event);
        }
      }),
    );
  }
}

interface EventRow {
  id: string;
  org_id: string;
  type: string;
  payload: Record<string, unknown>;
  occurred_at: Date;
}

function toEvent(r: EventRow): DomainEvent {
  return {
    id: r.id,
    orgId: r.org_id,
    type: r.type,
    payload: r.payload,
    occurredAt: r.occurred_at.toISOString(),
  };
}

export interface NewEvent {
  type: string;
  payload?: Record<string, unknown>;
}

/** Persist an event in an existing tenant transaction (transactional outbox). */
export async function recordEventIn(db: TenantSession, event: NewEvent): Promise<DomainEvent> {
  const id = `evt_${ulid()}`;
  const row = await db.one<EventRow>(
    `INSERT INTO domain_events (id, org_id, type, payload)
     VALUES ($1, $2, $3, $4::jsonb)
     RETURNING id, org_id, type, payload, occurred_at`,
    [id, db.orgId, event.type, JSON.stringify(event.payload ?? {})],
  );
  return toEvent(row);
}

/** Persist an event in its own tenant transaction. */
export async function recordEvent(ctx: TenantContext, event: NewEvent): Promise<DomainEvent> {
  return withTenant(ctx, (db) => recordEventIn(db, event));
}

/**
 * Drain undelivered events for a tenant: publish each to the bus and mark it
 * delivered. Returns the number dispatched. Events are claimed with
 * FOR UPDATE SKIP LOCKED so concurrent dispatchers don't double-deliver.
 */
export async function drainOutbox(
  ctx: TenantContext,
  bus: EventBus,
  batch = 100,
): Promise<number> {
  return withTenant(ctx, async (db) => {
    const rows = await db.query<EventRow>(
      `SELECT id, org_id, type, payload, occurred_at
       FROM domain_events
       WHERE delivered_at IS NULL
       ORDER BY occurred_at
       LIMIT ${Math.min(Math.max(batch, 1), 1000)}
       FOR UPDATE SKIP LOCKED`,
    );
    for (const row of rows) {
      await bus.publish(toEvent(row));
      await db.query(`UPDATE domain_events SET delivered_at = now() WHERE id = $1`, [row.id]);
    }
    return rows.length;
  });
}
