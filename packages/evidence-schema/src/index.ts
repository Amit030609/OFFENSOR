/**
 * @offensor/evidence-schema
 *
 * Reference implementation of the open Offensor Evidence Schema
 * (`offensor.evidence/v1`): types, deterministic canonicalisation, SHA-256 +
 * Merkle binding, Ed25519 signing/verification, JSON-Schema validation, and the
 * reference Offensor Score model.
 *
 * This package is the common evidence backbone (ADR-0002). Every Offensor
 * product that produces findings emits records in this format; Proof captures,
 * signs, verifies and stores them.
 */

export * from "./types.js";
export * from "./canonical.js";
export * from "./hash.js";
export * from "./keys.js";
export * from "./sign.js";
export * from "./validate.js";
export * from "./score.js";
