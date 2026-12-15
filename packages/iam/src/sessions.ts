/**
 * Server-side session store. Sessions are recorded in the database (owner role,
 * since resolving a session happens before any tenant context exists) and
 * referenced by a signed token. Storing them server-side gives real revocation
 * and an auditable session lifecycle — a stateless token alone cannot be
 * revoked before expiry.
 */

import {
  SessionId,
  type SessionId as SessionIdT,
  type UserId,
  type OrgId,
  type Clock,
  systemClock,
} from "@offensor/platform-core";
import { withAdmin } from "@offensor/data";
import { TokenService } from "./tokens.js";

export interface Session {
  id: SessionIdT;
  userId: UserId;
  orgId: OrgId;
  issuedAt: string;
  expiresAt: string;
  revokedAt: string | null;
}

interface SessionRow {
  id: string;
  user_id: string;
  org_id: string | null;
  issued_at: Date;
  expires_at: Date;
  revoked_at: Date | null;
}

export const DEFAULT_SESSION_TTL_MS = 12 * 60 * 60 * 1000; // 12 hours

export interface ResolvedSession {
  sessionId: SessionIdT;
  userId: UserId;
  orgId: OrgId;
}

export class SessionService {
  readonly #tokens: TokenService;
  readonly #clock: Clock;

  constructor(tokens: TokenService, clock: Clock = systemClock) {
    this.#tokens = tokens;
    this.#clock = clock;
  }

  /** Create a session for (user, org) and return the session plus a signed token. */
  async create(
    userId: UserId,
    orgId: OrgId,
    ttlMs: number = DEFAULT_SESSION_TTL_MS,
  ): Promise<{ session: Session; token: string }> {
    const id = SessionId.generate();
    const now = this.#clock.now();
    const expiresAt = new Date(now + ttlMs);
    const row = await withAdmin((db) =>
      db.one<SessionRow>(
        `INSERT INTO sessions (id, user_id, org_id, issued_at, expires_at)
         VALUES ($1, $2, $3, to_timestamp($4 / 1000.0), $5)
         RETURNING id, user_id, org_id, issued_at, expires_at, revoked_at`,
        [id, userId, orgId, now, expiresAt],
      ),
    );
    const token = this.#tokens.sign({ sid: id, uid: userId, oid: orgId, exp: expiresAt.getTime() });
    return { session: this.#toSession(row), token };
  }

  /**
   * Resolve a token to a live session. Verifies the signature + token expiry,
   * then confirms the session still exists, is not revoked, and has not expired
   * in the store (the authoritative check). Returns null on any failure — the
   * caller treats that as unauthenticated.
   */
  async resolve(token: string): Promise<ResolvedSession | null> {
    const v = this.#tokens.verify(token);
    if (!v.ok) return null;
    const row = await withAdmin((db) =>
      db.maybeOne<SessionRow>(
        `SELECT id, user_id, org_id, issued_at, expires_at, revoked_at
         FROM sessions WHERE id = $1`,
        [v.payload.sid],
      ),
    );
    if (!row || row.revoked_at !== null || row.org_id === null) return null;
    if (row.expires_at.getTime() <= this.#clock.now()) return null;
    // Token payload must agree with the stored record.
    if (row.user_id !== v.payload.uid || row.org_id !== v.payload.oid) return null;
    return {
      sessionId: SessionId.from(row.id),
      userId: row.user_id as UserId,
      orgId: row.org_id as OrgId,
    };
  }

  async revoke(sessionId: SessionIdT): Promise<void> {
    await withAdmin((db) =>
      db.query(
        `UPDATE sessions SET revoked_at = now() WHERE id = $1 AND revoked_at IS NULL`,
        [sessionId],
      ),
    );
  }

  /** Revoke every session for a user (e.g. on password change / lockout). */
  async revokeAllForUser(userId: UserId): Promise<void> {
    await withAdmin((db) =>
      db.query(`UPDATE sessions SET revoked_at = now() WHERE user_id = $1 AND revoked_at IS NULL`, [
        userId,
      ]),
    );
  }

  #toSession(r: SessionRow): Session {
    return {
      id: SessionId.from(r.id),
      userId: r.user_id as UserId,
      orgId: (r.org_id ?? "") as OrgId,
      issuedAt: r.issued_at.toISOString(),
      expiresAt: r.expires_at.toISOString(),
      revokedAt: r.revoked_at ? r.revoked_at.toISOString() : null,
    };
  }
}
