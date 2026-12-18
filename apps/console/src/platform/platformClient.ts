/**
 * Platform (Super Admin) API client. Entirely separate from the tenant client
 * in ../api.ts: its own session storage key and its own bearer token, so a
 * platform session can never be confused with a customer session. It talks to
 * the OPS-1/OPS-2a /platform/* routes through the same /api dev proxy.
 */

export interface PlatformSession {
  token: string;
  adminId: string;
  email: string;
  displayName: string;
  isFounder: boolean;
  mfaEnabled: boolean;
}

const PLATFORM_KEY = "offensor.platform.session";

export function loadPlatformSession(): PlatformSession | null {
  try {
    const raw = localStorage.getItem(PLATFORM_KEY);
    return raw ? (JSON.parse(raw) as PlatformSession) : null;
  } catch {
    return null;
  }
}
export function savePlatformSession(s: PlatformSession): void {
  localStorage.setItem(PLATFORM_KEY, JSON.stringify(s));
}
export function clearPlatformSession(): void {
  localStorage.removeItem(PLATFORM_KEY);
}

export class PlatformApiError extends Error {
  readonly status: number;
  readonly code: string;
  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
    this.name = "PlatformApiError";
  }
}

async function request<T>(method: string, path: string, opts: { body?: unknown; token?: string } = {}): Promise<T> {
  const headers: Record<string, string> = {};
  const token = opts.token ?? loadPlatformSession()?.token;
  if (token) headers.authorization = `Bearer ${token}`;
  if (opts.body !== undefined) headers["content-type"] = "application/json";
  const init: RequestInit = { method, headers };
  if (opts.body !== undefined) init.body = JSON.stringify(opts.body);
  const res = await fetch(`/api${path}`, init);
  const json = res.status === 204 ? null : await res.json().catch(() => null);
  if (!res.ok) {
    const err = (json as { error?: { code?: string; message?: string } } | null)?.error;
    throw new PlatformApiError(res.status, err?.code ?? "error", err?.message ?? `request failed (${res.status})`);
  }
  return json as T;
}

// ---- Types ----
export interface PlatformOverview {
  generatedAt: string;
  organizations: { total: number; active: number; suspended: number; closed: number };
  users: { total: number; active: number; disabled: number };
  memberships: number;
  platformAdmins: { total: number; active: number };
  recentAdminActions: number;
  database: { reachable: boolean };
}
export interface PlatformOrg {
  id: string;
  name: string;
  slug: string;
  status: "active" | "suspended" | "closed";
  userCount: number;
  createdAt: string;
}
export interface PlatformOrgUser {
  id: string;
  email: string;
  displayName: string;
  status: string;
  role: string;
}
export interface PlatformOrgDetail extends PlatformOrg {
  workspaces: number;
  users: PlatformOrgUser[];
}
export interface PlatformEvent {
  id: string;
  actorLabel: string;
  action: string;
  targetType: string | null;
  targetId: string | null;
  outcome: string;
  metadata: Record<string, unknown>;
  at: string;
}
export interface PlatformModule {
  key: string;
  label: string;
  status: string;
  description: string;
}
export interface AccessEvent {
  at: string;
  orgId: string | null;
  expiresAt: string;
  revoked: boolean;
}

export type LoginOutcome =
  | { kind: "authenticated"; session: PlatformSession }
  | { kind: "mfa_required" };

export const platformApi = {
  // Auth / provisioning
  activate: (body: { token: string; email: string; password: string; displayName: string }) =>
    request<{ status: string; admin: { id: string; email: string; displayName: string } }>("POST", "/platform/bootstrap", { body }),

  login: async (email: string, password: string, mfaCode?: string): Promise<LoginOutcome> => {
    const r = await request<Record<string, unknown>>("POST", "/platform/auth/login", {
      body: mfaCode ? { email, password, mfaCode } : { email, password },
    });
    if (r.status === "mfa_required") return { kind: "mfa_required" };
    const admin = r.admin as { id: string; email: string; displayName: string; isFounder: boolean; mfaEnabled: boolean };
    return {
      kind: "authenticated",
      session: {
        token: r.token as string,
        adminId: admin.id,
        email: admin.email,
        displayName: admin.displayName,
        isFounder: admin.isFounder,
        mfaEnabled: admin.mfaEnabled,
      },
    };
  },
  logout: () => request<{ ok: boolean }>("POST", "/platform/auth/logout"),
  me: () => request<{ id: string; email: string; displayName: string; isFounder: boolean; mfaEnabled: boolean; status: string }>("GET", "/platform/me"),
  recover: (token: string, newPassword: string) =>
    request<{ status: string }>("POST", "/platform/recovery/consume", { body: { token, newPassword } }),

  // Dashboard
  overview: () => request<PlatformOverview>("GET", "/platform/overview"),
  modules: () => request<{ items: PlatformModule[] }>("GET", "/platform/modules"),
  events: (limit = 100) => request<{ items: PlatformEvent[] }>("GET", `/platform/events?limit=${limit}`),

  // Organisations
  organizations: () => request<{ items: PlatformOrg[] }>("GET", "/platform/organizations"),
  organization: (id: string) => request<{ organization: PlatformOrgDetail }>("GET", `/platform/organizations/${id}`),
  createOrganization: (name: string, slug: string) =>
    request<{ organization: PlatformOrgDetail }>("POST", "/platform/organizations", { body: { name, slug } }),
  renameOrganization: (id: string, name: string) =>
    request<{ organization: PlatformOrg }>("POST", `/platform/organizations/${id}`, { body: { name } }),
  setOrgStatus: (id: string, status: "active" | "suspended" | "closed") =>
    request<{ organization: PlatformOrg }>("POST", `/platform/organizations/${id}/status`, { body: { status } }),

  // Users
  inviteUser: (orgId: string, body: { email: string; displayName: string; role: string; initialPassword: string }) =>
    request<{ user: PlatformOrgUser & { initialPasswordSet: boolean } }>("POST", `/platform/organizations/${orgId}/users`, { body }),
  setMemberRole: (orgId: string, userId: string, role: string) =>
    request<{ ok: boolean }>("POST", `/platform/organizations/${orgId}/users/${userId}/role`, { body: { role } }),
  setUserStatus: (userId: string, status: "active" | "disabled") =>
    request<{ ok: boolean }>("POST", `/platform/users/${userId}/status`, { body: { status } }),
  revokeUserSessions: (userId: string) =>
    request<{ ok: boolean; revoked: number }>("POST", `/platform/users/${userId}/revoke-sessions`),
  accessHistory: (userId: string) => request<{ items: AccessEvent[] }>("GET", `/platform/users/${userId}/access-history`),

  // MFA
  mfaBegin: () => request<{ secret: string; otpauthUri: string }>("POST", "/platform/mfa/begin"),
  mfaConfirm: (code: string) => request<{ ok: boolean; mfaEnabled: boolean }>("POST", "/platform/mfa/confirm", { body: { code } }),
  mfaDisable: (code: string) => request<{ ok: boolean; mfaEnabled: boolean }>("POST", "/platform/mfa/disable", { body: { code } }),
};
