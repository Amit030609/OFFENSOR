/**
 * Authentication: verify an email+password and establish a session for a chosen
 * organisation. All lookups are control-plane (owner role): at login time there
 * is no tenant context yet — the org is the OUTPUT of login, not an input gate.
 *
 * Failure responses are deliberately uniform (InvalidCredentialsError) whether
 * the user is unknown, disabled, or the password is wrong, so the endpoint
 * cannot be used to enumerate accounts. A dummy verify runs for unknown users
 * so response timing does not reveal existence.
 */

import {
  InvalidCredentialsError,
  PermissionDeniedError,
  type UserId as UserIdT,
  type OrgId as OrgIdT,
} from "@offensor/platform-core";
import { withAdmin } from "@offensor/data";
import { verifyPassword } from "./password.js";
import { membershipsForUser } from "./users.js";
import { SessionService } from "./sessions.js";
import { checkLoginMfa } from "./customer-lifecycle.js";
import { MfaRequiredError } from "./platform.js";
import type { Role } from "./rbac.js";

// A precomputed scrypt hash of a random throwaway password, used to spend
// comparable time when the user does not exist (anti-enumeration timing).
const DUMMY_HASH =
  "scrypt$16384$8$1$AAAAAAAAAAAAAAAAAAAAAA==$" +
  "p4Yp0m9m0mJ7wq0b2n3m4p5q6r7s8t9u0v1w2x3y4z5A6B7C8D9E0F1G2H3I4J5K6L7M8N9O0P1Q2R3S4T5U6V7W8X9Y0Z1a2b3c==";

export interface LoginInput {
  email: string;
  password: string;
  /** Required when the user belongs to more than one org. */
  orgId?: OrgIdT;
  /** TOTP code, required when the user has MFA enabled. */
  mfaCode?: string;
}

export interface LoginSuccess {
  kind: "authenticated";
  userId: UserIdT;
  orgId: OrgIdT;
  role: Role;
  token: string;
}

export interface LoginNeedsOrg {
  kind: "org_selection_required";
  userId: UserIdT;
  options: Array<{ orgId: OrgIdT; role: Role }>;
}

export type LoginResult = LoginSuccess | LoginNeedsOrg;

interface CredRow {
  id: string;
  status: "active" | "disabled";
  password_hash: string | null;
}

export class AuthService {
  readonly #sessions: SessionService;

  constructor(sessions: SessionService) {
    this.#sessions = sessions;
  }

  async login(input: LoginInput): Promise<LoginResult> {
    const email = input.email.trim().toLowerCase();
    const row = await withAdmin((db) =>
      db.maybeOne<CredRow>(
        `SELECT u.id, u.status, c.password_hash
         FROM users u LEFT JOIN user_credentials c ON c.user_id = u.id
         WHERE u.email = $1`,
        [email],
      ),
    );

    // Always run a verification to keep timing uniform.
    const hash = row?.password_hash ?? DUMMY_HASH;
    const passwordOk = await verifyPassword(input.password, hash);

    if (!row || row.password_hash === null || row.status !== "active" || !passwordOk) {
      throw new InvalidCredentialsError();
    }

    const userId = row.id as UserIdT;

    // Second factor: enforced after the password is accepted and before any
    // session is issued. A uniform InvalidCredentialsError on a bad code avoids
    // confirming the password was correct to an attacker who lacks the device.
    const mfa = await checkLoginMfa(userId, input.mfaCode);
    if (mfa === "required") throw new MfaRequiredError();
    if (mfa === "invalid") throw new InvalidCredentialsError();

    const memberships = await membershipsForUser(userId);
    if (memberships.length === 0) {
      // Authenticated but has no tenant to act in.
      throw new PermissionDeniedError("user has no organisation membership");
    }

    let chosen: { orgId: OrgIdT; role: Role } | undefined;
    if (input.orgId) {
      chosen = memberships.find((m) => m.orgId === input.orgId);
      if (!chosen) throw new InvalidCredentialsError();
    } else if (memberships.length === 1) {
      chosen = memberships[0];
    } else {
      return { kind: "org_selection_required", userId, options: memberships };
    }

    const { token } = await this.#sessions.create(userId, chosen!.orgId);
    return {
      kind: "authenticated",
      userId,
      orgId: chosen!.orgId,
      role: chosen!.role,
      token,
    };
  }
}
