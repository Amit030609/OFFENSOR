/**
 * Domain error taxonomy. Every error carries a stable machine `code` and an
 * HTTP `status` so the API layer can translate without a lookup table, and a
 * `safeMessage` that is always safe to return to a client (no internals, no
 * tenant data). `details` is for server-side logs only.
 */

export type ErrorCode =
  | "validation_failed"
  | "unauthenticated"
  | "invalid_credentials"
  | "permission_denied"
  | "not_found"
  | "conflict"
  | "tenant_mismatch"
  | "rate_limited"
  | "internal";

export abstract class PlatformError extends Error {
  abstract readonly code: ErrorCode;
  abstract readonly status: number;
  /** Message safe to expose to clients. Defaults to `message`. */
  readonly safeMessage: string;
  readonly details?: Record<string, unknown>;

  constructor(message: string, options?: { safeMessage?: string; details?: Record<string, unknown> }) {
    super(message);
    this.name = new.target.name;
    this.safeMessage = options?.safeMessage ?? message;
    if (options?.details) this.details = options.details;
  }

  toJSON(): { code: ErrorCode; message: string } {
    return { code: this.code, message: this.safeMessage };
  }
}

export class ValidationError extends PlatformError {
  readonly code = "validation_failed" as const;
  readonly status = 400;
}

/** No/invalid session. Generic by design — never reveals whether a user exists. */
export class UnauthenticatedError extends PlatformError {
  readonly code = "unauthenticated" as const;
  readonly status = 401;
  constructor(message = "authentication required") {
    super(message, { safeMessage: "authentication required" });
  }
}

export class InvalidCredentialsError extends PlatformError {
  readonly code = "invalid_credentials" as const;
  readonly status = 401;
  constructor() {
    // Deliberately identical whether the user or the password is wrong.
    super("invalid credentials", { safeMessage: "invalid email or password" });
  }
}

export class PermissionDeniedError extends PlatformError {
  readonly code = "permission_denied" as const;
  readonly status = 403;
  constructor(message = "permission denied", details?: Record<string, unknown>) {
    super(message, { safeMessage: "permission denied", ...(details ? { details } : {}) });
  }
}

export class NotFoundError extends PlatformError {
  readonly code = "not_found" as const;
  readonly status = 404;
  constructor(message = "not found") {
    super(message, { safeMessage: "not found" });
  }
}

export class ConflictError extends PlatformError {
  readonly code = "conflict" as const;
  readonly status = 409;
}

/** A tenant boundary was crossed — a serious invariant breach, logged loudly. */
export class TenantMismatchError extends PlatformError {
  readonly code = "tenant_mismatch" as const;
  readonly status = 403;
  constructor(message = "tenant isolation violation", details?: Record<string, unknown>) {
    super(message, { safeMessage: "not found", ...(details ? { details } : {}) });
  }
}

export class RateLimitedError extends PlatformError {
  readonly code = "rate_limited" as const;
  readonly status = 429;
}

export class InternalError extends PlatformError {
  readonly code = "internal" as const;
  readonly status = 500;
  constructor(message = "internal error", details?: Record<string, unknown>) {
    super(message, { safeMessage: "internal error", ...(details ? { details } : {}) });
  }
}

export function isPlatformError(e: unknown): e is PlatformError {
  return e instanceof PlatformError;
}
