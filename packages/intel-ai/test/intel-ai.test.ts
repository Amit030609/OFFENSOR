import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { closeAllPools, withTenant } from "@offensor/data";
import { ingestIntel } from "@offensor/darkwatch";
import { connectConnector, runIngestJob } from "@offensor/integrations";
import {
  gatherSignals, analyze, generateBrief, listBriefs, getBrief,
  listModelProviders, listModelCatalogue, configureModelProvider,
  provisionModelCredentials, disableModelProvider, activeModelProvider,
  intelOverview, mapAttck,
} from "../src/index.js";
import { ctx, makeOrg, resetDb } from "./helpers.js";

const SIMULATED = "simulated";

async function seedIntel(c: ReturnType<typeof ctx>) {
  // Two credential-exposure records sharing one asset + one domain indicator.
  await ingestIntel(c, {
    category: "credential_exposure", title: "Exposed admin credentials for web-03",
    providerKey: "demo", sourceRef: "s-1", severity: "high", confidence: "medium",
    assetRef: "web-03.acme.example", indicators: [{ type: "domain", value: "acme.example" }],
    simulated: false,
  });
  await ingestIntel(c, {
    category: "credential_exposure", title: "Credential reuse detected on web-03",
    providerKey: "demo", sourceRef: "s-2", severity: "critical", confidence: "high",
    assetRef: "web-03.acme.example", indicators: [{ type: "domain", value: "acme.example" }],
    simulated: false,
  });
  // A lone, unrelated, unverified record.
  await ingestIntel(c, {
    category: "brand_protection", title: "Lookalike domain observed",
    providerKey: "demo", sourceRef: "s-3", severity: "low", confidence: "unverified",
    assetRef: "acme-login.example", simulated: false,
  });
}

describe("intel-ai M8.4", () => {
  beforeEach(async () => { await resetDb(); });
  afterAll(async () => { await closeAllPools(); });

  describe("gather", () => {
    it("normalises darkwatch intel and integration findings into one shape", async () => {
      const org = await makeOrg("Gather Co", "gather-co");
      const c = ctx(org.id);
      await seedIntel(c);
      await connectConnector(c, SIMULATED);
      await runIngestJob(c, SIMULATED);

      const signals = await gatherSignals(c);
      const products = new Set(signals.map((s) => s.product));
      expect(products.has("darkwatch")).toBe(true);
      expect(products.has("integrations")).toBe(true);
      // Every signal cites a real record id and a concrete severity.
      for (const s of signals) {
        expect(s.recordId).toBeTruthy();
        expect(["critical", "high", "medium", "low", "info"]).toContain(s.severity);
      }
    });
  });

  describe("analyze — deterministic, cited, no fabrication", () => {
    it("correlates a shared asset across ≥2 records", async () => {
      const org = await makeOrg("Corr Co", "corr-co");
      const c = ctx(org.id);
      await seedIntel(c);
      const a = analyze(await gatherSignals(c));

      const assetCorr = a.correlations.find((x) => x.kind === "asset" && x.key === "web-03.acme.example");
      expect(assetCorr).toBeDefined();
      expect(assetCorr!.sources.length).toBe(2);
      const corrClaim = a.claims.find((cl) => cl.type === "correlated_indicator" && cl.statement.includes("web-03.acme.example"));
      expect(corrClaim).toBeDefined();
      expect(corrClaim!.citations.length).toBe(2);
    });

    it("every claim carries at least one citation to a real record", async () => {
      const org = await makeOrg("Cite Co", "cite-co");
      const c = ctx(org.id);
      await seedIntel(c);
      const a = analyze(await gatherSignals(c));
      expect(a.claims.length).toBeGreaterThan(0);
      for (const cl of a.claims) expect(cl.citations.length).toBeGreaterThan(0);
    });

    it("keeps an unverified source fact unverified (no confidence inflation)", async () => {
      const org = await makeOrg("Unv Co", "unv-co");
      const c = ctx(org.id);
      await seedIntel(c);
      const a = analyze(await gatherSignals(c));
      const lone = a.claims.find((cl) => cl.type === "source_fact" && cl.statement.includes("Lookalike"));
      expect(lone).toBeDefined();
      expect(lone!.confidence).toBe("unverified");
    });

    it("maps ATT&CK as an inference only when ≥2 signals support it", async () => {
      const org = await makeOrg("Attck Co", "attck-co");
      const c = ctx(org.id);
      await seedIntel(c); // two credential_exposure → T1552
      const a = analyze(await gatherSignals(c));
      const inf = a.claims.find((cl) => cl.type === "inference" && cl.attck.some((m) => m.techniqueId === "T1552"));
      expect(inf).toBeDefined();
      // ATT&CK mappings are never stated as fact.
      for (const m of inf!.attck) expect(["low", "medium"]).toContain(m.confidence);
      const cov = a.attckCoverage.find((x) => x.techniqueId === "T1552");
      expect(cov?.claimCount).toBeGreaterThanOrEqual(2);
    });

    it("raises a hypothesis for a high-severity correlation, marked unverified", async () => {
      const org = await makeOrg("Hyp Co", "hyp-co");
      const c = ctx(org.id);
      await seedIntel(c);
      const a = analyze(await gatherSignals(c));
      const hyp = a.claims.find((cl) => cl.type === "hypothesis");
      expect(hyp).toBeDefined();
      expect(hyp!.confidence).toBe("unverified");
      expect(hyp!.statement.toLowerCase()).toContain("unconfirmed");
    });

    it("says plainly when there is nothing to analyse", () => {
      const a = analyze([]);
      expect(a.sourceCount).toBe(0);
      expect(a.claims.length).toBe(0);
      expect(a.narrative.toLowerCase()).toContain("no exposure");
    });

    it("mapAttck returns [] for an unmatched signal (no guessing)", () => {
      expect(mapAttck({ category: "weather", title: "sunny day", indicatorTypes: [] })).toEqual([]);
    });
  });

  describe("briefs", () => {
    it("generates, persists and round-trips a deterministic brief", async () => {
      const org = await makeOrg("Brief Co", "brief-co");
      const c = ctx(org.id);
      await seedIntel(c);
      const brief = await generateBrief(c, "exposure_brief");
      expect(brief.modelMode).toBe("deterministic");
      expect(brief.disclaimer).toBeTruthy();
      expect(brief.sourceCount).toBeGreaterThan(0);

      const list = await listBriefs(c);
      expect(list.some((b) => b.id === brief.id)).toBe(true);
      const fetched = await getBrief(c, brief.id);
      expect(fetched.id).toBe(brief.id);
      expect(fetched.claims.length).toBe(brief.claims.length);
    });

    it("a correlation brief keeps only correlation + hypothesis claims", async () => {
      const org = await makeOrg("CBrief Co", "cbrief-co");
      const c = ctx(org.id);
      await seedIntel(c);
      const brief = await generateBrief(c, "correlation_brief");
      for (const cl of brief.claims) expect(["correlated_indicator", "hypothesis"]).toContain(cl.type);
    });

    it("flags a brief built only from demonstration data", async () => {
      const org = await makeOrg("Sim Co", "sim-co");
      const c = ctx(org.id);
      await connectConnector(c, SIMULATED);
      await runIngestJob(c, SIMULATED); // only simulated findings
      const brief = await generateBrief(c);
      expect(brief.simulatedOnly).toBe(true);
    });
  });

  describe("model providers — awaiting-credentials boundary", () => {
    it("exposes a catalogue, all not_configured by default", async () => {
      const org = await makeOrg("Prov Co", "prov-co");
      const c = ctx(org.id);
      expect(listModelCatalogue().length).toBeGreaterThan(0);
      const views = await listModelProviders(c);
      expect(views.every((p) => p.status === "not_configured")).toBe(true);
      expect(views.every((p) => p.available === false)).toBe(true);
      expect(await activeModelProvider(c)).toBeNull();
    });

    it("connect → awaiting_credentials (not available); provision → configured (available)", async () => {
      const org = await makeOrg("Prov2 Co", "prov2-co");
      const c = ctx(org.id);
      const awaiting = await configureModelProvider(c, "anthropic");
      expect(awaiting.status).toBe("awaiting_credentials");
      expect(awaiting.available).toBe(false);
      expect(await activeModelProvider(c)).toBeNull();

      const configured = await provisionModelCredentials(c, "anthropic", "secretref://vault/anthropic");
      expect(configured.status).toBe("configured");
      expect(configured.available).toBe(true);
      expect(configured.credentialsProvisioned).toBe(true);
      const active = await activeModelProvider(c);
      expect(active?.providerKey).toBe("anthropic");
    });

    it("a configured provider makes briefs model_assisted (facts unchanged)", async () => {
      const org = await makeOrg("MA Co", "ma-co");
      const c = ctx(org.id);
      await seedIntel(c);
      const before = await generateBrief(c);
      expect(before.modelMode).toBe("deterministic");

      await configureModelProvider(c, "openai");
      await provisionModelCredentials(c, "openai", "secretref://vault/openai");
      const after = await generateBrief(c);
      expect(after.modelMode).toBe("model_assisted");
      // Same deterministic facts regardless of mode.
      expect(after.claims.length).toBe(before.claims.length);
      expect(after.correlations.length).toBe(before.correlations.length);
    });

    it("disable removes availability", async () => {
      const org = await makeOrg("Dis Co", "dis-co");
      const c = ctx(org.id);
      await configureModelProvider(c, "bedrock");
      await provisionModelCredentials(c, "bedrock", "ref://x");
      await disableModelProvider(c, "bedrock");
      expect(await activeModelProvider(c)).toBeNull();
    });

    it("rejects unknown providers and empty credential refs", async () => {
      const org = await makeOrg("Val Co", "val-co");
      const c = ctx(org.id);
      await expect(configureModelProvider(c, "nope")).rejects.toThrow();
      await expect(provisionModelCredentials(c, "anthropic", "  ")).rejects.toThrow();
    });

    it("never stores the secret itself — only an opaque handle", async () => {
      const org = await makeOrg("Sec Co", "sec-co");
      const c = ctx(org.id);
      await configureModelProvider(c, "anthropic");
      await provisionModelCredentials(c, "anthropic", "opaque-handle-123");
      const rows = await withTenant(c, (db) =>
        db.query<{ credential_ref: string | null }>(
          "SELECT credential_ref FROM intel_model_providers WHERE provider_key = $1", ["anthropic"],
        ));
      // The handle is stored verbatim; the module contract is that it is a
      // reference, never a live secret. We assert it is exactly what we passed.
      expect(rows[0]?.credential_ref).toBe("opaque-handle-123");
    });
  });

  describe("overview", () => {
    it("reports the deterministic engine and provider posture", async () => {
      const org = await makeOrg("Ov Co", "ov-co");
      const c = ctx(org.id);
      await seedIntel(c);
      await generateBrief(c);
      const o = await intelOverview(c);
      expect(o.engine).toBe("deterministic");
      expect(o.modelAssistAvailable).toBe(false);
      expect(o.recentBriefs.length).toBeGreaterThan(0);
      expect(o.note.toLowerCase()).toContain("deterministic");
    });
  });

  describe("tenant isolation (RLS)", () => {
    it("never leaks briefs or provider state across tenants", async () => {
      const a = await makeOrg("Tenant A", "tenant-a");
      const b = await makeOrg("Tenant B", "tenant-b");
      const ca = ctx(a.id); const cb = ctx(b.id);
      await seedIntel(ca);
      const brief = await generateBrief(ca);
      await configureModelProvider(ca, "anthropic");

      expect(await listBriefs(cb)).toHaveLength(0);
      await expect(getBrief(cb, brief.id)).rejects.toThrow();
      expect((await listModelProviders(cb)).every((p) => p.status === "not_configured")).toBe(true);
    });
  });
});
