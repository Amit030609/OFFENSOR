/**
 * @offensor/darkwatch — dark web & deep web exposure and threat intelligence.
 *
 * A canonical, provenance-preserving intelligence model; a lawful provider-
 * adapter SDK (no criminal-service crawling, no credential use, no fabricated
 * intelligence); guided monitoring; exposure alerts; and investigation/response
 * cases. Every real provider is not-connected until licensed credentials exist;
 * demonstration data is explicitly flagged simulated.
 */
export * from "./types.js";
export * from "./ids.js";
export * from "./providers/sdk.js";
export { listCatalogue, getProvider, getDescriptor, SIMULATED_PROVIDER_KEY } from "./providers/registry.js";
export { simulatedProvider } from "./providers/simulated.js";
export { licensedProvider } from "./providers/licensed.js";
export * from "./monitors.js";
export * from "./providerState.js";
export * from "./intel.js";
export * from "./collect.js";
export * from "./cases.js";
export * from "./dashboard.js";
