import { describe, it, expect } from "vitest";
import {
  generateSigningKey,
  keyFingerprint,
  rawPublicKey,
  exportPublicKeyPem,
  importPublicKeyPem,
  exportPrivateKeyPem,
  importPrivateKeyPem,
  KeyRing,
} from "../src/keys.js";

describe("ed25519 keys", () => {
  it("generates a key pair with a derived off1 key id", () => {
    const { keyId, publicKey, privateKey } = generateSigningKey();
    expect(keyId).toMatch(/^off1:[0-9a-f]{32}$/);
    expect(publicKey.asymmetricKeyType).toBe("ed25519");
    expect(privateKey.asymmetricKeyType).toBe("ed25519");
  });

  it("raw public key is 32 bytes", () => {
    const { publicKey } = generateSigningKey();
    expect(rawPublicKey(publicKey)).toHaveLength(32);
  });

  it("fingerprint is stable across PEM round-trips", () => {
    const { publicKey, keyId } = generateSigningKey();
    const pem = exportPublicKeyPem(publicKey);
    const reimported = importPublicKeyPem(pem);
    expect(keyFingerprint(reimported)).toBe(keyId);
  });

  it("private key PEM round-trips", () => {
    const { privateKey } = generateSigningKey();
    const pem = exportPrivateKeyPem(privateKey);
    expect(pem).toContain("BEGIN PRIVATE KEY");
    const reimported = importPrivateKeyPem(pem);
    expect(reimported.asymmetricKeyType).toBe("ed25519");
  });

  it("rejects non-ed25519 public keys", () => {
    expect(() => importPublicKeyPem("not a pem")).toThrow();
  });
});

describe("KeyRing", () => {
  it("stores and retrieves keys by id and supports rotation", () => {
    const k1 = generateSigningKey();
    const k2 = generateSigningKey();
    const ring = new KeyRing().add(k1.keyId, k1.publicKey).add(k2.keyId, k2.publicKey);
    expect(ring.has(k1.keyId)).toBe(true);
    expect(ring.has(k2.keyId)).toBe(true);
    expect(ring.get(k1.keyId)).toBe(k1.publicKey);
    expect(ring.keyIds()).toHaveLength(2);
  });

  it("addDerived returns the key id it used", () => {
    const { publicKey, keyId } = generateSigningKey();
    const ring = new KeyRing();
    expect(ring.addDerived(publicKey)).toBe(keyId);
    expect(ring.has(keyId)).toBe(true);
  });

  it("addPem imports from PEM", () => {
    const { publicKey, keyId } = generateSigningKey();
    const ring = new KeyRing().addPem(keyId, exportPublicKeyPem(publicKey));
    expect(ring.get(keyId)?.asymmetricKeyType).toBe("ed25519");
  });

  it("returns undefined for unknown key ids", () => {
    expect(new KeyRing().get("off1:deadbeef")).toBeUndefined();
  });
});
