/**
 * @offensor/sovereign — data-residency & sovereign-deployment governance.
 *
 * Governs and DECLARES a tenant's sovereignty posture (residency region,
 * deployment model, encryption posture), inventories data-processing records
 * and subprocessors, computes an honest readiness posture, and renders a
 * deployment configuration artifact. It does not provision or enforce
 * infrastructure in this environment — enforcement is architectural.
 */
export * from "./ids.js";
export * from "./profile.js";
export * from "./processing.js";
export * from "./subprocessors.js";
export * from "./posture.js";
export * from "./deployment.js";
