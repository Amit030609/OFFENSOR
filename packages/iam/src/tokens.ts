/**
 * Compact signed session tokens (Ed25519). A token is:
 *
 *   base64url(payloadJSON) "." base64url(signature)
 *
 * The signature covers the exact transmitted payload bytes, so no canonical
 * form is required on verification — we verify over what we received, then
 * parse. The payload references a server-side session id; revocation and expiry
 * are ultimately enforced by the session store, with `exp` here as a cheap
 * first gate. The signing key is a server secret (see keyFromEnv / generate).
 */

import {
  sign as edSign,
  verify as edVerify,
  generateKeyPairSync,
  createPrivateKey,
  createPublicKey,
  type KeyObject,
} from "node:crypto";
import type { Clock } from "@offensor/platform-core";
import { systemClock } from "@offensor/platform-core";

export interface TokenPayload {
  /** session id */
  sid: string;
  /** user id */
  uid: string;
  /** org id (active tenant for this session) */
  oid: string;
  /** expiry, ms since epoch */
  exp: number;
}

function b64url(buf: Buffer): string {
  return buf.toString("base64url");
}

export interface TokenSignerKeys {
  privateKey: KeyObject;
  publicKey: KeyObject;
}

/** Load an Ed25519 keypair from PKCS#8 PEM (e.g. an env var) for prod. */
export function keysFromPrivatePem(pem: string): TokenSignerKeys {
  const privateKey = createPrivateKey(pem);
  if (privateKey.asymmetricKeyType !== "ed25519") {
    throw new Error("session signing key must be ed25519");
  }
  const publicKey = createPublicKey(privateKey);
  return { privateKey, publicKey };
}

/** Generate an ephemeral keypair. Fine for tests; a restart invalidates tokens. */
export function generateTokenKeys(): TokenSignerKeys {
  const { privateKey, publicKey } = generateKeyPairSync("ed25519");
  return { privateKey, publicKey };
}

export type TokenVerifyError = "malformed" | "bad-signature" | "expired";

export class TokenService {
  readonly #keys: TokenSignerKeys;
  readonly #clock: Clock;

  constructor(keys: TokenSignerKeys, clock: Clock = systemClock) {
    this.#keys = keys;
    this.#clock = clock;
  }

  sign(payload: TokenPayload): string {
    const body = Buffer.from(JSON.stringify(payload), "utf8");
    const sig = edSign(null, body, this.#keys.privateKey);
    return `${b64url(body)}.${b64url(sig)}`;
  }

  verify(token: string): { ok: true; payload: TokenPayload } | { ok: false; error: TokenVerifyError } {
    const dot = token.indexOf(".");
    if (dot <= 0 || dot === token.length - 1) return { ok: false, error: "malformed" };
    let body: Buffer;
    let sig: Buffer;
    try {
      body = Buffer.from(token.slice(0, dot), "base64url");
      sig = Buffer.from(token.slice(dot + 1), "base64url");
    } catch {
      return { ok: false, error: "malformed" };
    }
    let valid = false;
    try {
      valid = edVerify(null, body, this.#keys.publicKey, sig);
    } catch {
      valid = false;
    }
    if (!valid) return { ok: false, error: "bad-signature" };

    let payload: TokenPayload;
    try {
      payload = JSON.parse(body.toString("utf8")) as TokenPayload;
    } catch {
      return { ok: false, error: "malformed" };
    }
    if (
      typeof payload.sid !== "string" ||
      typeof payload.uid !== "string" ||
      typeof payload.oid !== "string" ||
      typeof payload.exp !== "number"
    ) {
      return { ok: false, error: "malformed" };
    }
    if (payload.exp <= this.#clock.now()) return { ok: false, error: "expired" };
    return { ok: true, payload };
  }
}
