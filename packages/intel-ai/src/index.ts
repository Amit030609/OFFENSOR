/**
 * @offensor/intel-ai — epistemically honest AI threat-intelligence layer.
 *
 * The shipped engine is deterministic: it reads the tenant's real DarkWatch
 * intel and normalised integration findings, and produces typed, cited claims,
 * correlations and ATT&CK inferences — never fabricating facts, sources,
 * attribution or certainty. An external model provider is optional and, when
 * configured, is used only to re-narrate deterministic findings.
 */
export * from "./types.js";
export { mapAttck, attckCatalogue, type AttckSignal } from "./attack.js";
export { gatherSignals, type NormalizedSignal, type SignalIndicator } from "./gather.js";
export { analyze, type Analysis } from "./analyze.js";
export {
  listModelCatalogue, listModelProviders, configureModelProvider,
  provisionModelCredentials, disableModelProvider, activeModelProvider,
} from "./providers.js";
export { generateBrief, listBriefs, getBrief } from "./briefs.js";
export { intelOverview, type IntelOverview } from "./overview.js";
export { ModelProviderId, BriefId } from "./ids.js";
