/**
 * Key-management: envelope encryption of private signing keys at rest.
 *
 * Private Ed25519 signing keys are NEVER stored in the clear and NEVER leave
 * the server. Each private key (PKCS#8 PEM) is wrapped with AES-256-GCM under a
 * master key that lives only in the process environment (`OFFENSOR_KMS_MASTER_KEY`),
 * not in the database. The wrapped blob is what `signing_key_secrets` holds, in a
 * table the RLS application role cannot read at all (migration 0004). Only the
 * control plane (owner role) reads the blob, and only this module can turn it
 * back into a key — and only inside the server process that holds the master key.
 *
 * This is a real, dependency-free reference KMS (Node built-in crypto), designed
 * so the master key can later be replaced by a cloud KMS / HSM without changing
 * any caller: the stored `master_key_id` lets keys be re-wrapped on rotation.
 *
 * Honesty note: a process-env master key is appropriate for a reference/demo
 * deployment. In production the master key belongs in a dedicated KMS/HSM; the
 * envelope format and `master_key_id` field exist precisely to make that swap
 * non-breaking.
 */

import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

const ALG = "aes-256-gcm";
const IV_LEN = 12; // GCM standard nonce length
const TAG_LEN = 16;
const KEY_LEN = 32; // AES-256

export const MASTER_KEY_ENV = "OFFENSOR_KMS_MASTER_KEY" as const;
export const MASTER_KEY_ID_ENV = "OFFENSOR_KMS_MASTER_KEY_ID" as const;

export class KmsConfigError extends Error {
  override name = "KmsConfigError";
}

/**
 * Resolve the 32-byte master key from the environment. Throws a clear,
 * actionable error if it is missing or malformed — we never silently fall back
 * to an insecure default, because that would wrap production keys under a
 * predictable secret.
 */
export function masterKey(env: NodeJS.ProcessEnv = process.env): Buffer {
  const raw = env[MASTER_KEY_ENV];
  if (!raw || raw.trim() === "") {
    throw new KmsConfigError(
      `${MASTER_KEY_ENV} is not set. Provide 32 random bytes, base64 (e.g. \`openssl rand -base64 32\`).`,
    );
  }
  let key: Buffer;
  try {
    key = Buffer.from(raw, "base64");
  } catch {
    throw new KmsConfigError(`${MASTER_KEY_ENV} must be valid base64.`);
  }
  if (key.length !== KEY_LEN) {
    throw new KmsConfigError(
      `${MASTER_KEY_ENV} must decode to exactly ${KEY_LEN} bytes (got ${key.length}).`,
    );
  }
  return key;
}

/** Identifier of the active master key, for storage and future rotation. */
export function masterKeyId(env: NodeJS.ProcessEnv = process.env): string {
  return env[MASTER_KEY_ID_ENV]?.trim() || "mk-default";
}

/** True if a usable master key is configured (without throwing). */
export function kmsConfigured(env: NodeJS.ProcessEnv = process.env): boolean {
  try {
    masterKey(env);
    return true;
  } catch {
    return false;
  }
}

export interface WrappedKey {
  /** base64( iv ‖ authTag ‖ ciphertext ) */
  ciphertext: string;
  masterKeyId: string;
}

/** Envelope-encrypt a private key (PKCS#8 PEM string) for storage at rest. */
export function wrapPrivateKey(privateKeyPem: string, env: NodeJS.ProcessEnv = process.env): WrappedKey {
  const key = masterKey(env);
  const iv = randomBytes(IV_LEN);
  const cipher = createCipheriv(ALG, key, iv);
  const enc = Buffer.concat([cipher.update(Buffer.from(privateKeyPem, "utf8")), cipher.final()]);
  const tag = cipher.getAuthTag();
  return {
    ciphertext: Buffer.concat([iv, tag, enc]).toString("base64"),
    masterKeyId: masterKeyId(env),
  };
}

/**
 * Decrypt an envelope-encrypted private key. Authenticated: a tampered blob or
 * the wrong master key throws rather than returning corrupt key material.
 */
export function unwrapPrivateKey(ciphertextB64: string, env: NodeJS.ProcessEnv = process.env): string {
  const key = masterKey(env);
  const buf = Buffer.from(ciphertextB64, "base64");
  if (buf.length < IV_LEN + TAG_LEN) {
    throw new KmsConfigError("wrapped key blob is too short to be valid");
  }
  const iv = buf.subarray(0, IV_LEN);
  const tag = buf.subarray(IV_LEN, IV_LEN + TAG_LEN);
  const enc = buf.subarray(IV_LEN + TAG_LEN);
  const decipher = createDecipheriv(ALG, key, iv);
  decipher.setAuthTag(tag);
  const dec = Buffer.concat([decipher.update(enc), decipher.final()]);
  return dec.toString("utf8");
}
