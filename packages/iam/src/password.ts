/**
 * Password hashing with scrypt (Node built-in; memory-hard, no third-party
 * dependency). Stored format is self-describing so parameters can evolve:
 *
 *   scrypt$<N>$<r>$<p>$<saltB64>$<hashB64>
 *
 * Verification is constant-time (timingSafeEqual). Hashes of the same password
 * differ because each uses a fresh random salt.
 */

import { randomBytes, scrypt as scryptCb, timingSafeEqual, type ScryptOptions } from "node:crypto";

/** Promise wrapper that supports the options overload (promisify drops it). */
function scrypt(
  password: string,
  salt: Buffer,
  keylen: number,
  options: ScryptOptions,
): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scryptCb(password, salt, keylen, options, (err, derived) => {
      if (err) reject(err);
      else resolve(derived);
    });
  });
}

export interface ScryptParams {
  N: number;
  r: number;
  p: number;
  keylen: number;
}

// Sensible interactive-login defaults (~16 MiB, tens of ms).
export const DEFAULT_PARAMS: ScryptParams = { N: 16384, r: 8, p: 1, keylen: 64 };

const MIN_PASSWORD_LEN = 10;

export class WeakPasswordError extends Error {
  constructor(message = `password must be at least ${MIN_PASSWORD_LEN} characters`) {
    super(message);
    this.name = "WeakPasswordError";
  }
}

async function derive(password: string, salt: Buffer, p: ScryptParams): Promise<Buffer> {
  // maxmem must comfortably exceed 128 * N * r bytes.
  const maxmem = 256 * p.N * p.r;
  return scrypt(password, salt, p.keylen, { N: p.N, r: p.r, p: p.p, maxmem });
}

export async function hashPassword(
  password: string,
  params: ScryptParams = DEFAULT_PARAMS,
): Promise<string> {
  if (password.length < MIN_PASSWORD_LEN) throw new WeakPasswordError();
  const salt = randomBytes(16);
  const hash = await derive(password, salt, params);
  return `scrypt$${params.N}$${params.r}$${params.p}$${salt.toString("base64")}$${hash.toString(
    "base64",
  )}`;
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const parts = stored.split("$");
  if (parts.length !== 6 || parts[0] !== "scrypt") return false;
  const N = Number(parts[1]);
  const r = Number(parts[2]);
  const p = Number(parts[3]);
  const salt = Buffer.from(parts[4]!, "base64");
  const expected = Buffer.from(parts[5]!, "base64");
  if (!Number.isInteger(N) || !Number.isInteger(r) || !Number.isInteger(p)) return false;

  let actual: Buffer;
  try {
    actual = await derive(password, salt, { N, r, p, keylen: expected.length });
  } catch {
    return false;
  }
  if (actual.length !== expected.length) return false;
  return timingSafeEqual(actual, expected);
}
