/**
 * Identifiers.
 *
 * - ULID: 128-bit, lexicographically sortable, time-ordered, Crockford base32.
 *   Dependency-free (node:crypto). Monotonic within the same millisecond so that
 *   ids created in a tight loop still sort in creation order.
 * - UUID v4: node's built-in, for cases that want a random, non-ordered id.
 * - Branded id types: compile-time distinction between an OrgId and a UserId so
 *   one can never be passed where the other is expected.
 */

import { randomBytes, randomUUID } from "node:crypto";

// Crockford base32 alphabet (no I, L, O, U).
const ENCODING = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
const ENCODING_LEN = ENCODING.length;
const TIME_LEN = 10;
const RANDOM_LEN = 16;

let lastTime = -1;
let lastRandom: number[] = [];

function encodeTime(now: number): string {
  let mod: number;
  let time = now;
  const out: string[] = new Array<string>(TIME_LEN);
  for (let i = TIME_LEN - 1; i >= 0; i--) {
    mod = time % ENCODING_LEN;
    out[i] = ENCODING[mod]!;
    time = (time - mod) / ENCODING_LEN;
  }
  return out.join("");
}

function randomChars(): number[] {
  const bytes = randomBytes(RANDOM_LEN);
  const out: number[] = new Array<number>(RANDOM_LEN);
  for (let i = 0; i < RANDOM_LEN; i++) {
    out[i] = bytes[i]! % ENCODING_LEN;
  }
  return out;
}

/** Increment a base32 digit array by one, with carry; used for monotonicity. */
function incrementRandom(chars: number[]): number[] {
  const out = [...chars];
  for (let i = RANDOM_LEN - 1; i >= 0; i--) {
    if (out[i]! < ENCODING_LEN - 1) {
      out[i] = out[i]! + 1;
      return out;
    }
    out[i] = 0;
  }
  // Overflow (astronomically unlikely within one ms) — fall back to fresh randomness.
  return randomChars();
}

/** Generate a ULID string (26 chars). Monotonic within a millisecond. */
export function ulid(now: number = Date.now()): string {
  if (now === lastTime) {
    lastRandom = incrementRandom(lastRandom);
  } else {
    lastTime = now;
    lastRandom = randomChars();
  }
  const rand = lastRandom.map((c) => ENCODING[c]!).join("");
  return encodeTime(now) + rand;
}

/** Extract the millisecond timestamp encoded in a ULID. */
export function ulidTime(id: string): number {
  const timePart = id.slice(0, TIME_LEN);
  let time = 0;
  for (const ch of timePart) {
    const idx = ENCODING.indexOf(ch.toUpperCase());
    if (idx === -1) throw new Error(`invalid ULID character: ${ch}`);
    time = time * ENCODING_LEN + idx;
  }
  return time;
}

const ULID_RE = /^[0-9A-HJKMNP-TV-Z]{26}$/;
export function isUlid(s: string): boolean {
  return ULID_RE.test(s);
}

export function uuid(): string {
  return randomUUID();
}

/**
 * Branded id: a string tagged at the type level so OrgId ≠ UserId ≠ plain string.
 * `__brand` never exists at runtime; it is purely a compile-time marker.
 */
export type Brand<T, B extends string> = T & { readonly __brand: B };

export type OrgId = Brand<string, "OrgId">;
export type WorkspaceId = Brand<string, "WorkspaceId">;
export type UserId = Brand<string, "UserId">;
export type MembershipId = Brand<string, "MembershipId">;
export type AssetId = Brand<string, "AssetId">;
export type SessionId = Brand<string, "SessionId">;
export type AuditId = Brand<string, "AuditId">;
export type RoleId = Brand<string, "RoleId">;

/** Build a typed id factory + guard for a given prefix and brand. */
export function idType<B extends string>(prefix: string) {
  const re = new RegExp(`^${prefix}_[0-9A-HJKMNP-TV-Z]{26}$`);
  return {
    /** Mint a new prefixed, ULID-based id of this type. */
    generate(now?: number): Brand<string, B> {
      return `${prefix}_${ulid(now)}` as Brand<string, B>;
    },
    /** Assert/convert an existing string into this id type. */
    from(value: string): Brand<string, B> {
      if (!re.test(value)) {
        throw new Error(`invalid ${prefix} id: ${value}`);
      }
      return value as Brand<string, B>;
    },
    is(value: string): value is Brand<string, B> {
      return re.test(value);
    },
    prefix,
  };
}

export const OrgId = idType<"OrgId">("org");
export const WorkspaceId = idType<"WorkspaceId">("ws");
export const UserId = idType<"UserId">("usr");
export const MembershipId = idType<"MembershipId">("mem");
export const AssetId = idType<"AssetId">("ast");
export const SessionId = idType<"SessionId">("ses");
export const AuditId = idType<"AuditId">("aud");
export const RoleId = idType<"RoleId">("rol");
