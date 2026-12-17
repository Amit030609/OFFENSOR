/**
 * Gather the real signals the analysis will reason over.
 *
 * The AI layer invents no data: it reads records that already exist in the
 * tenant — DarkWatch exposure intelligence and normalised integration findings —
 * through each product's own read model, and projects them into one neutral
 * `NormalizedSignal` shape. Everything downstream cites these by their real id.
 */
import type { TenantContext } from "@offensor/platform-core";
import { listIntel } from "@offensor/darkwatch";
import { listFindings } from "@offensor/integrations";
import type { Confidence, Severity } from "./types.js";

export interface SignalIndicator {
  type: string;
  value: string;
}

export interface NormalizedSignal {
  product: "darkwatch" | "integrations";
  recordId: string;
  title: string;
  category: string;
  severity: Severity;
  confidence: Confidence;
  assetRef?: string;
  indicators: SignalIndicator[];
  simulated: boolean;
  detectedAt: string;
}

function clampSeverity(s: string): Severity {
  return (["critical", "high", "medium", "low", "info"] as const).includes(s as Severity) ? (s as Severity) : "info";
}

/** Collect and normalise the tenant's current exposure + findings signals. */
export async function gatherSignals(ctx: TenantContext, limit = 300): Promise<NormalizedSignal[]> {
  const [intel, findings] = await Promise.all([
    listIntel(ctx, { limit }),
    listFindings(ctx, { limit }),
  ]);

  const signals: NormalizedSignal[] = [];

  for (const r of intel.items) {
    signals.push({
      product: "darkwatch",
      recordId: r.id,
      title: r.title,
      category: r.category,
      severity: clampSeverity(r.severity),
      confidence: (r.confidence as Confidence) ?? "unverified",
      ...(r.assetRef ? { assetRef: r.assetRef } : {}),
      indicators: (r.indicators ?? []).map((i) => ({ type: i.type, value: i.value })),
      simulated: r.simulated,
      detectedAt: r.detectedAt,
    });
  }

  for (const f of findings.items) {
    signals.push({
      product: "integrations",
      recordId: f.id,
      title: f.title,
      category: f.category,
      severity: clampSeverity(f.severity),
      // Integration findings carry a tool-reported state, not an intel
      // confidence; treat as provider-reported → medium unless simulated.
      confidence: "medium",
      ...(f.assetRef ? { assetRef: f.assetRef } : {}),
      indicators: f.assetRef ? [{ type: "asset", value: f.assetRef }] : [],
      simulated: f.simulated,
      detectedAt: f.lastSeenAt,
    });
  }

  return signals;
}
