import { useEffect } from "react";
import { useAuth } from "./auth.js";
import { useHashRoute, matchFirst, navigate, hashPath, type Route } from "./router.js";
import { ToastProvider, Empty } from "./components/ui.js";
import { Shell } from "./components/Shell.js";
import { Login } from "./screens/Login.js";
import { AcceptInvite } from "./screens/AcceptInvite.js";
import { Recover } from "./screens/Recover.js";
import { AccountSecurity } from "./screens/AccountSecurity.js";
import { Welcome } from "./screens/Welcome.js";
import { Scopes } from "./screens/engine/Scopes.js";
import { Runs } from "./screens/engine/Runs.js";
import { RunDetail } from "./screens/engine/RunDetail.js";
import { Posture } from "./screens/arena/Posture.js";
import { Campaigns } from "./screens/arena/Campaigns.js";
import { Forecast } from "./screens/forecast/Forecast.js";
import { Evidence } from "./screens/proof/Evidence.js";
import { EvidenceDetail } from "./screens/proof/EvidenceDetail.js";
import { Score } from "./screens/proof/Score.js";
import { Compliance } from "./screens/compliance/Compliance.js";
import { Trust } from "./screens/trust/Trust.js";
import { Engagements } from "./screens/elite/Engagements.js";
import { EngagementDetail } from "./screens/elite/EngagementDetail.js";
import { Advisories } from "./screens/labs/Advisories.js";
import { AdvisoryDetail } from "./screens/labs/AdvisoryDetail.js";
import { Sovereign } from "./screens/sovereign/Sovereign.js";
import { PartnerPortfolio } from "./screens/partners/PartnerPortfolio.js";
import { PartnerAccess } from "./screens/partners/PartnerAccess.js";
import { Marketplace as IntegrationsMarketplace } from "./screens/integrations/Marketplace.js";
import { Findings as IntegrationsFindings } from "./screens/integrations/Findings.js";
import { Jobs as IntegrationsJobs } from "./screens/integrations/Jobs.js";
import { Briefs as IntelBriefs } from "./screens/intel/Briefs.js";
import { Providers as IntelProviders } from "./screens/intel/Providers.js";
import { Dashboard as DarkwatchDashboard } from "./screens/darkwatch/Dashboard.js";
import { Monitoring as DarkwatchMonitoring } from "./screens/darkwatch/Monitoring.js";
import { Intelligence as DarkwatchIntelligence } from "./screens/darkwatch/Intelligence.js";
import { Cases as DarkwatchCases } from "./screens/darkwatch/Cases.js";
import { ExposureOverview } from "./screens/exposure/Overview.js";
import { ExposureScopes } from "./screens/exposure/Scopes.js";
import { ExposureSurface } from "./screens/exposure/Surface.js";
import { Exposures } from "./screens/exposure/Exposures.js";
import { Overview as CommandOverview } from "./screens/command/Overview.js";
import { Findings as CommandFindings } from "./screens/command/Findings.js";
import { Risk as CommandRisk } from "./screens/command/Risk.js";
import { Search as CommandSearch } from "./screens/command/Search.js";
import { Remediation as CommandRemediation } from "./screens/command/Remediation.js";
import { Notifications as CommandAlerts } from "./screens/command/Notifications.js";
import { Inventory as GovernanceInventory } from "./screens/governance/Inventory.js";
import { Retention as GovernanceRetention } from "./screens/governance/Retention.js";
import { Erasure as GovernanceErasure } from "./screens/governance/Erasure.js";
import { Reports as ReportingReports } from "./screens/reporting/Reports.js";
import { Administration } from "./screens/admin/Administration.js";
import { PlatformApp } from "./platform/PlatformApp.js";

export const ROUTES: Route[] = [
  { path: "/", render: () => <CommandOverview /> },
  { path: "/command/findings", render: () => <CommandFindings /> },
  { path: "/command/risk", render: () => <CommandRisk /> },
  { path: "/command/search", render: () => <CommandSearch /> },
  { path: "/command/remediation", render: () => <CommandRemediation /> },
  { path: "/command/alerts", render: () => <CommandAlerts /> },
  { path: "/engine/runs", render: () => <Runs /> },
  { path: "/engine/runs/:id", render: (p) => <RunDetail id={p.id!} /> },
  { path: "/engine/scopes", render: () => <Scopes /> },
  { path: "/arena/posture", render: () => <Posture /> },
  { path: "/arena/campaigns", render: () => <Campaigns /> },
  { path: "/forecast", render: () => <Forecast /> },
  { path: "/proof/evidence", render: () => <Evidence /> },
  { path: "/proof/evidence/:id", render: (p) => <EvidenceDetail id={p.id!} /> },
  { path: "/proof/score", render: () => <Score /> },
  { path: "/compliance/frameworks", render: () => <Compliance /> },
  { path: "/trust/centre", render: () => <Trust /> },
  { path: "/elite/engagements", render: () => <Engagements /> },
  { path: "/elite/engagements/:id", render: (p) => <EngagementDetail id={p.id!} /> },
  { path: "/labs/advisories", render: () => <Advisories /> },
  { path: "/labs/advisories/:id", render: (p) => <AdvisoryDetail id={p.id!} /> },
  { path: "/sovereign", render: () => <Sovereign /> },
  { path: "/partners", render: () => <PartnerPortfolio /> },
  { path: "/partners/access", render: () => <PartnerAccess /> },
  { path: "/integrations", render: () => <IntegrationsMarketplace /> },
  { path: "/integrations/findings", render: () => <IntegrationsFindings /> },
  { path: "/integrations/jobs", render: () => <IntegrationsJobs /> },
  { path: "/intel", render: () => <IntelBriefs /> },
  { path: "/intel/providers", render: () => <IntelProviders /> },
  { path: "/darkwatch", render: () => <DarkwatchDashboard /> },
  { path: "/darkwatch/monitoring", render: () => <DarkwatchMonitoring /> },
  { path: "/darkwatch/intel", render: () => <DarkwatchIntelligence /> },
  { path: "/darkwatch/cases", render: () => <DarkwatchCases /> },
  { path: "/exposure", render: () => <ExposureOverview /> },
  { path: "/exposure/scopes", render: () => <ExposureScopes /> },
  { path: "/exposure/surface", render: () => <ExposureSurface /> },
  { path: "/exposure/exposures", render: () => <Exposures /> },
  { path: "/governance/inventory", render: () => <GovernanceInventory /> },
  { path: "/governance/retention", render: () => <GovernanceRetention /> },
  { path: "/governance/erasure", render: () => <GovernanceErasure /> },
  { path: "/reporting", render: () => <ReportingReports /> },
  { path: "/admin", render: () => <Administration /> },
  { path: "/account/security", render: () => <AccountSecurity /> },
  { path: "/welcome", render: () => <Welcome /> },
];

/** Public (unauthenticated) customer routes: the auth gate leaves these alone. */
export const PUBLIC_PATHS = new Set(["/login", "/accept", "/recover"]);

function SoonProduct({ which }: { which: string }) {
  const label = which.charAt(0).toUpperCase() + which.slice(1);
  return (
    <Empty
      title={`${label} — coming soon`}
      hint="This product is on the Offensor roadmap. Its backend, UI and integrations are being built out milestone by milestone. It is intentionally shown here so the portfolio is complete and honest."
      action={<button className="ofs-btn ofs-btn--ghost" onClick={() => navigate("#/")}>Back to overview</button>}
    />
  );
}

export function App() {
  const { session } = useAuth();
  const hash = useHashRoute();
  const path = hashPath(hash);

  // The platform (Super Admin) control plane is a separate application with its
  // own authentication. It must be handled separately from the tenant auth gate
  // so a platform visitor is never bounced to the customer login.
  const isPlatform = path === "/platform" || path.startsWith("/platform/");
  const isPublic = PUBLIC_PATHS.has(path);

  // Auth gate: everything except the public customer screens (login, invitation
  // acceptance, recovery) requires a session. Skipped on platform paths, which
  // PlatformApp gates independently.
  useEffect(() => {
    if (isPlatform) return;
    if (!session && !isPublic) navigate("#/login");
    if (session && path === "/login") navigate("#/");
  }, [session, path, isPlatform, isPublic]);

  if (isPlatform) return <PlatformApp />;

  return (
    <ToastProvider>
      {(() => {
        if (path === "/accept") return <AcceptInvite />;
        if (path === "/recover") return <Recover />;
        if (path === "/login" || !session) return <Login />;

        if (path.startsWith("/soon/")) {
          return <Shell><SoonProduct which={path.split("/")[2] ?? "product"} /></Shell>;
        }

        const matched = matchFirst(ROUTES, hash);
        return (
          <Shell>
            {matched ? matched.route.render(matched.params) : (
              <Empty title="Page not found" hint="That route does not exist in the console." action={<button className="ofs-btn ofs-btn--primary" onClick={() => navigate("#/")}>Back to overview</button>} />
            )}
          </Shell>
        );
      })()}
    </ToastProvider>
  );
}
