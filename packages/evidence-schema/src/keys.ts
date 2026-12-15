/**
 * Ed25519 key handling for Evidence signing: generation, stable fingerprints,
 * PEM import/export, and a KeyRing for verification with key rotation.
 * Dependency-free (Node built-in crypto). See ADR-0003.
 *
 * Private keys are never serialised by this module except on explicit request
 * (`exportPrivateKeyPem`), and never logged. Callers are responsible for storing
 * private keys in a secrets manager / HSM in production.
 */

import {
  generateKeyPairSync,
  createPublicKey,
  createPrivateKey,
  type KeyObject,
} from "node:crypto";
import { sha256 } from "./hash.js";

export interface SigningKeyPair {
  keyId: string;
  publicKey: KeyObject;
  privateKey: KeyObject;
}

function assertEd25519(key: KeyObject): void {
  if (key.asymmetricKeyType !== "ed25519") {
    throw new Error(`expected an ed25519 key, got ${key.asymmetricKeyType ?? "unknown"}`);
  }
}

/** Raw 32-byte public key, extracted from the SPKI DER encoding. */
export function rawPublicKey(publicKey: KeyObject): Buffer {
  assertEd25519(publicKey);
  const der = publicKey.export({ format: "der", type: "spki" });
  // Ed25519 SPKI is a fixed 44-byte structure; the raw key is the last 32 bytes.
  return Buffer.from(der.subarray(der.length - 32));
}

/**
 * Stable, collision-resistant key fingerprint, suitable as a `key_id`:
 *   off1:<first 32 hex chars of SHA-256(raw public key)>
 * Deterministic for a given key, with no dependence on PEM formatting.
 */
export function keyFingerprint(publicKey: KeyObject): string {
  return "off1:" + sha256(rawPublicKey(publicKey)).toString("hex").slice(0, 32);
}

/** Generate a fresh Ed25519 signing key pair with a derived key id. */
export function generateSigningKey(): SigningKeyPair {
  const { publicKey, privateKey } = generateKeyPairSync("ed25519");
  return { keyId: keyFingerprint(publicKey), publicKey, privateKey };
}

export function exportPublicKeyPem(publicKey: KeyObject): string {
  assertEd25519(publicKey);
  return publicKey.export({ format: "pem", type: "spki" }).toString();
}

export function importPublicKeyPem(pem: string): KeyObject {
  const key = createPublicKey(pem);
  assertEd25519(key);
  return key;
}

/** Export a private key as PKCS#8 PEM. Handle with care; never log the result. */
export function exportPrivateKeyPem(privateKey: KeyObject): string {
  assertEd25519(privateKey);
  return privateKey.export({ format: "pem", type: "pkcs8" }).toString();
}

export function importPrivateKeyPem(pem: string): KeyObject {
  const key = createPrivateKey(pem);
  assertEd25519(key);
  return key;
}

/**
 * A set of trusted verification keys, keyed by key_id, supporting rotation:
 * old keys stay verifiable while a new key signs new records. Offensor Labs
 * publishes the public keys; this is the client-side trust store.
 */
export class KeyRing {
  readonly #keys = new Map<string, KeyObject>();

  add(keyId: string, publicKey: KeyObject): this {
    assertEd25519(publicKey);
    this.#keys.set(keyId, publicKey);
    return this;
  }

  /** Add a key under its own derived fingerprint; returns that key id. */
  addDerived(publicKey: KeyObject): string {
    const id = keyFingerprint(publicKey);
    this.add(id, publicKey);
    return id;
  }

  addPem(keyId: string, pem: string): this {
    return this.add(keyId, importPublicKeyPem(pem));
  }

  get(keyId: string): KeyObject | undefined {
    return this.#keys.get(keyId);
  }

  has(keyId: string): boolean {
    return this.#keys.has(keyId);
  }

  keyIds(): string[] {
    return [...this.#keys.keys()];
  }
}
