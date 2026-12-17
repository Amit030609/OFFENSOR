/**
 * A compact overview for the console landing: provider posture, recent briefs,
 * and the honest engine note. Reads only existing records — invents nothing.
 */
import type { TenantContext } from "@offensor/platform-core";
import { listModelProviders } from "./providers.js";
import { listBriefs } from "./briefs.js";
import type { BriefSummary, ModelProviderView } from "./types.js";

export interface IntelOverview {
  engine: "deterministic";
  modelProviders: ModelProviderView[];
  modelAssistAvailable: boolean;
  recentBriefs: BriefSummary[];
  briefCount: number;
  note: string;
}

export async function intelOverview(ctx: TenantContext): Promise<IntelOverview> {
  const [modelProviders, recentBriefs] = await Promise.all([
    listModelProviders(ctx),
    listBriefs(ctx, { limit: 5 }),
  ]);
  const modelAssistAvailable = modelProviders.some((p) => p.available);
  return {
    engine: "deterministic",
    modelProviders,
    modelAssistAvailable,
    recentBriefs,
    briefCount: recentBriefs.length,
    note: modelAssistAvailable
      ? "Briefs are produced by the deterministic engine. A configured model provider may rephrase narratives only — it never changes findings."
      : "Briefs are produced entirely by the deterministic engine. No model provider is configured; findings rest only on cited records.",
  };
}
