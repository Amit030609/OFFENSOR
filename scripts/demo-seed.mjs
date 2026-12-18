/**
 * Offensor Proof — demonstration data seed.
 *
 * Creates a clearly-labelled sample tenant (Meridian Financial) with a demo
 * admin user, a few assets, and a realistic spread of signed evidence across
 * sources, severities, statuses, controls, versions and retests. Idempotent:
 * re-running wipes and rebuilds the demo tenant only.
 *
 * ALL DATA HERE IS FICTIONAL DEMONSTRATION DATA. Run against the main DB:
 *   node scripts/demo-seed.mjs
 */

import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const d = (p) => join(root, p);

const { createOrganization, withAdmin, closeAllPools } = await import(d("packages/data/dist/index.js"));
const { tenant } = await import(d("packages/platform-core/dist/index.js"));
const { registerUser, addMembership } = await import(d("packages/iam/dist/index.js"));
const { createAsset } = await import(d("packages/assets/dist/index.js"));
const { ingestEvidence, addRetest } = await import(d("packages/proof/dist/index.js"));
const { createScope, approveScope, createRun, executeRun } = await import(d("packages/engine/dist/index.js"));
const { createCampaign, captureSnapshot } = await import(d("packages/arena/dist/index.js"));
const { generateForecast } = await import(d("packages/forecast/dist/index.js"));
const { adoptFramework, assignControlOwner, captureAssessment } = await import(d("packages/compliance/dist/index.js"));
const { upsertTrustProfile, acceptRisk, generateAssuranceDoc } = await import(d("packages/trust/dist/index.js"));
const { createEngagement, advanceEngagement, addMilestone, setMilestoneStatus, addDeliverable } = await import(d("packages/elite/dist/index.js"));
const { createAdvisory, setAdvisoryStatus } = await import(d("packages/labs/dist/index.js"));
const { upsertResidencyProfile, addProcessingRecord, addSubprocessor } = await import(d("packages/sovereign/dist/index.js"));
const { requestPartnerLink, approvePartnerLink, grantDelegation } = await import(d("packages/partners/dist/index.js"));
const { createMonitor, connectProvider, runCollection, listIntel, openCase, recordResponseAction, setCaseStatus } = await import(d("packages/darkwatch/dist/index.js"));
const { connectConnector: connectIntegration, provisionCredentials: provisionIntegration, runIngestJob } = await import(d("packages/integrations/dist/index.js"));
const { generateBrief, configureModelProvider, provisionModelCredentials } = await import(d("packages/intel-ai/dist/index.js"));
const { syncNotifications, createRemediation, updateRemediationStatus } = await import(d("packages/command/dist/index.js"));
const {
  createScope: createExposureScope, verifyScope: verifyExposureScope,
  connectSource: connectExposureSource, runDiscovery: runExposureDiscovery,
  prioritiseExposures, listExposures, validateExposure, mobiliseExposure,
} = await import(d("packages/exposure/dist/index.js"));
const { setRetentionPolicy } = await import(d("packages/governance/dist/index.js"));
const { generateReport, reportDef } = await import(d("packages/reporting/dist/index.js"));
const { listAssets } = await import(d("packages/assets/dist/index.js"));

const DEMO = {
  orgName: "Meridian Financial (Demo)",
  orgSlug: "meridian-demo",
  email: "security.lead@meridian-demo.offensor.com",
  displayName: "Meridian Security Lead (Demo)",
  password: "proof-demo-password-2026",
};

const PARTNER = {
  orgName: "Aegis Managed Security (Demo)",
  orgSlug: "aegis-mssp-demo",
  email: "partner.lead@aegis-mssp-demo.offensor.com",
  displayName: "Aegis Partner Lead (Demo)",
  password: "partner-demo-password-2026",
};

/** Deterministic, realistic-looking artefact hash from a label. */
const h = (label) => createHash("sha256").update(`demo:${label}`).digest("hex");

function ev(kinds) {
  return kinds.map((k) => ({ kind: k, sha256: h(k + Math.random()) }));
}

async function wipeExisting() {
  await withAdmin(async (db) => {
    // Several tables are append-only (deny_mutation trigger), which otherwise
    // blocks the ON DELETE CASCADE. Disable those triggers just for this
    // administrative wipe of demo data, then restore them.
    // Discover every append-only table (deny_mutation trigger) so the cascade
    // delete is not blocked; this stays correct as new such tables are added.
    const rows = await db.query(
      `SELECT tgrelid::regclass::text AS tbl FROM pg_trigger
       WHERE NOT tgisinternal AND tgfoid = 'deny_mutation'::regproc`,
    );
    const appendOnly = rows.map((r) => r.tbl);
    for (const t of appendOnly) await db.query(`ALTER TABLE ${t} DISABLE TRIGGER USER`);
    try {
      await db.query(`DELETE FROM organizations WHERE slug = ANY($1)`, [[DEMO.orgSlug, PARTNER.orgSlug]]);
      await db.query(`DELETE FROM users WHERE email = ANY($1) OR email LIKE $2`, [[DEMO.email, PARTNER.email], "%@meridian-demo.offensor.com"]);
    } finally {
      for (const t of appendOnly) await db.query(`ALTER TABLE ${t} ENABLE TRIGGER USER`);
    }
  });
}

async function main() {
  console.log("[seed] wiping any previous demo tenant…");
  await wipeExisting();

  console.log("[seed] creating organisation + admin user…");
  const org = await createOrganization({ name: DEMO.orgName, slug: DEMO.orgSlug });
  const ctx = tenant(org.id);
  const user = await registerUser({ email: DEMO.email, displayName: DEMO.displayName, password: DEMO.password });
  await addMembership(ctx, user.id, "admin");
  const principal = { kind: "user", id: user.id, label: DEMO.email };
  const pctx = { ...ctx, principal };

  console.log("[seed] creating demo team roster (for Administration)…");
  const TEAM = [
    { email: "ciso@meridian-demo.offensor.com", displayName: "Dana Okafor — CISO (Demo)", role: "owner" },
    { email: "soc.analyst@meridian-demo.offensor.com", displayName: "Priya Nair — SOC Analyst (Demo)", role: "analyst" },
    { email: "pentester@meridian-demo.offensor.com", displayName: "Marco Alvarez — Offensive Engineer (Demo)", role: "operator" },
    { email: "auditor@meridian-demo.offensor.com", displayName: "Lin Wei — Compliance Auditor (Demo)", role: "viewer" },
  ];
  for (const m of TEAM) {
    const tu = await registerUser({ email: m.email, displayName: m.displayName, password: DEMO.password });
    await addMembership(ctx, tu.id, m.role);
  }

  console.log("[seed] creating assets…");
  const assets = {};
  const assetDefs = [
    ["banking", { kind: "web_app", name: "Meridian Online Banking (Demo)", identifier: "https://banking.meridian-demo.example", classification: "confidential" }],
    ["payments", { kind: "api", name: "Payments API (Demo)", identifier: "https://api.meridian-demo.example", classification: "restricted" }],
    ["aws", { kind: "cloud_account", name: "AWS Production (Demo)", identifier: "arn:aws:iam::900000000001:root", classification: "restricted" }],
    ["okta", { kind: "identity", name: "Okta Tenant (Demo)", identifier: "meridian-demo.okta.example", classification: "confidential" }],
    ["copilot", { kind: "ai_agent", name: "Support Copilot (Demo)", identifier: "agent://support-copilot", classification: "internal" }],
  ];
  for (const [key, def] of assetDefs) {
    assets[key] = await createAsset(ctx, def);
  }

  const RUN = "demo-run-2026Q4";
  // Each finding: [source, record, assetKey, classification]
  const findings = [
    ["arena", {
      id: "MRD-001", asset: "https://api.meridian-demo.example",
      finding: "Authentication bypass via JWT 'none' algorithm on Payments API",
      severity: "critical", status: "open", proven: true, issued: RUN,
      evidence: ev(["request", "response", "screenshot"]),
      steps: [
        { n: 1, action: "Requested a token and observed RS256 header" },
        { n: 2, action: "Re-signed the token with alg=none and empty signature" },
        { n: 3, action: "Called POST /transfers with the forged token and received 200 OK" },
      ],
      controls: [{ framework: "iso27001", ref: "A.8.3" }, { framework: "soc2", ref: "CC6.1" }, { framework: "pcidss", ref: "6.2" }],
    }, "payments", "restricted"],

    ["arena", {
      id: "MRD-002", asset: "https://banking.meridian-demo.example",
      finding: "Reflected XSS in Online Banking transaction search",
      severity: "high", status: "fixed", proven: true, issued: `${RUN}-retest`,
      evidence: ev(["request", "response"]),
      retest: { passed: true, rounds: 1 },
      controls: [{ framework: "iso27001", ref: "A.8.9" }, { framework: "owasp", ref: "A03:2021" }],
    }, "banking", "confidential"],

    ["engine", {
      id: "MRD-003", asset: "arn:aws:iam::900000000001:root",
      finding: "Over-privileged IAM role permits cross-account S3 data exfiltration",
      severity: "high", status: "fixed", proven: true, issued: `${RUN}-retest`,
      evidence: ev(["config", "policy-document"]),
      retest: { passed: true, rounds: 1 },
      controls: [{ framework: "iso27001", ref: "A.8.3" }, { framework: "soc2", ref: "CC6.1" }, { framework: "mastrm", ref: "9.1" }],
    }, "aws", "restricted"],

    ["engine", {
      id: "MRD-004", asset: "https://banking.meridian-demo.example",
      finding: "Missing security headers (CSP, HSTS, X-Content-Type-Options)",
      severity: "medium", status: "open", proven: false, issued: RUN,
      evidence: ev(["response"]),
      controls: [{ framework: "iso27001", ref: "A.8.9" }],
    }, "banking", "internal"],

    ["elite", {
      id: "MRD-005", asset: "agent://support-copilot",
      finding: "Prompt injection exfiltrates the system prompt from Support Copilot",
      severity: "medium", status: "open", proven: true, issued: RUN,
      evidence: ev(["transcript", "screenshot"]),
      steps: [
        { n: 1, action: "Submitted a crafted support message with an injected instruction" },
        { n: 2, action: "Model returned its hidden system prompt verbatim" },
      ],
      controls: [{ framework: "iso27001", ref: "A.5.7" }],
    }, "copilot", "internal"],

    ["arena", {
      id: "MRD-006", asset: "https://banking.meridian-demo.example",
      finding: "Verbose error messages leak stack traces and framework versions",
      severity: "low", status: "open", proven: true, issued: RUN,
      evidence: ev(["response"]),
      controls: [{ framework: "iso27001", ref: "A.8.16" }],
    }, "banking", "internal"],

    ["manual", {
      id: "MRD-008", asset: "https://api.meridian-demo.example",
      finding: "Legacy TLS 1.0 still enabled on low-traffic partner gateway (risk formally accepted)",
      severity: "medium", status: "accepted", proven: true, issued: RUN,
      evidence: ev(["scan"]),
      controls: [{ framework: "pcidss", ref: "11.4" }],
    }, "payments", "restricted"],
  ];

  console.log("[seed] ingesting evidence…");
  for (const [source, record, assetKey, classification] of findings) {
    await ingestEvidence(pctx, { source, record, assetId: assets[assetKey].id, classification });
  }

  // A finding with a remediation lifecycle: v1 open → retest fail → retest pass → v2 fixed.
  console.log("[seed] ingesting a remediated finding with retest history…");
  await ingestEvidence(pctx, {
    source: "arena",
    assetId: assets.banking.id,
    classification: "confidential",
    record: {
      id: "MRD-007", asset: "https://banking.meridian-demo.example",
      finding: "SQL injection in invoice export endpoint",
      severity: "high", status: "open", proven: true, issued: RUN,
      evidence: ev(["request", "response", "db-error"]),
      controls: [{ framework: "iso27001", ref: "A.8.9" }, { framework: "pcidss", ref: "11.3" }, { framework: "soc2", ref: "CC7.1" }],
    },
  });
  await addRetest(pctx, "MRD-007", { passed: false, notes: "First retest: input still reflected into the query." });
  await addRetest(pctx, "MRD-007", { passed: true, notes: "Second retest: parameterised query confirmed; no injection." });
  const sqliEvidence = await ingestEvidence(pctx, {
    source: "arena",
    assetId: assets.banking.id,
    classification: "confidential",
    record: {
      id: "MRD-007", asset: "https://banking.meridian-demo.example",
      finding: "SQL injection in invoice export endpoint",
      severity: "high", status: "fixed", proven: true, issued: `${RUN}-retest`,
      evidence: ev(["request", "response"]),
      retest: { passed: true, rounds: 2 },
      controls: [{ framework: "iso27001", ref: "A.8.9" }, { framework: "pcidss", ref: "11.3" }, { framework: "soc2", ref: "CC7.1" }],
    },
  });

  // ---- Arena: a baseline posture snapshot (before the Engine run) ----------
  console.log("[seed] capturing baseline posture snapshot…");
  await createCampaign(pctx, {
    name: "Q4 2026 external posture review (Demo)",
    description: "Quarterly review of the Meridian external attack surface.",
    objective: { domains: ["web_api", "identity_cloud"] },
  });
  await captureSnapshot(pctx);

  // ---- Engine: an authorised, executed assessment (all data declarative) ----
  // The safe modules analyse only declared metadata — no third-party contact.
  console.log("[seed] authorising an Engine scope and executing a safe run…");
  const now = new Date();
  const scope = await createScope(pctx, {
    name: "Meridian external web assessment (Demo)",
    description: "Authorised, read-only posture assessment of the public banking surface.",
    domains: ["web_api"],
    targets: [{ identifier: "https://banking.meridian-demo.example", assetId: assets.banking.id }],
    allowAiTesting: false,
    windowStart: new Date(now.getTime() - 3600_000).toISOString(),
    windowEnd: new Date(now.getTime() + 30 * 86400_000).toISOString(),
  });
  await approveScope(pctx, scope.id, DEMO.email);
  const run = await createRun(pctx, {
    scopeId: scope.id,
    name: "Banking surface — safe assessment (Demo)",
    domain: "web_api",
    target: {
      identifier: "https://banking.meridian-demo.example",
      assetId: assets.banking.id,
      metadata: {
        responseHeaders: { "x-frame-options": "DENY", "server": "nginx" },
        tlsVersions: ["TLS1.0", "TLS1.2", "TLS1.3"],
        exposedPaths: ["/", "/login", "/.git/config", "/backup.zip"],
      },
    },
  });
  const outcome = await executeRun(pctx, run.id);
  console.log(`[seed]   run ${run.id} → ${outcome.run.status} (${outcome.summary.findings ?? 0} finding(s))`);

  // ---- Arena: a second snapshot after the run, so there is a real trend -----
  console.log("[seed] capturing post-assessment posture snapshot…");
  await captureSnapshot(pctx);

  // ---- Forecast: a 90-day projection off the captured history --------------
  console.log("[seed] generating a 90-day posture forecast…");
  const forecast = await generateForecast(pctx, { horizonDays: 90 });
  console.log(`[seed]   forecast ${forecast.id} → tier ${forecast.tier} (${forecast.confidence} confidence)`);

  // ---- Compliance Hub: adopt frameworks, assign an owner, snapshot ---------
  console.log("[seed] adopting compliance frameworks + capturing an assessment…");
  for (const fw of ["iso27001", "soc2", "pcidss"]) await adoptFramework(pctx, fw);
  await assignControlOwner(pctx, { frameworkId: "iso27001", controlRef: "A.8.3", ownerUserId: user.id, note: "Identity & access team" });
  await assignControlOwner(pctx, { frameworkId: "soc2", controlRef: "CC6.1", ownerUserId: user.id });
  const assessment = await captureAssessment(pctx, "iso27001");
  console.log(`[seed]   ISO 27001 assessment ${assessment.id} → ${assessment.coveredControls}/${assessment.totalControls} controls evidenced`);

  // ---- Trust Centre: profile, a risk acceptance, an assurance document -----
  console.log("[seed] publishing a trust profile + recording governance decisions…");
  await upsertTrustProfile(pctx, {
    legalName: "Meridian Financial Group Ltd",
    statement: "Meridian runs a continuous, evidence-backed security assurance programme with Offensor.",
    contactEmail: "security@meridian-demo.offensor.com",
    published: true,
  });
  await acceptRisk(pctx, {
    findingId: "MRD-004",
    title: "Accept residual risk on legacy reporting endpoint",
    reason: "Endpoint is network-isolated and scheduled for decommission next quarter; compensating monitoring is in place.",
  });
  const assurance = await generateAssuranceDoc(pctx, "Meridian — quarterly assurance summary");
  console.log(`[seed]   assurance document ${assurance.id} → score ${assurance.content.score}, ${assurance.content.authorizations.active} active authorisation(s)`);

  // ---- Elite: an expert-led engagement over the authorised scope ------------
  console.log("[seed] creating an Elite engagement over the authorised scope…");
  const engagement = await createEngagement(pctx, {
    name: "Meridian Q4 external penetration test",
    type: "penetration_test",
    clientReference: "MRD-ENG-2026-Q4",
    summary: "Authorised, evidence-backed assessment of the Meridian external banking surface.",
    leadUserId: user.id,
    scopeIds: [scope.id],
  });
  await advanceEngagement(pctx, engagement.id, "scoping");
  await advanceEngagement(pctx, engagement.id, "active");
  const kickoff = await addMilestone(pctx, { engagementId: engagement.id, title: "Kick-off & rules of engagement" });
  await setMilestoneStatus(pctx, kickoff.id, "done");
  await addMilestone(pctx, { engagementId: engagement.id, title: "Testing window & evidence capture" });
  await addMilestone(pctx, { engagementId: engagement.id, title: "Reporting & readout" });
  await addDeliverable(pctx, {
    engagementId: engagement.id,
    title: "Rules of engagement",
    kind: "roe",
    summary: "Agreed scope, windows and emergency-stop procedure.",
  });
  await addDeliverable(pctx, {
    engagementId: engagement.id,
    title: "Draft findings report",
    kind: "report",
    summary: "Evidence-backed findings from the authorised assessment run.",
  });
  console.log(`[seed]   engagement ${engagement.id} → active, 3 milestones, 2 deliverables`);

  // ---- Labs: research & advisory library ------------------------------------
  console.log("[seed] publishing Labs advisories…");
  const advThreat = await createAdvisory(pctx, {
    title: "Credential-stuffing & password-spray against the Meridian IdP",
    category: "threat_intel",
    severity: "high",
    domains: ["identity_cloud", "human_layer"],
    summary: "Elevated automated sign-in attempts observed against the SSO tenant over the last 30 days.",
    body: [
      "Observation",
      "-----------",
      "Authentication telemetry shows a sustained rise in failed sign-ins from distributed",
      "residential IP space, consistent with credential-stuffing tooling. No successful",
      "compromise has been confirmed.",
      "",
      "Recommended actions",
      "-------------------",
      "1. Enforce phishing-resistant MFA for all privileged roles.",
      "2. Enable sign-in risk policies and rate-limit the IdP token endpoint.",
      "3. Monitor for impossible-travel and atypical-location sign-ins.",
    ].join("\n"),
    references: [
      { title: "OWASP — Credential stuffing prevention", url: "https://cheatsheetseries.owasp.org/cheatsheets/Credential_Stuffing_Prevention_Cheat_Sheet.html" },
    ],
    tags: ["identity", "sso", "mfa"],
  });
  await setAdvisoryStatus(pctx, advThreat.id, "published");

  const advDetection = await createAdvisory(pctx, {
    title: "Detection: SQL injection in invoice export (grounded in MRD-007 evidence)",
    category: "detection",
    severity: "high",
    domains: ["web_api"],
    summary: "Detection guidance for the SQLi class remediated under finding MRD-007, linked to its signed evidence.",
    body: [
      "Context",
      "-------",
      "This advisory is grounded in the organisation's own signed evidence for finding",
      "MRD-007 (SQL injection in the invoice export endpoint), which was proven and",
      "subsequently remediated and retested. Use the linked evidence to validate the",
      "detection logic against a confirmed true positive.",
      "",
      "Suggested detection",
      "-------------------",
      "Alert on database errors (SQLSTATE 42xxx) correlated with the /invoices/export",
      "route, and on anomalous query-shape changes from the application service account.",
    ].join("\n"),
    evidenceIds: [sqliEvidence.id],
    tags: ["web", "sqli", "detection"],
  });
  await setAdvisoryStatus(pctx, advDetection.id, "published");

  await createAdvisory(pctx, {
    title: "Playbook: emergency stop & containment for an authorised assessment",
    category: "playbook",
    severity: "medium",
    domains: ["web_api", "ot_ics"],
    summary: "Step-by-step containment and emergency-stop procedure referenced by Elite rules-of-engagement.",
    tags: ["ir", "playbook", "roe"],
  });

  console.log(`[seed]   3 advisories (2 published, 1 draft); detection advisory linked to evidence ${sqliEvidence.id}`);

  // ---- Sovereign: data-residency & deployment governance --------------------
  console.log("[seed] declaring Sovereign residency profile + inventory…");
  await upsertResidencyProfile(pctx, {
    residencyRegion: "eu-west",
    deploymentModel: "dedicated_cloud",
    encryptionPosture: "customer_managed_key",
    dataClassification: "restricted",
    attested: true,
    notes: "EU-resident dedicated deployment for Meridian Financial (demo).",
  });
  await addProcessingRecord(pctx, { dataCategory: "Signed evidence", purpose: "Assurance & audit trail", residencyRegion: "eu-west", legalBasis: "contract", retentionDays: 2555, containsPii: false });
  await addProcessingRecord(pctx, { dataCategory: "Identity & access records", purpose: "Authentication & RBAC", residencyRegion: "eu-west", legalBasis: "contract", retentionDays: 365, containsPii: true });
  await addProcessingRecord(pctx, { dataCategory: "Assessment findings", purpose: "Security posture", residencyRegion: "eu-west", legalBasis: "legitimate_interest", retentionDays: 1095, containsPii: false });
  await addSubprocessor(pctx, { name: "EU Cloud Region (primary hosting)", purpose: "Compute & storage", region: "eu-west" });
  await addSubprocessor(pctx, { name: "Global Status/Monitoring", purpose: "Uptime monitoring", region: "us" }); // intentionally out-of-region to demo the posture flag
  console.log("[seed]   residency eu-west / dedicated_cloud / CMK; 3 processing records; 2 subprocessors (1 out-of-region)");

  // ---- Partners: a managed-security partner with a customer-controlled link --
  // The partner sees only consented portfolio categories; evidence access is
  // confined to an explicit, revocable delegation the customer grants.
  console.log("[seed] creating a managed-security partner + customer-controlled link…");
  const partnerOrg = await createOrganization({ name: PARTNER.orgName, slug: PARTNER.orgSlug });
  const pCtx = tenant(partnerOrg.id);
  const partnerUser = await registerUser({ email: PARTNER.email, displayName: PARTNER.displayName, password: PARTNER.password });
  await addMembership(pCtx, partnerUser.id, "admin");
  const partnerPrincipal = { kind: "user", id: partnerUser.id, label: PARTNER.email };
  const partnerCtx = { ...pCtx, principal: partnerPrincipal };

  // Partner requests the link; customer (Meridian) approves with chosen scopes.
  const link = await requestPartnerLink(partnerCtx, org.id);
  const approved = await approvePartnerLink(pctx, link.id, ["identity", "status", "products", "deployment", "posture"]);
  console.log(`[seed]   link ${approved.id} → ${approved.status}; shared: ${approved.portfolioScopes.join(", ")}`);

  // Customer grants Aegis an explicit, read-only Proof delegation that expires.
  const delegation = await grantDelegation(pctx, {
    partnerOrgId: partnerOrg.id,
    product: "proof",
    actions: ["read", "export"],
    expiresAt: new Date(now.getTime() + 90 * 86400_000).toISOString(),
  });
  console.log(`[seed]   delegation ${delegation.id} → proof:[${delegation.actions.join(",")}], expires in 90d`);

  // ---- DarkWatch: monitoring config + (simulated) exposure intelligence ------
  // No licensed provider is connected, so collection runs against the built-in
  // simulated demo source only. Every record it produces is flagged simulated
  // and is clearly labelled as demonstration data in the console.
  console.log("[seed] configuring DarkWatch monitors + connecting the simulated demo source…");
  await createMonitor(pctx, { kind: "organisation_name", value: "Meridian Financial", label: "Brand & organisation", categories: ["dark_web_exposure", "brand_protection", "threat_actor"] });
  await createMonitor(pctx, { kind: "domain", value: "meridian-demo.example", label: "Primary domain", categories: ["credential_exposure", "dark_web_exposure", "ransomware_leak"] });
  await createMonitor(pctx, { kind: "email_domain", value: "meridian-demo.offensor.com", label: "Corporate email domain", categories: ["credential_exposure", "deep_web_intel"] });
  const simProvider = await connectProvider(pctx, "simulated_demo");
  console.log(`[seed]   simulated demo source → ${simProvider.status}`);
  const collection = await runCollection(pctx);
  console.log(`[seed]   collection → ${collection.collected} simulated finding(s) across ${collection.monitorsQueried} monitor(s)`);

  // Open and work an investigation case over the highest-signal finding.
  const intelPage = await listIntel(pctx, { category: "credential_exposure", limit: 1 });
  if (intelPage.items.length > 0) {
    const topFinding = intelPage.items[0];
    const dwCase = await openCase(pctx, {
      title: `Investigate: ${topFinding.title}`,
      severity: topFinding.severity,
      summary: "Simulated credential-exposure finding opened for the demo investigation workflow.",
      intelIds: [topFinding.id],
    });
    await recordResponseAction(pctx, dwCase.id, { action: "security_team_notified", note: "Security team paged; triage started (demo)." });
    await recordResponseAction(pctx, dwCase.id, { action: "credential_reset_requested", note: "Reset requested for potentially affected accounts (demo)." });
    await setCaseStatus(pctx, dwCase.id, "contained");
    console.log(`[seed]   case ${dwCase.id} → contained, 2 guided-response actions recorded`);
  }

  // Extend the partner delegation to DarkWatch so the ecosystem link is complete.
  const dwDelegation = await grantDelegation(pctx, {
    partnerOrgId: partnerOrg.id,
    product: "darkwatch",
    actions: ["read"],
    expiresAt: new Date(now.getTime() + 90 * 86400_000).toISOString(),
  });
  console.log(`[seed]   delegation ${dwDelegation.id} → darkwatch:[${dwDelegation.actions.join(",")}], expires in 90d`);

  // ---- Integrations: connect the demo connector, provision one real one ----
  console.log("[seed] wiring the integration framework…");
  await connectIntegration(pctx, "simulated");
  const intJob = await runIngestJob(pctx, "simulated");
  console.log(`[seed]   simulated ingest → ${intJob.status} (new ${intJob.stats.new ?? 0})`);
  // Record a provisioned real connector and a requested one, so the marketplace
  // shows a true mix of states (operational / awaiting credentials).
  await provisionIntegration(pctx, "splunk", "secretmanager://offensor/demo/splunk#v1");
  await connectIntegration(pctx, "jira");
  console.log("[seed]   splunk provisioned (operational), jira awaiting credentials");

  // ---- AI threat intel: a deterministic brief over the real signals --------
  console.log("[seed] generating a deterministic threat-intelligence brief…");
  const expBrief = await generateBrief(pctx, "exposure_brief");
  console.log(`[seed]   exposure brief ${expBrief.id} → ${expBrief.modelMode}, ${expBrief.claims.length} claims from ${expBrief.sourceCount} sources`);
  const corrBrief = await generateBrief(pctx, "correlation_brief");
  console.log(`[seed]   correlation brief ${corrBrief.id} → ${corrBrief.correlations.length} correlation(s)`);
  // Record a model provider awaiting credentials, so the console shows the
  // honest boundary (connected, not yet live — findings stay deterministic).
  await configureModelProvider(pctx, "anthropic");
  console.log("[seed]   model provider 'anthropic' → awaiting credentials (optional re-narration only)");

  // ---- Exposure (CTEM + EASM): verified scope → discovery → lifecycle -------
  console.log("[seed] authorising an EASM scope + running simulated discovery…");
  await connectExposureSource(pctx, "simulated_demo");
  const expScope = await verifyExposureScope(
    pctx,
    (await createExposureScope(pctx, {
      scopeType: "domain", value: "meridian-demo.example",
      verificationMethod: "manual_attestation", label: "Meridian primary domain (demo)",
    })).id,
    { attestation: true },
  );
  const disc = await runExposureDiscovery(pctx, { scopeId: expScope.id });
  console.log(`[seed]   discovery → ${disc.assetsDiscovered} assets, ${disc.exposuresFound} exposures (simulated)`);
  const { rescored } = await prioritiseExposures(pctx);
  console.log(`[seed]   prioritised ${rescored} exposures with explainable scores`);
  // Drive one exposure through validate → mobilise so the lifecycle + linked
  // remediation item are visible in the demo.
  const openExp = (await listExposures(pctx, { limit: 1 }))[0];
  if (openExp) {
    await validateExposure(pctx, openExp.id, "validated_true", "Confirmed reachable (demo).");
    const mob = await mobiliseExposure(pctx, openExp.id);
    console.log(`[seed]   exposure ${openExp.id} → validated+mobilised, remediation ${mob.remediationItemId}`);
  }

  // ---- Command Centre: reconcile alerts + track a remediation --------------
  console.log("[seed] reconciling Command Centre alerts + opening a remediation item…");
  const synced = await syncNotifications(pctx);
  console.log(`[seed]   notifications synced → ${synced.created} raised from real findings/cases`);
  const remIntel = await listIntel(pctx, { severity: "high", limit: 1 });
  if (remIntel.items.length > 0) {
    const f = remIntel.items[0];
    const rem = await createRemediation(pctx, {
      sourceProduct: "darkwatch", sourceRef: f.id,
      title: `Remediate: ${f.title}`, severity: f.severity,
      dueAt: new Date(now.getTime() + 14 * 86400_000).toISOString(),
    });
    await updateRemediationStatus(pctx, rem.id, { status: "in_progress", note: "Assigned to the security team (demo)." });
    console.log(`[seed]   remediation ${rem.id} → in_progress, append-only history started`);
  }

  // ---- Governance: enforceable retention policies --------------------------
  console.log("[seed] configuring data-retention policies…");
  await setRetentionPolicy(pctx, { category: "domain_events", retentionDays: 365, enabled: true });
  await setRetentionPolicy(pctx, { category: "command_notifications", retentionDays: 180, enabled: true });
  await setRetentionPolicy(pctx, { category: "integration_jobs", retentionDays: 90, enabled: true });
  console.log("[seed]   3 retention policies set (events 365d, notifications 180d, jobs 90d)");

  // ---- Reporting: generate a couple of provenanced exports ------------------
  console.log("[seed] generating enterprise report exports…");
  const assetRows = (await listAssets(ctx, {})).map((a) => ({
    name: a.name, kind: a.kind, identifier: a.identifier,
    classification: a.classification, status: a.status, createdAt: a.createdAt,
  }));
  const invReport = await generateReport(ctx, {
    def: reportDef("asset_inventory"), rows: assetRows, format: "csv",
    orgLabel: org.name, actor: principal,
  });
  console.log(`[seed]   asset_inventory export → ${invReport.run.rowCount} rows, hash ${invReport.run.contentHash.slice(0, 12)}…`);

  console.log("\n[seed] done.");
  console.log(`[seed]   org:     ${org.name}  (${org.id})`);
  console.log(`[seed]   login:   ${DEMO.email} / ${DEMO.password}`);
  console.log(`[seed]   partner: ${partnerOrg.name}  (${partnerOrg.id})`);
  console.log(`[seed]   login:   ${PARTNER.email} / ${PARTNER.password}`);
  await closeAllPools();
}

main().catch(async (e) => {
  console.error("[seed] failed:", e);
  try { await closeAllPools(); } catch { /* ignore */ }
  process.exit(1);
});
